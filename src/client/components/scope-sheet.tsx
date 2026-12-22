import { useState } from 'react'
import type { PriceBookItem, ScopeAnalysis, ScopeItem } from '../../shared/types'
import { UNIT_LABEL } from '../../shared/types'
import { entryToAdd, type DraftItem } from '../lib/draft'
import { useMoney } from './money'
import { Button, CheckIcon, Sheet } from './ui'

/** What the AI found, prep first: that is the work painters forget to charge for. */
export function ScopeSheet({
  analysis,
  open,
  priceBook,
  items,
  onClose,
  onAccept,
}: {
  analysis: ScopeAnalysis | null
  open: boolean
  priceBook: PriceBookItem[]
  items: DraftItem[]
  onClose: () => void
  onAccept: (accepted: ScopeItem[]) => void
}) {
  const money = useMoney()
  // Only high confidence starts selected. Anything the model is unsure about must be a
  // deliberate tap, so nothing uncertain reaches a customer's quote by default.
  const [selected, setSelected] = useState<Set<ScopeItem>>(new Set())
  const [seen, setSeen] = useState<ScopeAnalysis | null>(null)
  if (analysis && analysis !== seen) {
    setSeen(analysis)
    setSelected(
      new Set([...analysis.conditions, ...analysis.surfaces].filter((i) => i.confidence === 'high')),
    )
  }

  const toggle = (item: ScopeItem) =>
    setSelected((current) => {
      const next = new Set(current)
      if (!next.delete(item)) next.add(item)
      return next
    })

  const found = analysis ? [...analysis.conditions, ...analysis.surfaces] : []
  // Two findings can point at the same price book item, and only the first becomes a line.
  const usable = found.filter((item) => selected.has(item) && entryToAdd(item, priceBook, items))
  const nothingNew = found.length > 0 && found.every((item) => !entryToAdd(item, priceBook, items))
  const lineCount = new Set(usable.map((item) => item.priceBookName)).size

  const row = (item: ScopeItem, i: number) => {
    const entry = entryToAdd(item, priceBook, items)
    const inBook = priceBook.find((p) => p.name === item.priceBookName)
    const checked = selected.has(item) && entry !== null
    return (
      <li key={i} className="border-t border-line">
        <button
          type="button"
          role="checkbox"
          aria-checked={checked}
          disabled={!entry}
          onClick={() => toggle(item)}
          className="flex w-full items-start gap-4 px-5 py-4 text-left enabled:active:bg-plaster"
        >
          <span
            aria-hidden="true"
            className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-[4px] border-[2.5px] ${
              checked ? 'border-ink bg-ink text-canvas' : entry ? 'border-ink' : 'border-line'
            }`}
          >
            {checked && <CheckIcon className="h-5 w-5" />}
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex items-baseline justify-between gap-3">
              <span className="text-[1.0625rem] font-semibold">{item.label}</span>
              {entry && (
                <span className="tabular shrink-0 text-[0.9375rem]">
                  {money(entry.unitPriceCents)}
                  {UNIT_LABEL[entry.unitType] && ` / ${UNIT_LABEL[entry.unitType]}`}
                </span>
              )}
            </span>
            <span className="mt-1 block text-[0.9375rem] text-body">{item.reason}</span>
            {!entry ? (
              <span className="mt-1 block text-[0.9375rem] font-semibold">
                {inBook ? 'Already on this quote' : 'Not in your price book. Add it by hand.'}
              </span>
            ) : (
              item.confidence !== 'high' && (
                <span className="mt-1 block text-[0.9375rem] font-semibold">Not certain. Check before adding.</span>
              )
            )}
          </span>
        </button>
      </li>
    )
  }

  return (
    <Sheet
      open={open && analysis !== null}
      onClose={onClose}
      title="What we found"
      footer={
        found.length > 0 && (
          <>
            <Button
              size="lg"
              className="w-full"
              onClick={nothingNew ? onClose : () => onAccept(usable)}
              disabled={lineCount === 0 && !nothingNew}
            >
              {nothingNew ? 'Nothing new to add. Close' : lineCount === 0 ? 'Tick the work to add' : `Add ${lineCount} ${lineCount === 1 ? 'line' : 'lines'}`}
            </Button>
            <p className="mt-2 text-center text-[0.9375rem] text-body">
              You set every quantity and price. Photos are never measured.
            </p>
          </>
        )
      }
    >
      {analysis?.demo && (
        <p className="mx-5 mb-3 rounded-[4px] bg-plaster px-3.5 py-2.5 text-[0.9375rem]">
          Demo mode: this is a sample result, not a reading of your photos.
        </p>
      )}
      {analysis && found.length === 0 && (
        <p className="px-5 pb-4 text-[1.0625rem]">
          Nothing could be made out. Try a closer photo in better light, or add the work by hand.
        </p>
      )}
      {analysis && analysis.conditions.length > 0 && (
        <section>
          <h3 className="px-5 pb-2 text-[1.1875rem] font-bold">Prep to charge for</h3>
          <ul>{analysis.conditions.map(row)}</ul>
        </section>
      )}
      {analysis && analysis.surfaces.length > 0 && (
        <section className="mt-6">
          <h3 className="px-5 pb-2 text-[1.1875rem] font-bold">Surfaces to paint</h3>
          <ul>{analysis.surfaces.map(row)}</ul>
        </section>
      )}
      {analysis && analysis.uncertainties.length > 0 && (
        <section className="mt-6 px-5 pb-4">
          <h3 className="text-[1.1875rem] font-bold">Check on site</h3>
          <ul className="mt-2 space-y-2.5">
            {analysis.uncertainties.map((note) => (
              <li key={note} className="text-base text-body">
                {note}
              </li>
            ))}
          </ul>
        </section>
      )}
    </Sheet>
  )
}
