import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import type { Contractor, Currency, QuoteStatus, QuoteSummary } from '../../shared/types'
import { formatCentsBeside, formatSum } from '../../shared/pricing'
import { api, ApiError, photoUrl } from '../lib/api'
import { Tape } from '../components/tape'
import {
  Button,
  CameraIcon,
  ErrorNote,
  IconLink,
  LoadingBlock,
  PlusIcon,
  SettingsIcon,
} from '../components/ui'

/** In the order a painter needs them: what to finish, what to chase, what is won. */
const GROUPS: Array<{ status: QuoteStatus; label: string }> = [
  { status: 'draft', label: 'To finish and send' },
  { status: 'sent', label: 'Waiting to hear' },
  { status: 'accepted', label: 'They said yes' },
  { status: 'declined', label: 'They said no' },
]

export default function QuoteList() {
  const navigate = useNavigate()
  const [quotes, setQuotes] = useState<QuoteSummary[] | null>(null)
  const [contractor, setContractor] = useState<Contractor | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)

  const load = useCallback(async () => {
    setError(null)
    try {
      const [q, c] = await Promise.all([api.listQuotes(), api.getContractor()])
      setQuotes(q)
      setContractor(c)
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Your quotes could not be loaded.')
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  async function newQuote() {
    setCreating(true)
    setError(null)
    try {
      const quote = await api.createQuote('New job')
      navigate(`/quote/${quote.id}`)
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not start a quote.')
      setCreating(false)
    }
  }

  const own = contractor?.currency ?? 'USD'

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="pt-safe">
        <div className="mx-auto flex w-full max-w-6xl items-start justify-between gap-3 pt-3 pr-1.5 pb-5 pl-5 tab:items-center tab:px-8 tab:pt-7 tab:pb-8">
          <h1 className="sign min-w-0 pt-2 text-[2rem] break-words tab:pt-0 tab:text-[2.75rem]">
            {contractor?.companyName ?? 'Quotes'}
          </h1>
          <div className="flex shrink-0 items-center gap-2">
            {/* On a tablet the bottom edge is a long way from the thumbs. */}
            {quotes !== null && (
              <div className="hidden tab:block">
                <Button size="lg" onClick={() => void newQuote()} busy={creating}>
                  {!creating && <PlusIcon className="h-6 w-6" />}
                  New quote
                </Button>
              </div>
            )}
            <IconLink to="/settings" label="Settings">
              <SettingsIcon className="h-7 w-7" />
            </IconLink>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 pb-8 tab:px-3">
        {error && <ErrorNote message={error} onRetry={quotes ? undefined : () => void load()} />}
        {quotes === null && !error && <LoadingBlock label="Loading your quotes" />}

        {quotes?.length === 0 && (
          <div className="px-5 pt-6">
            <h2 className="sign text-[1.5625rem]">Quote your first job</h2>
            <p className="mt-2 max-w-md text-[1.0625rem] text-body">
              Photograph the rooms, pick the work, set your prices. Common painting work is
              already in your price book.
            </p>
          </div>
        )}

        {GROUPS.map(({ status, label }) => {
          const group = quotes?.filter((q) => q.status === status) ?? []
          if (group.length === 0) return null
          return (
            <section key={status} className="mb-8 tab:mb-12">
              <h2 className="flex items-baseline justify-between gap-4 px-5 pb-2 text-[1.1875rem] font-bold tab:pb-3 tab:text-[1.375rem]">
                {label}
                <span className="tabular text-right">{formatSum(group, own)}</span>
              </h2>
              <ul className="tab:grid tab:gap-x-5 tab:gap-y-8 tab:px-5 tab:max-lg:grid-cols-2 lg:grid-cols-3">
                {group.map((quote) => (
                  <QuoteRow key={quote.id} quote={quote} own={own} />
                ))}
              </ul>
            </section>
          )
        })}
      </main>

      {quotes !== null && (
        <footer className="sticky bottom-0 z-10 border-t-2 border-ink bg-canvas tab:hidden">
          <div className="pb-safe px-5 pt-4">
            <Button size="lg" className="w-full" onClick={() => void newQuote()} busy={creating}>
              {!creating && <PlusIcon className="h-6 w-6" />}
              New quote
            </Button>
          </div>
        </footer>
      )}
    </div>
  )
}

/**
 * A row on a phone, where the list has to be quick to scan. On a tablet, a photo of the job
 * with its price stuck to it: the picture is what a painter remembers a job by.
 */
function QuoteRow({ quote, own }: { quote: QuoteSummary; own: Currency }) {
  const unfinished = quote.status !== 'declined' && quote.unfinishedCount > 0
  const amount = quote.itemCount === 0 ? 'No work yet' : formatCentsBeside(quote.totalCents, quote.currency, own)

  return (
    <li className="border-t border-line tab:border-0">
      <Link
        to={`/quote/${quote.id}`}
        className="relative flex items-center gap-4 px-5 py-3 active:bg-plaster tab:block tab:p-0 tab:active:bg-transparent"
      >
        {quote.coverPhotoId ? (
          <img
            src={photoUrl(quote.coverPhotoId)}
            alt=""
            loading="lazy"
            className="h-18 w-18 shrink-0 rounded-[4px] bg-plaster object-cover tab:aspect-[8/5] tab:h-auto tab:w-full"
          />
        ) : (
          <span className="flex h-18 w-18 shrink-0 items-center justify-center rounded-[4px] bg-plaster text-mute tab:aspect-[8/5] tab:h-auto tab:w-full">
            <CameraIcon className="h-7 w-7 tab:h-11 tab:w-11" />
          </span>
        )}
        <span className="min-w-0 flex-1 tab:mt-3 tab:block">
          <span className="line-clamp-2 text-[1.0625rem] leading-snug font-semibold">{quote.title}</span>
          <span className="mt-0.5 block truncate text-[0.9375rem] text-body">
            {quote.customerName || quote.jobAddress || quote.quoteNumber}
          </span>
          {unfinished && (
            <span className="mt-0.5 block text-[0.9375rem] font-semibold">
              {quote.unfinishedCount} {quote.unfinishedCount === 1 ? 'line' : 'lines'} to finish
            </span>
          )}
        </span>
        <span
          className={`tabular relative -mr-2.5 flex min-h-10 shrink-0 items-center px-2.5 tab:absolute tab:top-3 tab:right-3 tab:mr-0 tab:min-h-12 tab:bg-canvas tab:px-3.5 ${
            quote.itemCount === 0 ? 'text-[0.9375rem] text-body' : 'text-[1.1875rem] font-bold tab:text-[1.375rem]'
          }`}
        >
          {amount}
          <Tape on={unfinished}>
            <span className="px-2.5 tab:px-3.5">{amount}</span>
          </Tape>
        </span>
      </Link>
    </li>
  )
}
