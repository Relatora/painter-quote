import type { PriceBookItem, QuoteLineItem, ScopeItem } from '../../shared/types'
import { startingQuantity } from '../../shared/lines'

/** A line held in editor state. Saved as a whole list, so `key` never leaves the device. */
export type DraftItem = Omit<QuoteLineItem, 'id' | 'quoteId' | 'sortOrder'> & { key: string }

export const toDraft = (item: QuoteLineItem): DraftItem => ({
  key: item.id,
  priceBookItemId: item.priceBookItemId,
  name: item.name,
  description: item.description,
  category: item.category,
  unitType: item.unitType,
  quantity: item.quantity,
  unitPriceCents: item.unitPriceCents,
  isPriceUnconfirmed: item.isPriceUnconfirmed,
})

export const draftFromBook = (entry: PriceBookItem, description = entry.description): DraftItem => ({
  key: crypto.randomUUID(),
  priceBookItemId: entry.id,
  name: entry.name,
  description,
  category: entry.category,
  unitType: entry.unitType,
  quantity: startingQuantity(entry.unitType),
  unitPriceCents: entry.unitPriceCents,
  // A seeded default is a suggestion, not the painter's price, until confirmed.
  isPriceUnconfirmed: entry.isDefault,
})

/** Work that is not in the price book: one flat price, which the painter still has to set. */
export const draftCustom = (name: string): DraftItem => ({
  key: crypto.randomUUID(),
  priceBookItemId: null,
  name,
  description: null,
  category: 'labor',
  unitType: 'flat',
  quantity: 1,
  unitPriceCents: 0,
  isPriceUnconfirmed: true,
})

/**
 * The price book entry a suggestion would add, or null if it has no match or is already on
 * the quote. Re-running the analysis after adding work is normal, and silently doubling a
 * line would inflate a total without anyone noticing.
 */
export function entryToAdd(
  suggestion: ScopeItem,
  priceBook: PriceBookItem[],
  items: DraftItem[],
): PriceBookItem | null {
  const entry = priceBook.find((p) => p.name === suggestion.priceBookName)
  if (!entry || items.some((item) => item.priceBookItemId === entry.id)) return null
  return entry
}
