import { useState } from 'react'
import type { Quote, QuoteStatus } from '../../shared/types'
import { useMoney } from './money'
import { Button, ButtonLink, CheckIcon, Field, Sheet, ShareIcon, TrashIcon } from './ui'

export function DetailsSheet({
  open,
  quote,
  onClose,
  onPatch,
}: {
  open: boolean
  quote: Quote
  onClose: () => void
  onPatch: (patch: Partial<Quote>) => void
}) {
  return (
    <Sheet open={open} onClose={onClose} title="Customer" closeLabel="Done">
      <div className="space-y-4 px-5 pb-4">
        <Field
          label="Name"
          autoComplete="off"
          value={quote.customerName ?? ''}
          onChange={(v) => onPatch({ customerName: v })}
        />
        <Field
          label="Job address"
          autoComplete="off"
          value={quote.jobAddress ?? ''}
          onChange={(v) => onPatch({ jobAddress: v })}
          placeholder="Street, city"
        />
        <Field
          label="Mobile"
          type="tel"
          inputMode="tel"
          autoComplete="off"
          value={quote.customerPhone ?? ''}
          onChange={(v) => onPatch({ customerPhone: v })}
          hint="Lets you text the quote in one tap. It isn't shown on the quote."
        />
        <Field
          label="Note on the quote"
          multiline
          value={quote.notes ?? ''}
          onChange={(v) => onPatch({ notes: v })}
          placeholder="We can start the week of the 12th."
          hint="Your customer sees this under the total."
        />
      </div>
    </Sheet>
  )
}

/**
 * The last step. Every way out marks the quote as sent, because a painter chasing a job a
 * week later needs to know which ones went out.
 */
export function SendSheet({
  open,
  quote,
  totalCents,
  saveFailed,
  onRetrySave,
  onClose,
  onSent,
}: {
  open: boolean
  quote: Quote
  totalCents: number
  saveFailed: boolean
  onRetrySave: () => void
  onClose: () => void
  onSent: (message: string) => void
}) {
  const money = useMoney()
  const [copyFailed, setCopyFailed] = useState(false)
  const url = `${window.location.origin}/q/${quote.publicToken}`
  const firstName = quote.customerName?.trim().split(/\s+/)[0]
  const phone = quote.customerPhone?.replace(/[^\d+]/g, '')
  const greeting = `${firstName ? `Hi ${firstName}, here` : 'Here'} is your painting quote: ${url}`
  const canShare = typeof navigator.share === 'function'

  async function share() {
    try {
      await navigator.share({ title: quote.title, text: `Your quote for ${quote.title}`, url })
      onSent('Quote sent')
    } catch {
      /* The painter closed the share sheet. Not an error, and not sent. */
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(url)
      onSent('Link copied')
    } catch {
      setCopyFailed(true)
    }
  }

  return (
    <Sheet open={open} onClose={onClose} title={firstName ? `Send to ${firstName}` : 'Send this quote'}>
      <div className="px-5 pb-2">
        <p className="text-base text-body">{quote.title}</p>
        <p className="sign tabular mt-1 text-[2.75rem]">{money(totalCents)}</p>

        {saveFailed ? (
          <div className="mt-5">
            <p className="mb-3 text-base font-medium">
              Your latest changes have not been saved, so the customer would see old numbers.
            </p>
            <Button size="lg" className="w-full" onClick={onRetrySave}>
              Save and continue
            </Button>
          </div>
        ) : (
          <div className="mt-5 space-y-2.5">
            {phone && (
              <ButtonLink
                variant="primary"
                size="lg"
                className="w-full"
                href={`sms:${phone}?&body=${encodeURIComponent(greeting)}`}
                onClick={() => onSent('Marked as sent')}
              >
                Text {firstName ?? 'the customer'}
              </ButtonLink>
            )}
            {canShare && (
              <Button variant={phone ? 'secondary' : 'primary'} size="lg" className="w-full" onClick={share}>
                <ShareIcon className="h-5 w-5" />
                Share the link
              </Button>
            )}
            <Button variant={phone || canShare ? 'secondary' : 'primary'} size="lg" className="w-full" onClick={copy}>
              Copy the link
            </Button>
            {copyFailed && (
              <div role="alert">
                <p className="mb-1.5 text-base font-medium">Copying is blocked here. Select the link instead:</p>
                <input
                  readOnly
                  aria-label="Quote link"
                  value={url}
                  onFocus={(e) => e.currentTarget.select()}
                  className="w-full rounded-[4px] bg-plaster px-3 py-3 text-base"
                />
              </div>
            )}
            <a
              href={`/q/${quote.publicToken}`}
              target="_blank"
              rel="noreferrer"
              className="flex min-h-12 items-center justify-center text-base font-semibold underline underline-offset-4"
            >
              See what they’ll see
            </a>
          </div>
        )}
      </div>
    </Sheet>
  )
}

const STATUSES: Array<{ value: QuoteStatus; label: string }> = [
  { value: 'draft', label: 'Not sent yet' },
  { value: 'sent', label: 'Sent, waiting to hear' },
  { value: 'accepted', label: 'They said yes' },
  { value: 'declined', label: 'They said no' },
]

export function ManageSheet({
  open,
  quote,
  onClose,
  onStatus,
  onDelete,
}: {
  open: boolean
  quote: Quote
  onClose: () => void
  onStatus: (status: QuoteStatus) => void
  onDelete: () => void
}) {
  const [confirming, setConfirming] = useState(false)

  function close() {
    setConfirming(false)
    onClose()
  }

  return (
    <Sheet open={open} onClose={close} title={`Quote ${quote.quoteNumber}`}>
      <div role="radiogroup" aria-label="Where this quote stands">
        {STATUSES.map(({ value, label }) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={quote.status === value}
            onClick={() => onStatus(value)}
            className="flex min-h-15 w-full items-center justify-between border-t border-line px-5 text-left text-[1.0625rem] font-semibold active:bg-plaster"
          >
            {label}
            {quote.status === value && <CheckIcon className="h-6 w-6" />}
          </button>
        ))}
      </div>
      <div className="border-t border-line px-5 pt-5 pb-2">
        {confirming ? (
          <>
            <p className="mb-3 text-base font-medium">
              Delete this quote and its photos? Any link you sent stops working. This can’t be undone.
            </p>
            <div className="grid grid-cols-2 gap-2.5">
              <Button variant="secondary" onClick={() => setConfirming(false)}>
                Keep it
              </Button>
              <Button variant="danger" onClick={onDelete}>
                Delete quote
              </Button>
            </div>
          </>
        ) : (
          <Button variant="danger" className="w-full" onClick={() => setConfirming(true)}>
            <TrashIcon className="h-5 w-5" />
            Delete quote
          </Button>
        )}
      </div>
    </Sheet>
  )
}
