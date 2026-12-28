/**
 * Scope analysis: which AI reads the job photos is configuration, not code.
 *
 *   AI_PROVIDER             "workers-ai" | "openai-compatible" | "demo"
 *   AI_MODEL                the provider's model id
 *   AI_BASE_URL             openai-compatible only, e.g. https://api.deepseek.com
 *   AI_API_KEY              openai-compatible only, a Wrangler secret (never in wrangler.jsonc)
 *   AI_JSON_MODE            optional; see JsonMode in core.ts. Defaults per model, then per provider.
 *   AI_MAX_IMAGES_PER_CALL  optional; photos beyond it are split across calls and merged
 *   AI_MAX_TOKENS           optional output ceiling, default 2048
 *   AI_EXTRA_BODY           optional JSON object merged into every request, for switches
 *                           only one provider has (a reasoning effort, a safety setting)
 *
 * DEMO_MODE=1 overrides all of it with the offline stub.
 *
 * A misconfiguration fails loudly with a 503 and says what is missing. The previous
 * behaviour, quietly serving the demo stub when a key was absent, would let a production
 * deploy hand every contractor the same canned bathroom and look healthy doing it.
 */
import { JSON_MODES, VisionError, type ChatSettings, type JsonMode, type VisionProvider } from './core'
import { demoProvider } from './providers/demo'
import { openAiCompatibleProvider } from './providers/openai-compatible'
import { workersAiProvider, type AiBinding } from './providers/workers-ai'

export { VisionError } from './core'
export type { AnalyzeInput, AnalyzeResult, Usage, VisionProvider, JsonMode } from './core'

export const PROVIDERS = ['workers-ai', 'openai-compatible', 'demo'] as const
export type ProviderName = (typeof PROVIDERS)[number]

export interface AiEnv {
  DEMO_MODE: string
  AI?: unknown
  AI_PROVIDER?: string
  AI_MODEL?: string
  AI_BASE_URL?: string
  AI_API_KEY?: string
  AI_JSON_MODE?: string
  AI_MAX_IMAGES_PER_CALL?: string
  AI_MAX_TOKENS?: string
  AI_EXTRA_BODY?: string
}

/** A validated configuration. Everything a provider needs, with defaults applied. */
export interface AiConfig {
  provider: ProviderName
  settings: ChatSettings
  baseUrl?: string
  apiKey?: string
}

/**
 * Known quirks of specific models, so the common choices work with only AI_MODEL set.
 * Anything here can still be overridden by its env var. A model missing from this table
 * gets the provider default, which is the conservative choice.
 *
 * Sources: each model's input schema in the Workers AI catalogue.
 */
const MODEL_HINTS: Record<string, Partial<ChatSettings>> = {
  // OpenAI-shaped, like Qwen below. It can reason before answering; reasoning bills as
  // output, so it stays off unless the photo test shows it finds more.
  '@cf/google/gemma-4-26b-a4b-it': {
    jsonMode: 'json_schema',
    maxTokensField: 'max_completion_tokens',
    extraBody: { chat_template_kwargs: { enable_thinking: false } },
  },
  // OpenAI-shaped: `response_format.json_schema` takes `{ name, schema }`, `max_tokens` is
  // deprecated in favour of `max_completion_tokens`, and reasoning is on by default at
  // the highest effort. Reasoning tokens bill as output, the expensive side, so ask for
  // the lowest effort; raise it through AI_EXTRA_BODY if the photo test says it helps.
  '@cf/qwen/qwen3.8-27b': {
    jsonMode: 'json_schema',
    maxTokensField: 'max_completion_tokens',
    extraBody: { reasoning_effort: 'low' },
    // Reasoning tokens count against the output cap, so leave room for them.
    maxTokens: 4096,
  },
  // `guided_json` is the only structured-output parameter in this model's schema.
  '@cf/mistralai/mistral-small-3.1-24b-instruct': { jsonMode: 'guided_json' },
  // Accepts `guided_json` and `response_format`; the former's shape is the documented one.
  '@cf/meta/llama-4-scout-17b-16e-instruct': { jsonMode: 'guided_json' },
}

const PROVIDER_DEFAULTS: Record<Exclude<ProviderName, 'demo'>, { model?: string; jsonMode: JsonMode }> = {
  // No default model in code: wrangler.jsonc names one, provisional until the
  // photo test confirms it, so the choice is visible in config rather than buried here. A
  // deploy with AI_MODEL unset fails loudly instead. Unknown Workers AI models get no JSON
  // parameter, because some reject parameters their schema does not list.
  'workers-ai': { jsonMode: 'none' },
  // JSON-object mode is the one structured option nearly every compatible server accepts.
  'openai-compatible': { jsonMode: 'json_object' },
}

/** Photos sent per analysis are capped by the route; this only splits them into calls. */
const DEFAULT_MAX_IMAGES_PER_CALL = 6
const DEFAULT_MAX_TOKENS = 2048

