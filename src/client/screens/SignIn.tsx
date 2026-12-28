import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { BRAND } from '../../shared/brand'
import { api, ApiError } from '../lib/api'
import { Button, ButtonLink, ErrorNote, Field } from '../components/ui'
import { Tape } from '../components/tape'

/**
 * Magic link sign-in. No password, so there is nothing to choose, forget, or reset.
 *
 * A painter checks email on the same phone they are holding, which makes the link the
 * shortest path in rather than a compromise.
 */
export default function SignIn() {
  const [params] = useSearchParams()
  const [email, setEmail] = useState('')
  const [sending, setSending] = useState(false)
  const [sent, setSent] = useState(false)
  const [devLink, setDevLink] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(
    params.get('error') === 'link'
      ? 'That sign-in link has expired or was already used. Request a new one.'
      : null,
  )

  async function submit() {
    setSending(true)
    setError(null)
    try {
      const result = await api.requestSignIn(email.trim())
      setSent(true)
      setDevLink(result.devLink ?? null)
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not send the link.')
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="flex min-h-dvh flex-col overflow-clip tab:grid tab:grid-cols-2">
      <header className="pt-safe relative bg-plaster">
        <div className="mx-auto max-w-md px-6 pt-20 pb-16 tab:mx-0 tab:max-w-none tab:px-10 tab:pt-24">
          <h1 className="sign text-[3.25rem] tab:text-[clamp(3.25rem,8.5vw,6.5rem)]">{BRAND}</h1>
        </div>
        {/* The tape line between the wall and the trim. It peels once the link is sent. */}
        <div className="absolute inset-x-0 -bottom-4 h-8 tab:top-0 tab:right-0 tab:bottom-auto tab:left-auto tab:h-dvh tab:w-0">
          {/* Two panes meet on their long edge, so on a tablet the same strip runs down it. */}
          <div className="absolute inset-y-0 -inset-x-2 -rotate-[0.9deg] tab:inset-auto tab:top-1/2 tab:left-0 tab:h-11 tab:w-[110dvh] tab:-translate-x-1/2 tab:-translate-y-1/2 tab:rotate-[89deg]">
            <Tape on={!sent} durationMs={700} />
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-md px-6 pt-14 pb-10 tab:self-center tab:px-12 tab:pt-10">
        {error && <ErrorNote message={error} className="mb-6" />}

        {sent ? (
          <>
            <h2 className="sign text-[1.75rem]">Check your email</h2>
            <p className="mt-2 mb-7 text-[1.0625rem] text-body">
              We sent a sign-in link to {email.trim()}. It works once and expires in 15 minutes.
            </p>
            {devLink && (
              <div className="mb-7">
                <p className="mb-3 text-base">
                  Demo mode: no email is set up, so the link is here instead.
                </p>
                <ButtonLink variant="primary" size="lg" className="w-full" href={devLink}>
                  Open the sign-in link
                </ButtonLink>
              </div>
            )}
            <Button
              variant="secondary"
              className="w-full"
              onClick={() => {
                setSent(false)
                setDevLink(null)
              }}
            >
              Use a different email
            </Button>
          </>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault()
              void submit()
            }}
          >
            <p className="mb-7 text-[1.25rem] leading-snug font-medium">
              Photograph the job. Send the quote before you leave the driveway.
            </p>
            <Field
              label="Email"
              value={email}
              onChange={setEmail}
              type="email"
              inputMode="email"
              autoComplete="email"
              placeholder="you@example.com"
              hint="We’ll email you a link. No password to remember."
            />
            <Button
              type="submit"
              size="lg"
              className="mt-5 w-full"
              busy={sending}
              disabled={email.trim().length === 0}
            >
              Send me a link
            </Button>
          </form>
        )}
      </main>
    </div>
  )
}
