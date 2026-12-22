import { describe, it, expect } from 'vitest'
import {
  buildRequestBody,
  chatVisionProvider,
  extractJson,
  mergeAnalyses,
  normalize,
  readReply,
  VisionError,
  type ChatSettings,
} from './core'
import { buildScopePrompt, buildScopeSchema } from './prompt'

const NAMES = ['Interior walls', 'Ceilings', 'Caulking']

const settings = (over: Partial<ChatSettings> = {}): ChatSettings => ({
  provider: 'test',
  model: 'test-model',
  jsonMode: 'json_schema',
  maxImagesPerCall: 6,
  maxTokens: 2048,
  maxTokensField: 'max_tokens',
  extraBody: {},
  ...over,
})

const photo = (byte: number) => ({ bytes: new Uint8Array([byte]).buffer, contentType: 'image/jpeg' })

const item = (priceBookName: string, confidence = 'high', label = priceBookName) => ({
  label,
  priceBookName,
  confidence,
  reason: 'seen',
})

const answer = (over: Record<string, unknown> = {}) => ({
  surfaces: [item('Interior walls')],
  conditions: [item('Caulking', 'medium')],
  uncertainties: ['Is the ceiling included?'],
  ...over,
})

describe('prompt and schema', () => {
  it('spells out the JSON shape in the prompt, for providers that enforce no schema', () => {
    const prompt = buildScopePrompt('bathroom', NAMES)
    for (const key of ['"surfaces"', '"conditions"', '"uncertainties"', '"label"', '"priceBookName"', '"confidence"', '"reason"']) {
      expect(prompt).toContain(key)
    }
    expect(prompt).toContain('JSON')
  })

  it('limits priceBookName to the contractor names plus the empty "nothing fits" answer', () => {
    const schema = buildScopeSchema(NAMES)
    const itemSchema = schema.properties.surfaces.items
    expect(itemSchema.properties.priceBookName.enum).toEqual([...NAMES, ''])
    expect(itemSchema.required).toContain('priceBookName')
    expect(itemSchema.additionalProperties).toBe(false)
  })
})

describe('buildRequestBody', () => {
  it('sends text then one image_url part per photo, as data URLs', () => {
    const body = buildRequestBody(settings(), 'job', [photo(1), photo(2)], NAMES)
    const content = (body.messages as Array<{ content: Array<{ type: string; image_url?: { url: string } }> }>)[0].content
    expect(content.map((p) => p.type)).toEqual(['text', 'image_url', 'image_url'])
    expect(content[1].image_url?.url).toBe('data:image/jpeg;base64,AQ==')
  })

  it.each([
    ['json_schema', 'response_format', { type: 'json_schema', name: 'scope_analysis' }],
    ['json_schema_bare', 'response_format', { type: 'json_schema' }],
    ['json_object', 'response_format', { type: 'json_object' }],
  ] as const)('%s puts the request for JSON in %s', (jsonMode, key, expected) => {
    const body = buildRequestBody(settings({ jsonMode }), '', [], NAMES)
    const format = body[key] as Record<string, unknown> & { json_schema?: Record<string, unknown> }
    expect(format.type).toBe(expected.type)
    if ('name' in expected) expect(format.json_schema?.name).toBe(expected.name)
    if (jsonMode === 'json_schema_bare') expect(format.json_schema?.type).toBe('object')
  })

  it('guided_json sends the bare schema and no response_format', () => {
    const body = buildRequestBody(settings({ jsonMode: 'guided_json' }), '', [], NAMES)
    expect((body.guided_json as { type: string }).type).toBe('object')
    expect(body.response_format).toBeUndefined()
  })

  it('none sends no JSON parameter at all', () => {
    const body = buildRequestBody(settings({ jsonMode: 'none' }), '', [], NAMES)
    expect(body.response_format).toBeUndefined()
    expect(body.guided_json).toBeUndefined()
  })

  it('uses the configured output-token field and lets extraBody add switches', () => {
    const body = buildRequestBody(
      settings({ maxTokensField: 'max_completion_tokens', extraBody: { reasoning_effort: 'low' } }),
      '',
      [],
      NAMES,
    )
    expect(body.max_completion_tokens).toBe(2048)
    expect(body.max_tokens).toBeUndefined()
    expect(body.reasoning_effort).toBe('low')
  })
})

describe('readReply', () => {
  it('reads the Workers AI shape, including a response that is already an object', () => {
    const parsed = readReply({ response: { surfaces: [] }, usage: { prompt_tokens: 10, completion_tokens: 5 } })
    expect(parsed.content).toEqual({ surfaces: [] })
    expect(parsed.usage).toEqual({ inputTokens: 10, outputTokens: 5 })
  })

  it('reads the OpenAI shape', () => {
    const parsed = readReply({ choices: [{ message: { content: '{}' } }], usage: { prompt_tokens: 3, completion_tokens: 4 } })
    expect(parsed.content).toBe('{}')
    expect(parsed.usage).toEqual({ inputTokens: 3, outputTokens: 4 })
  })

  it('reports missing usage as unknown, not zero', () => {
    expect(readReply({ response: '{}' }).usage).toEqual({ inputTokens: null, outputTokens: null })
  })

  it('rejects a shape it does not recognise, keeping a snippet for the log', () => {
    try {
      readReply({ result: 'something else' })
      expect.unreachable()
    } catch (e) {
      expect(e).toBeInstanceOf(VisionError)
      expect((e as VisionError).detail).toContain('something else')
    }
  })
})

