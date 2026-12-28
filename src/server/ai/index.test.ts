import { describe, it, expect, vi, afterEach } from 'vitest'
import { getVisionProvider, resolveAiConfig, VisionError, type AiEnv } from './index'

const NAMES = ['Interior walls', 'Ceilings']
const reply = {
  surfaces: [{ label: 'Walls', priceBookName: 'Interior walls', confidence: 'high', reason: 'seen' }],
  conditions: [],
  uncertainties: [],
}
const input = { description: 'job', photos: [], priceBookNames: NAMES }

const env = (over: Partial<AiEnv> = {}): AiEnv => ({ DEMO_MODE: '0', ...over })

function configProblem(e: AiEnv): string {
  try {
    resolveAiConfig(e)
  } catch (err) {
    expect(err).toBeInstanceOf(VisionError)
    expect((err as VisionError).status).toBe(503)
    return (err as VisionError).detail ?? ''
  }
  throw new Error('expected a configuration error')
}

afterEach(() => vi.unstubAllGlobals())

describe('resolveAiConfig', () => {
  it('refuses an unknown or missing provider instead of falling back to the demo stub', () => {
    expect(configProblem(env())).toContain('AI_PROVIDER')
    expect(configProblem(env({ AI_PROVIDER: 'gemini' }))).toContain('AI_PROVIDER')
  })

  it('names every problem at once', () => {
    const detail = configProblem(
      env({ AI_PROVIDER: 'openai-compatible', AI_JSON_MODE: 'yaml', AI_MAX_TOKENS: '-1', AI_EXTRA_BODY: '[1]' }),
    )
    for (const name of ['AI_MODEL', 'AI_JSON_MODE', 'AI_MAX_TOKENS', 'AI_EXTRA_BODY', 'AI_BASE_URL']) {
      expect(detail).toContain(name)
    }
  })

  it('applies a model hint, and lets the env override it', () => {
    const qwen = resolveAiConfig(env({ AI_PROVIDER: 'workers-ai', AI_MODEL: '@cf/qwen/qwen3.8-27b' }))
    expect(qwen.settings.jsonMode).toBe('json_schema')
    expect(qwen.settings.maxTokensField).toBe('max_completion_tokens')
    expect(qwen.settings.extraBody).toEqual({ reasoning_effort: 'low' })
    expect(qwen.settings.maxTokens).toBe(4096)

    const overridden = resolveAiConfig(
      env({
        AI_PROVIDER: 'workers-ai',
        AI_MODEL: '@cf/qwen/qwen3.8-27b',
        AI_JSON_MODE: 'none',
        AI_EXTRA_BODY: '{"reasoning_effort":"medium"}',
      }),
    )
    expect(overridden.settings.jsonMode).toBe('none')
    expect(overridden.settings.extraBody).toEqual({ reasoning_effort: 'medium' })
  })

  it('defaults an unknown Workers AI model to no JSON parameter, and OpenAI-compatible to json_object', () => {
    expect(resolveAiConfig(env({ AI_PROVIDER: 'workers-ai', AI_MODEL: '@cf/new/model' })).settings.jsonMode).toBe('none')
    const compatible = resolveAiConfig(
      env({ AI_PROVIDER: 'openai-compatible', AI_MODEL: 'deepseek-flash', AI_BASE_URL: 'https://api.deepseek.com' }),
    )
    expect(compatible.settings.jsonMode).toBe('json_object')
    expect(compatible.settings.maxTokens).toBe(2048)
  })
})

describe('getVisionProvider', () => {
  it('serves the demo stub whenever DEMO_MODE is on, whatever else is set', async () => {
    const provider = getVisionProvider({ DEMO_MODE: '1', AI_PROVIDER: 'nonsense' })
    const result = await provider.analyzeJob({ ...input, priceBookNames: ['Interior walls'] })
    expect(result.analysis.demo).toBe(true)
    expect(result.calls).toBe(0)
  })

  it('throws a configuration error when DEMO_MODE is off and nothing is configured', () => {
    expect(() => getVisionProvider(env())).toThrow(VisionError)
  })
})

