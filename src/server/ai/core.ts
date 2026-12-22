/**
 * The provider-neutral half of scope analysis.
 *
 * Almost every hosted vision model now speaks some dialect of the OpenAI chat format:
 * a `messages` array whose user content mixes text parts and `image_url` parts. What
 * differs between providers is small and mechanical:
 *
 *   - how the request is transported (a Workers binding call, or an HTTPS POST);
 *   - which parameter asks for JSON, and in which shape;
 *   - what the max-output-tokens field is called;
 *   - whether the reply comes back as `{ response }` or as `{ choices[0].message }`;
 *   - how many images one call accepts.
 *
 * So this module owns everything else, once: the prompt, the request body, the batching
 * of photos, reading either reply shape, pulling JSON out of a chatty reply, validating
 * it, and merging batches. A provider is reduced to a `send(body)` function plus a few
 * settings, which is what makes swapping one for another a configuration change.
 */
import type { Confidence, ScopeAnalysis, ScopeItem } from '../../shared/types'
import { buildScopePrompt, buildScopeSchema } from './prompt'

export interface AnalyzeInput {
  description: string
  /** Raw image bytes with their MIME types, already downscaled by the client. */
  photos: Array<{ bytes: ArrayBuffer; contentType: string }>
  /** The contractor's own price book names, so the model maps onto real entries. */
  priceBookNames: string[]
}

/** Token counts as the provider reported them. Null means "not reported", never zero. */
export interface Usage {
  inputTokens: number | null
  outputTokens: number | null
}

export interface AnalyzeResult {
  analysis: ScopeAnalysis
  usage: Usage
  /** Model calls made. More than one when photos were split across calls. */
  calls: number
  provider: string
  model: string
}

export interface VisionProvider {
  readonly name: string
  readonly model: string
  analyzeJob(input: AnalyzeInput): Promise<AnalyzeResult>
}

/**
 * How the request asks for JSON. Providers disagree, and some models on the same
 * provider disagree with each other, so this is a setting rather than an assumption.
 *
 * - `json_schema`:      `response_format: { type: 'json_schema', json_schema: { name, schema, strict } }`
 *                       (OpenAI, and OpenAI-shaped models such as Qwen on Workers AI)
 * - `json_schema_bare`: `response_format: { type: 'json_schema', json_schema: <schema> }`
 *                       (the older Workers AI JSON mode shape)
 * - `guided_json`:      `guided_json: <schema>` (vLLM-style; Workers AI Mistral and Llama)
 * - `json_object`:      `response_format: { type: 'json_object' }`, JSON but no schema
 *                       (DeepSeek, and most OpenAI-compatible servers)
 * - `none`:             no JSON parameter at all; the prompt alone carries the shape
 */
export type JsonMode = 'json_schema' | 'json_schema_bare' | 'guided_json' | 'json_object' | 'none'

export const JSON_MODES: readonly JsonMode[] = [
  'json_schema',
  'json_schema_bare',
  'guided_json',
  'json_object',
  'none',
]

export interface ChatSettings {
  /** Shown in logs and the eval report, e.g. "workers-ai". */
  provider: string
  model: string
  jsonMode: JsonMode
  /** Images per call. Photos beyond this are split across calls and the results merged. */
  maxImagesPerCall: number
  /** Output ceiling. Workers AI defaults to 256 tokens, far too few for a scope. */
  maxTokens: number
  /** Name of the output-ceiling field: `max_tokens`, or `max_completion_tokens` on newer APIs. */
  maxTokensField: string
  /** Merged into every request body last, for provider-specific switches. */
  extraBody: Record<string, unknown>
}

/** Sends one chat request body and returns the provider's parsed reply, untouched. */
export type Send = (body: Record<string, unknown>) => Promise<unknown>

export class VisionError extends Error {
  readonly status: number
  readonly detail?: string

  constructor(message: string, status: number, detail?: string) {
    super(message)
    this.name = 'VisionError'
    this.status = status
    this.detail = detail
  }
}

/** Messages a contractor can act on, rather than a raw upstream status. */
export function describeFailure(status: number): string {
  if (status === 429) return 'The AI quota is used up for now. Try again later.'
  if (status === 401 || status === 403) return 'The AI key was rejected. Check the configuration.'
  if (status === 503) return 'The AI is not configured on this server.'
  if (status >= 500) return 'The AI service is having trouble. Try again shortly.'
  return 'The AI could not read this job.'
}

/**
 * Builds a provider from a transport. The returned provider batches photos, makes one
 * call per batch, and merges the batches into a single analysis.
 *
 * Batches run one after another rather than in parallel: a provider that rate limits per
 * second would reject the second of two simultaneous calls, and the common case is one
 * batch anyway.
 */
