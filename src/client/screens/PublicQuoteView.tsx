import { useCallback, useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import type { PublicQuote } from '../../shared/types'
import { CATEGORY_LABEL, CATEGORY_ORDER, UNIT_LABEL } from '../../shared/types'
import { formatCents } from '../../shared/pricing'
import { api, photoUrl, ApiError } from '../lib/api'
import { Button, ButtonLink, ErrorNote, LoadingBlock } from '../components/ui'

const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })

/**
 * The customer-facing quote.
 *
 * This is the only surface a homeowner ever sees, and it has to read as something a real
 * business sent, not as an app screen. The painter's name leads, the price follows at once
 * because that is what was asked for, and the detail behind it comes after. No tape here:
 * tape means unsettled, and nothing on a sent quote is. Always light, whatever the painter
 * chose for the app: it is a document, and the customer has no switch.
 */
export default function PublicQuoteView() {
  const { token = '' } = useParams()
  const [quote, setQuote] = useState<PublicQuote | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    setError(null)
    try {
      setQuote(await api.getPublicQuote(token))
    } catch (e) {
      setError(
        e instanceof ApiError && e.status === 404
          ? 'This quote link is no longer valid. Ask your painter for a new one.'
          : e instanceof ApiError && e.status === 409
            ? 'Your painter is updating this quote. Check back in a few minutes.'
            : 'This quote could not be loaded.',
      )
    }
  }, [token])

  useEffect(() => {
    void load()
  }, [load])

  // The title is also the file name a browser suggests for the PDF.
  useEffect(() => {
    if (!quote) return
    const before = document.title
    document.title = `${quote.company.name} quote ${quote.quoteNumber}`
    return () => {
      document.title = before
    }
  }, [quote])

  if (error)
    return (
      <main className="mx-auto max-w-xl py-6">
        <ErrorNote message={error} onRetry={() => void load()} />
      </main>
    )
  if (!quote) return <LoadingBlock label="Opening your quote" />

  const { totals, company } = quote
  const groups = CATEGORY_ORDER.map((category) => ({
    category,
    entries: quote.lineItems.filter((i) => i.category === category),
  })).filter((g) => g.entries.length > 0)
  const [lead, ...otherPhotos] = quote.photoIds
  const contact = company.phone || company.email
  const expired = quote.expiresAt !== null && new Date(quote.expiresAt) < new Date()

  return (
    <div className="min-h-dvh sm:bg-plaster sm:py-10 print:bg-canvas print:py-0">
      <article className="mx-auto max-w-2xl bg-canvas px-6 pt-8 pb-10 sm:px-14 sm:pt-14 sm:pb-16 print:p-0">
        <header>
          <p className="sign text-[1.75rem] sm:text-[2.25rem]">{company.name}</p>
          <div className="mt-2 text-base text-body">
            {company.ownerName && <p>{company.ownerName}</p>}
            {company.address && <p>{company.address}</p>}
            {company.phone && <p>{company.phone}</p>}
            {company.email && <p className="break-words">{company.email}</p>}
          </div>
        </header>

        <section className="mt-9 border-t-2 border-ink pt-6">
          <h1 className="text-[1.375rem] leading-tight font-bold">{quote.title}</h1>
          {(quote.customerName || quote.jobAddress) && (
            <p className="mt-1.5 text-base text-body">
              {quote.customerName && <>For {quote.customerName}</>}
              {quote.customerName && quote.jobAddress && <br />}
              {quote.jobAddress}
            </p>
          )}
          <p className="sign tabular mt-6 text-[3.25rem] sm:text-[4rem]">{formatCents(totals.totalCents, quote.currency)}</p>
          <p className="mt-2 text-base text-body">
            {totals.taxCents > 0 && 'Tax included. '}
            Quote {quote.quoteNumber}, {formatDate(quote.createdAt)}.
            {quote.expiresAt && !expired && <> Good until {formatDate(quote.expiresAt)}.</>}
          </p>
          {expired && quote.expiresAt && (
            <p className="mt-3 text-[1.0625rem] font-semibold">
              This price was good until {formatDate(quote.expiresAt)}. Ask for an up-to-date one before you decide.
            </p>
          )}
          {contact && (
            <div className="no-print mt-6 grid gap-2.5 sm:flex">
              {company.phone && (
                <ButtonLink variant="primary" size="lg" href={`tel:${company.phone.replace(/[^\d+]/g, '')}`}>
                  Call {company.ownerName?.split(/\s+/)[0] ?? company.name}
                </ButtonLink>
              )}
              {company.email && (
                <ButtonLink
                  variant={company.phone ? 'secondary' : 'primary'}
                  size="lg"
                  href={`mailto:${company.email}?subject=${encodeURIComponent(`Quote ${quote.quoteNumber}: ${quote.title}`)}`}
                >
                  Reply by email
                </ButtonLink>
              )}
            </div>
          )}
        </section>

        {lead && (
          <section aria-label="Job photos" className="mt-9 grid grid-cols-3 gap-1">
            <img
              src={photoUrl(lead)}
              alt="The job"
              className="col-span-3 max-h-96 w-full bg-plaster object-cover print:max-h-60"
            />
            {otherPhotos.map((id) => (
              <img
                key={id}
                src={photoUrl(id)}
                alt="The job"
                className="aspect-square w-full bg-plaster object-cover"
              />
            ))}
          </section>
        )}

        <h2 className="sign mt-11 text-[1.5625rem]">What’s included</h2>
        {groups.map(({ category, entries }) => (
          <section key={category} className="mt-6">
            <h3 className="border-b border-ink pb-2 text-[1.0625rem] font-bold">{CATEGORY_LABEL[category]}</h3>
            <ul>
              {entries.map((item, i) => (
                <li key={i} className="print-avoid-break flex items-baseline gap-5 border-b border-line py-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-[1.0625rem] font-medium">{item.name}</p>
                    {item.description && <p className="mt-0.5 text-[0.9375rem] text-body">{item.description}</p>}
                    {item.unitType !== 'flat' && (
                      <p className="tabular mt-0.5 text-[0.9375rem] text-body">
                        {item.quantity.toLocaleString('en-US')} {UNIT_LABEL[item.unitType]} at {formatCents(item.unitPriceCents, quote.currency)}
                      </p>
                    )}
                  </div>
                  <span className="tabular shrink-0 text-[1.0625rem]">{formatCents(item.lineTotalCents, quote.currency)}</span>
                </li>
              ))}
            </ul>
          </section>
        ))}

        <dl className="print-avoid-break mt-7 space-y-2">
          <Row label="Subtotal" value={formatCents(totals.subtotalCents, quote.currency)} />
          {totals.minimumAdjustmentCents > 0 && (
            <Row label="Minimum job charge" value={formatCents(totals.minimumAdjustmentCents, quote.currency)} />
          )}
          {totals.taxCents > 0 && <Row label="Tax" value={formatCents(totals.taxCents, quote.currency)} />}
          <div className="flex items-baseline justify-between border-t-2 border-ink pt-3">
            <dt className="text-xl font-bold">Total</dt>
            <dd className="sign tabular text-[1.875rem]">{formatCents(totals.totalCents, quote.currency)}</dd>
          </div>
        </dl>

        {quote.notes && (
          <section className="print-avoid-break mt-9">
            <h2 className="text-[1.0625rem] font-bold">Notes</h2>
            <p className="mt-1.5 text-[1.0625rem] whitespace-pre-wrap">{quote.notes}</p>
          </section>
        )}
        {quote.terms && (
          <section className="print-avoid-break mt-9">
            <h2 className="text-[1.0625rem] font-bold">Terms</h2>
            <p className="mt-1.5 text-[0.9375rem] leading-relaxed text-body">{quote.terms}</p>
          </section>
        )}

        <Button variant="secondary" className="no-print mt-10 w-full sm:w-auto" onClick={() => window.print()}>
          Print or save as PDF
        </Button>
      </article>
    </div>
  )
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between text-[1.0625rem]">
      <dt className="text-body">{label}</dt>
      <dd className="tabular">{value}</dd>
    </div>
  )
}