/**
 * Chooses the provider for a production request. DEMO_MODE=1 always wins, so a demo in
 * front of a contractor never depends on a live API call succeeding.
 */
export function getVisionProvider(env: AiEnv): VisionProvider {
  if (env.DEMO_MODE === '1') return demoProvider()
  return createProvider(resolveAiConfig(env), env.AI)
}

/** Builds a provider from a resolved configuration, ignoring DEMO_MODE. Used by the photo test. */
export function createProvider(config: AiConfig, aiBinding: unknown): VisionProvider {
  switch (config.provider) {
    case 'demo':
      return demoProvider()
    case 'workers-ai':
      return workersAiProvider(aiBinding as AiBinding | undefined, config.settings)
    case 'openai-compatible':
      return openAiCompatibleProvider(config.baseUrl!, config.apiKey, config.settings)
  }
}

/**
 * Reads and validates the AI_* variables. Throws a 503 VisionError naming every problem
 * at once, so fixing a deploy takes one round trip rather than one per missing variable.
 */
export function resolveAiConfig(env: AiEnv): AiConfig {
  const problems: string[] = []
  const provider = (env.AI_PROVIDER ?? '').trim()

  if (!isProvider(provider)) {
    throw configError([
      `AI_PROVIDER must be one of ${PROVIDERS.join(', ')}; got "${provider || '(unset)'}".`,
    ])
  }
  if (provider === 'demo') {
    return { provider, settings: { ...baseSettings('demo', 'demo'), jsonMode: 'none' } }
  }

  const defaults = PROVIDER_DEFAULTS[provider]
  const model = (env.AI_MODEL ?? '').trim() || defaults.model || ''
  if (!model) problems.push('AI_MODEL is not set.')

  const hint = MODEL_HINTS[model] ?? {}

  const jsonModeRaw = (env.AI_JSON_MODE ?? '').trim()
  let jsonMode: JsonMode = hint.jsonMode ?? defaults.jsonMode
  if (jsonModeRaw) {
    if (isJsonMode(jsonModeRaw)) jsonMode = jsonModeRaw
    else problems.push(`AI_JSON_MODE must be one of ${JSON_MODES.join(', ')}; got "${jsonModeRaw}".`)
  }

  const maxImagesPerCall = positiveInt(
    env.AI_MAX_IMAGES_PER_CALL,
    hint.maxImagesPerCall ?? DEFAULT_MAX_IMAGES_PER_CALL,
    'AI_MAX_IMAGES_PER_CALL',
    problems,
  )
  const maxTokens = positiveInt(env.AI_MAX_TOKENS, hint.maxTokens ?? DEFAULT_MAX_TOKENS, 'AI_MAX_TOKENS', problems)

  let extraBody: Record<string, unknown> = { ...(hint.extraBody ?? {}) }
  const extraRaw = (env.AI_EXTRA_BODY ?? '').trim()
  if (extraRaw) {
    try {
      const parsed: unknown = JSON.parse(extraRaw)
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('not an object')
      extraBody = { ...extraBody, ...(parsed as Record<string, unknown>) }
    } catch {
      problems.push('AI_EXTRA_BODY must be a JSON object.')
    }
  }

  let baseUrl: string | undefined
  if (provider === 'openai-compatible') {
    baseUrl = (env.AI_BASE_URL ?? '').trim()
    if (!/^https?:\/\//.test(baseUrl)) problems.push('AI_BASE_URL must be an http(s) URL.')
  }

  if (problems.length > 0) throw configError(problems)

  return {
    provider,
    baseUrl,
    apiKey: env.AI_API_KEY?.trim() || undefined,
    settings: {
      ...baseSettings(provider, model),
      jsonMode,
      maxImagesPerCall,
      maxTokens,
      maxTokensField: hint.maxTokensField ?? 'max_tokens',
      extraBody,
    },
  }
}

function baseSettings(provider: string, model: string): ChatSettings {
  return {
    provider,
    model,
    jsonMode: 'none',
    maxImagesPerCall: DEFAULT_MAX_IMAGES_PER_CALL,
    maxTokens: DEFAULT_MAX_TOKENS,
    maxTokensField: 'max_tokens',
    extraBody: {},
  }
}

function positiveInt(raw: string | undefined, fallback: number, name: string, problems: string[]): number {
  const text = (raw ?? '').trim()
  if (!text) return fallback
  const value = Number(text)
  if (!Number.isInteger(value) || value < 1) {
    problems.push(`${name} must be a positive whole number; got "${text}".`)
    return fallback
  }
  return value
}

function configError(problems: string[]): VisionError {
  return new VisionError('The AI is not configured on this server.', 503, problems.join(' '))
}

const isProvider = (v: string): v is ProviderName => (PROVIDERS as readonly string[]).includes(v)
const isJsonMode = (v: string): v is JsonMode => (JSON_MODES as readonly string[]).includes(v)
