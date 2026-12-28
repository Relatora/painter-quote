import { useCallback, useEffect, useState } from 'react'
import { CURRENCIES, CURRENCY_LABEL, type Contractor } from '../../shared/types'
import { parsePriceToCents, formatCents } from '../../shared/pricing'
import { api, ApiError, type AuthState } from '../lib/api'
import {
  BackIcon,
  Button,
  Choice,
  ButtonLink,
  ErrorNote,
  Field,
  IconLink,
  LoadingBlock,
  SelectField,
} from '../components/ui'
import { currentTheme, setTheme, type Theme } from '../lib/theme'
import { toast } from '../components/toast'

export default function Settings() {
  const [contractor, setContractor] = useState<Contractor | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [dirty, setDirty] = useState(false)
  const [theme, setShownTheme] = useState<Theme>(currentTheme)
  const [auth, setAuth] = useState<AuthState | null>(null)

  // Held as text so a half typed value like "8." does not get coerced mid keystroke.
  const [taxText, setTaxText] = useState('')
  const [minimumText, setMinimumText] = useState('')

  const load = useCallback(async () => {
    setError(null)
    try {
      const [c, me] = await Promise.all([api.getContractor(), api.me()])
      setContractor(c)
      setAuth(me)
      setTaxText((c.taxRateBps / 100).toString())
      setMinimumText((c.jobMinimumCents / 100).toFixed(2))
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not load settings.')
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  function set(patch: Partial<Contractor>) {
    setContractor((c) => (c ? { ...c, ...patch } : c))
    setDirty(true)
  }

  async function save() {
    if (!contractor) return
    setSaving(true)
    setError(null)
    try {
      const taxPercent = Number.parseFloat(taxText)
      const updated = await api.updateContractor({
        companyName: contractor.companyName,
        ownerName: contractor.ownerName,
        email: contractor.email,
        phone: contractor.phone,
        address: contractor.address,
        currency: contractor.currency,
        quoteTerms: contractor.quoteTerms,
        // Percent in, basis points out. 8.25 becomes 825.
        taxRateBps: Number.isFinite(taxPercent) ? Math.round(taxPercent * 100) : 0,
        jobMinimumCents: parsePriceToCents(minimumText),
      })
      setContractor(updated)
      setDirty(false)
      toast('Saved')
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not save.')
    } finally {
      setSaving(false)
    }
  }

  if (!contractor && !error) return <LoadingBlock label="Loading settings" />

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="pt-safe sticky top-0 z-20 bg-canvas">
        <div className="mx-auto max-w-2xl px-1.5 py-1">
          <IconLink to="/quotes" label="Back to quotes">
            <BackIcon className="h-7 w-7" />
          </IconLink>
        </div>
      </header>
      <h1 className="sign mx-auto w-full max-w-2xl px-5 pb-6 text-[2rem]">Settings</h1>

      {/* Takes effect at once and stays on this device, so it is not part of the form. */}
      <section className="mx-auto w-full max-w-2xl px-5 pb-9">
        <h2 className="sign mb-3 text-[1.5625rem]">Appearance</h2>
        <Choice
          label="Appearance"
          value={theme}
          options={[
            { value: 'light', label: 'Light' },
            { value: 'dark', label: 'Dark' },
          ]}
          onChange={(next) => {
            setTheme(next)
            setShownTheme(next)
          }}
        />
        <p className="mt-2 text-[0.9375rem] text-body">
          Light is easier to read outdoors. Your customers always see a light quote.
        </p>
      </section>

      {error && (
        <div className="mx-auto w-full max-w-2xl">
          {/* Retrying a failed save sends it again. Reloading would throw the edits away. */}
          <ErrorNote message={error} onRetry={() => void (contractor ? save() : load())} />
        </div>
      )}

      {contractor && (
        <>
          <section className="mx-auto w-full max-w-2xl gap-5 space-y-5 px-5 pb-9 tab:grid tab:grid-cols-2 tab:space-y-0">
            <h2 className="sign text-[1.5625rem] tab:col-span-2">Your business</h2>
            <Field
              label="Company name"
              value={contractor.companyName}
              onChange={(v) => set({ companyName: v })}
              placeholder="Riverside Painting"
              hint="This appears at the top of every quote you send."
            />
            <Field
              label="Your name"
              value={contractor.ownerName ?? ''}
              onChange={(v) => set({ ownerName: v })}
              placeholder="Full name"
            />
            <Field
              label="Phone"
              value={contractor.phone ?? ''}
              onChange={(v) => set({ phone: v })}
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              placeholder="(555) 123-4567"
            />
            <Field
              label="Email"
              value={contractor.email ?? ''}
              onChange={(v) => set({ email: v })}
              type="email"
              inputMode="email"
              autoComplete="email"
              placeholder="you@example.com"
            />
            <Field
              label="Business address"
              value={contractor.address ?? ''}
              onChange={(v) => set({ address: v })}
              placeholder="Street, city, state"
            />
          </section>

          <section className="mx-auto w-full max-w-2xl gap-5 space-y-5 px-5 pb-9 tab:grid tab:grid-cols-2 tab:space-y-0">
            <h2 className="sign text-[1.5625rem] tab:col-span-2">Pricing</h2>
            <SelectField
              label="Currency"
              value={contractor.currency}
              options={CURRENCIES.map((value) => ({ value, label: CURRENCY_LABEL[value] }))}
              onChange={(currency) => set({ currency })}
              hint="For new quotes and any you have not sent. Your prices keep their numbers: nothing is converted."
            />
            <Field
              label="Sales tax rate"
              value={taxText}
              onChange={(v) => {
                setTaxText(v)
                setDirty(true)
              }}
              inputMode="decimal"
              placeholder="8.25"
              hint="A percentage. Leave at 0 if you do not charge tax on labor."
            />
            <Field
              label="Minimum job charge"
              value={minimumText}
              onChange={(v) => {
                setMinimumText(v)
                setDirty(true)
              }}
              inputMode="decimal"
              placeholder="250.00"
              hint={
                contractor.jobMinimumCents > 0
                  ? `Quotes below ${formatCents(contractor.jobMinimumCents, contractor.currency)} are topped up to it.`
                  : 'Small jobs will not be topped up while this is 0.'
              }
            />
          </section>

          <section className="mx-auto w-full max-w-2xl space-y-5 px-5 pb-9">
            <h2 className="sign text-[1.5625rem]">Terms</h2>
            <Field
              label="Terms shown on every quote"
              value={contractor.quoteTerms ?? ''}
              onChange={(v) => set({ quoteTerms: v })}
              multiline
              hint="Keep the estimate language. It protects you if site conditions differ from the photos."
            />
          </section>

          <section className="mx-auto w-full max-w-2xl px-5 pb-9">
            <h2 className="sign mb-3 text-[1.5625rem]">Account</h2>
            {auth?.demo ? (
              <>
                <p className="mb-4 text-base text-body">
                  You are on the shared demo account. Sign in with your email to keep your
                  own quotes and price book.
                </p>
                <ButtonLink to="/signin" className="w-full">
                  Sign in
                </ButtonLink>
              </>
            ) : (
              <>
                <p className="mb-4 text-base text-body">
                  Signed in as {contractor.email ?? 'your account'}.
                </p>
                <Button
                  variant="secondary"
                  className="w-full"
                  onClick={async () => {
                    await api.logout().catch(() => undefined)
                    window.location.href = '/signin'
                  }}
                >
                  Sign out
                </Button>
              </>
            )}
          </section>

          <footer className="sticky bottom-0 mt-auto border-t-2 border-ink bg-canvas">
            <div className="pb-safe mx-auto max-w-2xl px-5 pt-4">
              <Button
                size="lg"
                className="w-full"
                onClick={() => void save()}
                busy={saving}
                disabled={!dirty}
              >
                {dirty ? 'Save changes' : 'Saved'}
              </Button>
            </div>
          </footer>
        </>
      )}
    </div>
  )
}