describe('extractJson', () => {
  const json = JSON.stringify(answer())

  it('accepts plain JSON, a parsed object, a code fence, surrounding prose and a think block', () => {
    expect(extractJson(json)).toEqual(answer())
    expect(extractJson(answer())).toEqual(answer())
    expect(extractJson('```json\n' + json + '\n```')).toEqual(answer())
    expect(extractJson(`Here is the scope:\n${json}\nHope that helps.`)).toEqual(answer())
    expect(extractJson(`<think>walls, then caulk {maybe}</think>${json}`)).toEqual(answer())
  })

  it('fails clearly on empty or broken output rather than guessing', () => {
    expect(() => extractJson('')).toThrow(VisionError)
    expect(() => extractJson(null)).toThrow(VisionError)
    expect(() => extractJson('{"surfaces": [')).toThrow(VisionError)
  })
})

describe('normalize', () => {
  it('drops invented names and the empty "nothing fits" answer to null', () => {
    const result = normalize(
      answer({ surfaces: [item('Made up'), item('', 'high', 'Unmatched'), item('Ceilings')] }),
      NAMES,
    )
    expect(result.surfaces.map((i) => i.priceBookName)).toEqual([null, null, 'Ceilings'])
  })

  it('treats a confidence outside the scale as low and skips items with no label', () => {
    const result = normalize(answer({ surfaces: [item('Ceilings', 'certain'), { priceBookName: 'Ceilings' }] }), NAMES)
    expect(result.surfaces).toHaveLength(1)
    expect(result.surfaces[0].confidence).toBe('low')
  })

  it('returns empty lists for a shape that is entirely wrong', () => {
    expect(normalize('nonsense', NAMES)).toEqual({ surfaces: [], conditions: [], uncertainties: [] })
  })
})

describe('mergeAnalyses', () => {
  it('keeps one item per price book name, preferring the higher confidence', () => {
    const merged = mergeAnalyses([
      normalize(answer({ surfaces: [item('Interior walls', 'low', 'walls?')] }), NAMES),
      normalize(answer({ surfaces: [item('Interior walls', 'high', 'walls'), item('Ceilings')] }), NAMES),
    ])
    expect(merged.surfaces.map((i) => [i.priceBookName, i.confidence])).toEqual([
      ['Interior walls', 'high'],
      ['Ceilings', 'high'],
    ])
    expect(merged.uncertainties).toEqual(['Is the ceiling included?'])
  })

  it('keeps unmapped items apart by label', () => {
    const merged = mergeAnalyses([
      normalize(answer({ conditions: [item('x', 'low', 'Mildew')] }), NAMES),
      normalize(answer({ conditions: [item('x', 'low', 'mildew'), item('x', 'low', 'Rot')] }), NAMES),
    ])
    expect(merged.conditions.map((i) => i.label)).toEqual(['Mildew', 'Rot'])
  })
})

describe('chatVisionProvider', () => {
  it('splits photos into calls of the configured size and sums the usage', async () => {
    const sent: Array<Record<string, unknown>> = []
    const provider = chatVisionProvider(settings({ maxImagesPerCall: 2 }), async (body) => {
      sent.push(body)
      return { response: answer(), usage: { prompt_tokens: 100, completion_tokens: 10 } }
    })
    const result = await provider.analyzeJob({
      description: 'job',
      photos: [photo(1), photo(2), photo(3)],
      priceBookNames: NAMES,
    })
    expect(sent).toHaveLength(2)
    expect(result.calls).toBe(2)
    expect(result.usage).toEqual({ inputTokens: 200, outputTokens: 20 })
    expect(result.analysis.demo).toBe(false)
    expect(result.analysis.surfaces).toHaveLength(1)
  })

  it('still makes one call for a description with no photos', async () => {
    let calls = 0
    const provider = chatVisionProvider(settings(), async () => {
      calls += 1
      return { choices: [{ message: { content: JSON.stringify(answer()) } }] }
    })
    const result = await provider.analyzeJob({ description: 'job', photos: [], priceBookNames: NAMES })
    expect(calls).toBe(1)
    expect(result.usage).toEqual({ inputTokens: null, outputTokens: null })
  })

  it('reports total usage as unknown when any batch did not report it', async () => {
    let n = 0
    const provider = chatVisionProvider(settings({ maxImagesPerCall: 1 }), async () => {
      n += 1
      return n === 1
        ? { response: answer(), usage: { prompt_tokens: 100, completion_tokens: 10 } }
        : { response: answer() }
    })
    const result = await provider.analyzeJob({ description: '', photos: [photo(1), photo(2)], priceBookNames: NAMES })
    expect(result.usage).toEqual({ inputTokens: null, outputTokens: null })
  })
})

describe('truncated answers', () => {
  it('says the answer was cut off, rather than unreadable, when the output cap was hit', async () => {
    const provider = chatVisionProvider(settings({ maxTokens: 100 }), async () => ({
      choices: [{ message: { content: '{"surfaces": [{"label": "Wal' }, finish_reason: 'length' }],
    }))
    await expect(provider.analyzeJob({ description: '', photos: [], priceBookNames: NAMES })).rejects.toMatchObject({
      message: 'The AI answer was cut off before it finished.',
      detail: expect.stringContaining('AI_MAX_TOKENS'),
    })
  })
})
