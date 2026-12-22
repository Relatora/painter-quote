import { useState } from 'react'
import type { PriceBookItem } from '../../shared/types'
import { CATEGORY_LABEL, CATEGORY_ORDER, UNIT_LABEL } from '../../shared/types'
import type { DraftItem } from '../lib/draft'
import { useMoney } from './money'
import { Button, PlusIcon, Sheet } from './ui'

/** The price book, as a list to tap through. It stays open so several can be added. */
export function AddWorkSheet({
  open,
  priceBook,
  items,
  onClose,
  onPick,
  onCustom,
}: {
  open: boolean
  priceBook: PriceBookItem[]
  items: DraftItem[]
  onClose: () => void
  onPick: (entry: PriceBookItem) => void
  onCustom: (name: string) => void
}) {
  const money = useMoney()
  const [search, setSearch] = useState('')
  const wanted = search.trim().toLowerCase()
  const matches = priceBook.filter(
    (p) => !p.archived && `${p.name} ${p.description ?? ''}`.toLowerCase().includes(wanted),
  )

  function close() {
    setSearch('')
    onClose()
  }

  return (
    <Sheet open={open} onClose={close} title="Add work" closeLabel="Done">
      <div className="sticky top-0 z-10 bg-canvas px-5 pb-3">
        <input
          type="search"
          aria-label="Search your price book"
          placeholder="Search, or type your own"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="w-full rounded-[var(--radius-control)] border-2 border-transparent bg-plaster px-4 py-3 text-[1.0625rem] placeholder:text-body focus:border-ink focus:bg-canvas focus:outline-none"
        />
      </div>

      {CATEGORY_ORDER.map((category) => {
        const entries = matches.filter((p) => p.category === category)
        if (entries.length === 0) return null
        return (
          <section key={category} className="mb-5">
            <h3 className="px-5 pb-2 text-[1.1875rem] font-bold">{CATEGORY_LABEL[category]}</h3>
            <ul>
              {entries.map((entry) => {
                const count = items.filter((i) => i.priceBookItemId === entry.id).length
                return (
                  <li key={entry.id} className="border-t border-line">
                    <button
                      type="button"
                      onClick={() => onPick(entry)}
                      className="flex w-full items-center gap-4 px-5 py-3 text-left active:bg-plaster"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block text-[1.0625rem] font-semibold">{entry.name}</span>
                        <span className="tabular block text-[0.9375rem] text-body">
                          {money(entry.unitPriceCents)}
                          {UNIT_LABEL[entry.unitType] && ` / ${UNIT_LABEL[entry.unitType]}`}
                          {count > 0 && (
                            <strong className="ml-2 font-bold text-ink">
                              {count === 1 ? 'On this quote' : `On this quote ${count} times`}
                            </strong>
                          )}
                        </span>
                      </span>
                      <PlusIcon className="h-6 w-6 shrink-0" />
                    </button>
                  </li>
                )
              })}
            </ul>
          </section>
        )
      })}

      {wanted && (
        <div className="px-5 pb-3">
          {matches.length === 0 && <p className="mb-3 text-base">Nothing in your price book matches.</p>}
          <Button
            variant="secondary"
            className="w-full"
            onClick={() => {
              onCustom(search.trim())
              close()
            }}
          >
            Add “{search.trim()}” at one flat price
          </Button>
        </div>
      )}
    </Sheet>
  )
}