export function chatVisionProvider(settings: ChatSettings, send: Send): VisionProvider {
  return {
    name: settings.provider,
    model: settings.model,
    async analyzeJob({ description, photos, priceBookNames }) {
      const batches = chunk(photos, Math.max(1, settings.maxImagesPerCall))
      // A text-only request is still one call: the description alone can carry a job.
      if (batches.length === 0) batches.push([])

      const parts: Array<Omit<ScopeAnalysis, 'demo'>> = []
      const usages: Usage[] = []

      for (const batch of batches) {
        const body = buildRequestBody(settings, description, batch, priceBookNames)
        const reply = await send(body)
        const { content, usage, truncated } = readReply(reply)
        let parsed: unknown
        try {
          parsed = extractJson(content)
        } catch (e) {
          // An answer cut off by the output cap is a configuration problem, not a model
          // that cannot do the job, and the photo test must not score it as the latter.
          if (truncated) {
            throw new VisionError(
              'The AI answer was cut off before it finished.',
              502,
              `Output hit the ${settings.maxTokens}-token cap (finish_reason "length"). Raise AI_MAX_TOKENS.`,
            )
          }
          throw e
        }
        parts.push(normalize(parsed, priceBookNames))
        usages.push(usage)
      }

      return {
        analysis: { ...mergeAnalyses(parts), demo: false },
        usage: sumUsage(usages),
        calls: batches.length,
        provider: settings.provider,
        model: settings.model,
      }
    },
  }
}

/** The chat request body for one batch of photos. Exported for tests. */
export function buildRequestBody(
  settings: ChatSettings,
  description: string,
  photos: AnalyzeInput['photos'],
  priceBookNames: string[],
): Record<string, unknown> {
  const content: unknown[] = [{ type: 'text', text: buildScopePrompt(description, priceBookNames) }]
  for (const photo of photos) {
    content.push({
      type: 'image_url',
      image_url: { url: `data:${photo.contentType};base64,${toBase64(photo.bytes)}` },
    })
  }

  return {
    messages: [{ role: 'user', content }],
    // Scoping is a judgement task, not a creative one. Low temperature keeps repeated
    // analyses of the same job consistent.
    temperature: 0.2,
    [settings.maxTokensField]: settings.maxTokens,
    ...jsonParameters(settings.jsonMode, buildScopeSchema(priceBookNames)),
    ...settings.extraBody,
  }
}

function jsonParameters(mode: JsonMode, schema: object): Record<string, unknown> {
  switch (mode) {
    case 'json_schema':
      return {
        response_format: {
          type: 'json_schema',
          json_schema: { name: 'scope_analysis', schema, strict: true },
        },
      }
    case 'json_schema_bare':
      return { response_format: { type: 'json_schema', json_schema: schema } }
    case 'guided_json':
      return { guided_json: schema }
    case 'json_object':
      return { response_format: { type: 'json_object' } }
    case 'none':
      return {}
  }
}

/**
 * Reads either reply shape into the model's content plus token usage.
 *
 * - Workers AI's own shape: `{ response, usage }`. In JSON mode `response` is sometimes
 *   already a parsed object rather than a string.
 * - The OpenAI shape: `{ choices: [{ message: { content } }], usage }`. Workers AI models
 *   that follow the OpenAI schema (Qwen, for one) reply this way through the binding too.
 *
 * Exported for tests.
 */
export function readReply(reply: unknown): { content: unknown; usage: Usage; truncated: boolean } {
  const body = (reply ?? {}) as Record<string, unknown>
  const usage = readUsage(body.usage)

  const choices = body.choices
  if (Array.isArray(choices) && choices.length > 0) {
    const choice = (choices[0] ?? {}) as Record<string, unknown>
    const message = choice.message as Record<string, unknown> | undefined
    return { content: message?.content ?? null, usage, truncated: choice.finish_reason === 'length' }
  }
  if ('response' in body) return { content: body.response, usage, truncated: body.finish_reason === 'length' }

  throw new VisionError(
    'The model returned a response we could not read.',
    502,
    `Unrecognised reply shape: ${snippet(reply)}`,
  )
}

function readUsage(raw: unknown): Usage {
  const usage = (raw ?? {}) as Record<string, unknown>
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null)
  return {
    inputTokens: num(usage.prompt_tokens) ?? num(usage.input_tokens),
    outputTokens: num(usage.completion_tokens) ?? num(usage.output_tokens),
  }
}

/** Unknown in any batch makes the total unknown: a partial sum would read as a real figure. */
function sumUsage(usages: Usage[]): Usage {
  const total = (pick: (u: Usage) => number | null) =>
    usages.reduce<number | null>((sum, u) => {
      const value = pick(u)
      return sum === null || value === null ? null : sum + value
    }, 0)
  return { inputTokens: total((u) => u.inputTokens), outputTokens: total((u) => u.outputTokens) }
}

/**
 * Pulls the JSON object out of whatever the model said.
 *
 * With a schema enforced, the content is the object, or a string of exactly it. Without
 * one, models wrap it in a code fence, put a sentence before it, or (reasoning models)
 * think out loud in a `<think>` block first. This accepts all of those and nothing
 * looser: it never tries to repair broken JSON, because a repaired guess is worse than a
 * clear failure.
 *
 * Exported for tests.
 */
