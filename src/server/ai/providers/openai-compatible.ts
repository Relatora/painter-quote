import {
  chatVisionProvider,
  describeFailure,
  VisionError,
  type ChatSettings,
  type VisionProvider,
} from '../core'

/**
 * Any server that implements the OpenAI chat completions endpoint.
 *
 * That covers most of the field: OpenAI itself, DeepSeek, OpenRouter, Groq, Google's
 * Gemini compatibility endpoint, Cloudflare's own REST endpoint for Workers AI, and
 * self-hosted Ollama or vLLM. Moving between them is a change of AI_BASE_URL, AI_MODEL
 * and AI_API_KEY, not of code.
 *
 * Moving between them also moves where customer photos go. Each provider has its own
 * data retention and training terms, so check them before pointing production at one.
 */
export function openAiCompatibleProvider(
  baseUrl: string,
  apiKey: string | undefined,
  settings: ChatSettings,
): VisionProvider {
  const endpoint = `${baseUrl.replace(/\/+$/, '')}/chat/completions`

  return chatVisionProvider(settings, async (body) => {
    let res: Response
    try {
      res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          // Optional: a local Ollama needs no key, and sending an empty bearer token
          // makes some servers reject a request they would otherwise accept.
          ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
        },
        body: JSON.stringify({ model: settings.model, ...body }),
        // A vision call on six photos is slow, but one that has not answered in a minute
        // is not going to; fail it so the painter can retry instead of watching a spinner.
        signal: AbortSignal.timeout(60_000),
      })
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e)
      throw new VisionError(describeFailure(502), 502, `Request failed: ${message}`.slice(0, 500))
    }

    if (!res.ok) {
      const detail = await res.text().catch(() => '')
      throw new VisionError(describeFailure(res.status), res.status, detail.slice(0, 500))
    }
    return res.json()
  })
}