describe('workers-ai provider', () => {
  const config = { AI_PROVIDER: 'workers-ai', AI_MODEL: '@cf/meta/llama-4-scout-17b-16e-instruct' }

  it('calls the binding with the model and a guided_json body', async () => {
    const run = vi.fn(async () => ({ response: reply, usage: { prompt_tokens: 900, completion_tokens: 80 } }))
    const result = await getVisionProvider(env({ ...config, AI: { run } })).analyzeJob(input)

    const [model, body] = run.mock.calls[0] as unknown as [string, Record<string, unknown>]
    expect(model).toBe('@cf/meta/llama-4-scout-17b-16e-instruct')
    expect(body.guided_json).toBeDefined()
    expect(body.max_tokens).toBe(2048)
    expect(result.analysis.surfaces[0].priceBookName).toBe('Interior walls')
    expect(result.usage).toEqual({ inputTokens: 900, outputTokens: 80 })
  })

  it('asks Gemma 4 for a schema with reasoning off, in the fields it accepts', async () => {
    const run = vi.fn(async () => ({ choices: [{ message: { content: reply } }], usage: {} }))
    const gemma = { AI_PROVIDER: 'workers-ai', AI_MODEL: '@cf/google/gemma-4-26b-a4b-it' }
    const result = await getVisionProvider(env({ ...gemma, AI: { run } })).analyzeJob(input)

    const [, body] = run.mock.calls[0] as unknown as [string, Record<string, unknown>]
    expect(body.response_format).toMatchObject({ type: 'json_schema' })
    expect(body.max_completion_tokens).toBe(2048)
    expect(body.max_tokens).toBeUndefined()
    expect(body.chat_template_kwargs).toEqual({ enable_thinking: false })
    expect(result.analysis.surfaces[0].priceBookName).toBe('Interior walls')
  })

  it('is a 503 with instructions when the binding is missing', async () => {
    await expect(getVisionProvider(env(config)).analyzeJob(input)).rejects.toMatchObject({ status: 503 })
  })

  it('is a 503 when local dev has remote bindings off', async () => {
    const run = async () => {
      throw new Error('Binding AI needs to be run remotely')
    }
    await expect(getVisionProvider(env({ ...config, AI: { run } })).analyzeJob(input)).rejects.toMatchObject({
      status: 503,
    })
  })

  it('maps a quota message to 429 and anything else to 502, keeping the original text', async () => {
    const failing = (message: string) => ({
      run: async () => {
        throw new Error(message)
      },
    })
    await expect(
      getVisionProvider(env({ ...config, AI: failing('4006: daily free allocation of 10,000 neurons used') })).analyzeJob(input),
    ).rejects.toMatchObject({ status: 429 })
    await expect(getVisionProvider(env({ ...config, AI: failing('internal oops') })).analyzeJob(input)).rejects.toMatchObject({
      status: 502,
      detail: 'internal oops',
    })
    // An image or context limit is not a quota: waiting for the daily reset fixes nothing.
    await expect(
      getVisionProvider(env({ ...config, AI: failing('Too many images: limit is 1 per request') })).analyzeJob(input),
    ).rejects.toMatchObject({ status: 502 })
  })
})

describe('openai-compatible provider', () => {
  const config = {
    AI_PROVIDER: 'openai-compatible',
    AI_MODEL: 'deepseek-flash',
    AI_BASE_URL: 'https://api.example.test/v1/',
    AI_API_KEY: 'sk-test',
  }

  it('posts to /chat/completions with the model, a bearer key and json_object mode', async () => {
    const fetchMock = vi.fn(async () => Response.json({ choices: [{ message: { content: JSON.stringify(reply) } }] }))
    vi.stubGlobal('fetch', fetchMock)

    const result = await getVisionProvider(env(config)).analyzeJob(input)

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://api.example.test/v1/chat/completions')
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer sk-test')
    const body = JSON.parse(init.body as string)
    expect(body.model).toBe('deepseek-flash')
    expect(body.response_format).toEqual({ type: 'json_object' })
    expect(result.analysis.surfaces).toHaveLength(1)
  })

  it('sends no Authorization header when there is no key, as a local Ollama expects', async () => {
    const fetchMock = vi.fn(async () => Response.json({ choices: [{ message: { content: JSON.stringify(reply) } }] }))
    vi.stubGlobal('fetch', fetchMock)
    await getVisionProvider(env({ ...config, AI_API_KEY: undefined })).analyzeJob(input)
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect((init.headers as Record<string, string>).Authorization).toBeUndefined()
  })

  it('turns an upstream status into a VisionError with that status and the body as detail', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('rate limited', { status: 429 })))
    await expect(getVisionProvider(env(config)).analyzeJob(input)).rejects.toMatchObject({
      status: 429,
      detail: 'rate limited',
    })
  })

  it('turns a network failure into a 502', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => {
      throw new TypeError('fetch failed')
    }))
    await expect(getVisionProvider(env(config)).analyzeJob(input)).rejects.toMatchObject({ status: 502 })
  })
})