export function extractJson(content: unknown): unknown {
  if (content !== null && typeof content === 'object') return content
  if (typeof content !== 'string' || !content.trim()) {
    throw new VisionError('The model returned an empty response.', 502)
  }

  let text = content.replace(/<think>[\s\S]*?<\/think>/gi, '').trim()
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i)
  if (fenced) text = fenced[1].trim()

  try {
    return JSON.parse(text)
  } catch {
    // Prose around the object: take the outermost braces and try once more.
    const start = text.indexOf('{')
    const end = text.lastIndexOf('}')
    if (start !== -1 && end > start) {
      try {
        return JSON.parse(text.slice(start, end + 1))
      } catch {
        // fall through to the error below
      }
    }
  }
  throw new VisionError(
    'The model returned a response we could not read.',
    502,
    `Unparseable content: ${snippet(content)}`,
  )
}

/**
 * Trusts nothing from the model.
 *
 * Structured output makes the shape likely, not guaranteed, and a malformed field must
 * not reach the UI. Any priceBookName the model invented is dropped to null rather than
 * matched loosely, because a wrong mapping silently attaches the wrong rate to a line.
 * The empty-string "nothing fits" answer from the schema becomes null the same way.
 */
export function normalize(raw: unknown, priceBookNames: string[]): Omit<ScopeAnalysis, 'demo'> {
  const known = new Set(priceBookNames)
  const source = (raw ?? {}) as Record<string, unknown>

  const items = (value: unknown): ScopeItem[] =>
    (Array.isArray(value) ? value : [])
      .map((entry): ScopeItem | null => {
        const item = (entry ?? {}) as Record<string, unknown>
        const label = typeof item.label === 'string' ? item.label.trim() : ''
        if (!label) return null

        const name = typeof item.priceBookName === 'string' ? item.priceBookName.trim() : ''
        const confidence = item.confidence
        return {
          label: label.slice(0, 200),
          priceBookName: known.has(name) ? name : null,
          confidence: isConfidence(confidence) ? confidence : 'low',
          reason: typeof item.reason === 'string' ? item.reason.trim().slice(0, 400) : '',
        }
      })
      .filter((item): item is ScopeItem => item !== null)
      .slice(0, 40)

  return {
    surfaces: items(source.surfaces),
    conditions: items(source.conditions),
    uncertainties: (Array.isArray(source.uncertainties) ? source.uncertainties : [])
      .filter((u): u is string => typeof u === 'string' && u.trim().length > 0)
      .map((u) => u.trim().slice(0, 300))
      .slice(0, 10),
  }
}

const isConfidence = (v: unknown): v is Confidence =>
  v === 'high' || v === 'medium' || v === 'low'

const CONFIDENCE_RANK: Record<Confidence, number> = { low: 0, medium: 1, high: 2 }

/**
 * Combines the analyses of several photo batches into one.
 *
 * Two batches of the same room will both report "Interior walls". Items are the same
 * when they map to the same price book entry, or, when unmapped, carry the same label.
 * The duplicate with the higher confidence wins, because a second photo that shows the
 * surface plainly should upgrade a first photo's guess, never the reverse.
 *
 * Exported for tests.
 */
export function mergeAnalyses(parts: Array<Omit<ScopeAnalysis, 'demo'>>): Omit<ScopeAnalysis, 'demo'> {
  if (parts.length === 1) return parts[0]

  const mergeItems = (lists: ScopeItem[][]): ScopeItem[] => {
    const byKey = new Map<string, ScopeItem>()
    for (const item of lists.flat()) {
      const key = item.priceBookName ?? `label:${item.label.toLowerCase()}`
      const existing = byKey.get(key)
      if (!existing || CONFIDENCE_RANK[item.confidence] > CONFIDENCE_RANK[existing.confidence]) {
        byKey.set(key, item)
      }
    }
    return [...byKey.values()].slice(0, 40)
  }

  return {
    surfaces: mergeItems(parts.map((p) => p.surfaces)),
    conditions: mergeItems(parts.map((p) => p.conditions)),
    uncertainties: [...new Set(parts.flatMap((p) => p.uncertainties))].slice(0, 10),
  }
}

function chunk<T>(list: T[], size: number): T[][] {
  const out: T[][] = []
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size))
  return out
}

/** Chunked to avoid blowing the argument limit on a large image. */
export function toBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer)
  let binary = ''
  const CHUNK = 0x8000
  for (let i = 0; i < bytes.length; i += CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK))
  }
  return btoa(binary)
}

/** A short, log-safe excerpt of an unexpected value. */
export function snippet(value: unknown): string {
  let text: string
  try {
    text = typeof value === 'string' ? value : JSON.stringify(value)
  } catch {
    text = String(value)
  }
  return (text ?? '').slice(0, 500)
}
