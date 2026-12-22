import { chatVisionProvider, VisionError, type ChatSettings, type VisionProvider } from '../core'

/**
 * The slice of the Workers AI binding this app uses.
 *
 * Declared here rather than taken from the generated `Ai` type on purpose: that type
 * overloads `run` per known model id, and the model id here comes from configuration, so
 * it is a plain string by design. Declaring only `run` also lets tests pass a fake.
 */
export interface AiBinding {
  run(model: string, inputs: Record<string, unknown>): Promise<unknown>
}

/**
 * Cloudflare Workers AI through the `AI` binding.
 *
 * No API key: the binding authenticates as the account the Worker is deployed to, and
 * usage draws on that account's daily free Neuron allocation before any paid usage.
 * Cloudflare states that it does not train on customer content sent to Workers AI.
 *
 * In local development the binding only works as a remote binding, which needs a
 * Cloudflare login. vite.config.ts turns remote bindings off unless AI_REMOTE=1, so an
 * offline `npm run dev` keeps working in demo mode; this provider then fails with a
 * configuration error that says how to switch it on.
 */
export function workersAiProvider(ai: AiBinding | undefined, settings: ChatSettings): VisionProvider {
  return chatVisionProvider(settings, async (body) => {
    if (!ai || typeof ai.run !== 'function') {
      throw new VisionError(
        'The AI is not configured on this server.',
        503,
        'No Workers AI binding. Add "ai": { "binding": "AI" } to wrangler.jsonc; in local dev, ' +
          'run `npx wrangler login` and start with AI_REMOTE=1.',
      )
    }
    try {
      return await ai.run(settings.model, body)
    } catch (e) {
      throw toVisionError(e)
    }
  })
}

/**
 * The binding throws plain Errors whose messages are the only signal. Error codes are
 * not part of a documented contract, so this matches on wording only to choose between
 * "quota" and "anything else", and always keeps the original message for the log.
 */
function toVisionError(e: unknown): VisionError {
  if (e instanceof VisionError) return e
  const message = e instanceof Error ? e.message : String(e)
  // What the local stand-in binding throws when remote bindings are off in dev.
  if (/run remotely/i.test(message)) {
    return new VisionError(
      'The AI is not configured on this server.',
      503,
      `${message}. Run \`npx wrangler login\`, then start dev with AI_REMOTE=1.`,
    )
  }
  // Deliberately not a bare "limit": an image or context limit is not a quota, and
  // calling it one would tell the photo test to wait for a reset that fixes nothing.
  const status = /quota|neurons?\b|allocation|\b429\b|too many requests|rate.?limit/i.test(message) ? 429 : 502
  const friendly =
    status === 429
      ? 'The AI quota is used up for now. Try again later.'
      : 'The AI service could not read this job.'
  return new VisionError(friendly, status, message.slice(0, 500))
}
