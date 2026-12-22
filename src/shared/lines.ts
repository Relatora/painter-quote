import type { PriceBookItem, QuoteLineItem, QuoteRoom, UnitType } from './types'
import { gallonsFor, quantityForSurface, totalsForRooms } from './rooms'
import { COVERAGE_SQFT_PER_GALLON } from './room-presets'

/** What still has to be settled on a line before a customer may see it. */
export interface LineIssues {
  quantity: boolean
  price: boolean
}

type Checkable = Pick<QuoteLineItem, 'quantity' | 'isPriceUnconfirmed'>

/**
 * A quantity of zero means "nobody has entered this yet", never "none": a line the
 * painter does not want is removed, not zeroed.
 */
export function lineIssues(item: Checkable): LineIssues {
  return { quantity: !(item.quantity > 0), price: item.isPriceUnconfirmed }
}

export function isUnfinished(item: Checkable): boolean {
  const issues = lineIssues(item)
  return issues.quantity || issues.price
}

/**
 * The quantity a new line starts with.
 *
 * Counts, hours and flat fees start at one, which is usually right. Areas and lengths
 * start empty: "1 sq ft of walls" is never true, and a plausible-looking 1 is exactly the
 * kind of number that slips through to a customer.
 */
export function startingQuantity(unitType: UnitType): number {
  return unitType === 'sqft' || unitType === 'linft' ? 0 : 1
}

/**
 * What the measured rooms say a line's quantity should be, or null when they say nothing.
 *
 * Painting is priced per coat, so coats multiply its area. Prep is not: a popcorn ceiling is
 * scraped once however many coats follow, and charging it per coat would bill the customer
 * double. Gallons come from the coated area, since coverage is quoted per coat.
 */
export function quantityFromRooms(
  entry: Pick<PriceBookItem, 'surface' | 'unitType' | 'category'> | undefined,
  rooms: QuoteRoom[],
): number | null {
  if (!entry) return null
  const totals = totalsForRooms(
    entry.category === 'prep' ? rooms.map((room) => ({ ...room, coats: 1 })) : rooms,
  )
  const quantity =
    quantityForSurface(entry.surface, totals) ??
    (entry.unitType === 'gallon'
      ? gallonsFor(totals.wallSqft + totals.ceilingSqft, COVERAGE_SQFT_PER_GALLON.interior)
      : null)
  return quantity !== null && quantity > 0 ? quantity : null
}

/**
 * The quantity a room may write onto a line in one sweep, or null to leave the line alone.
 *
 * Only painted surfaces. Prep is as big as the damage, not the room: priming one water stain
 * is not priming every wall, and a figure that size would pass for a real one. Prep lines
 * keep asking "How much?", with the room's figure one tap away for the times it does fit.
 */
export function autoFillQuantity(
  entry: Parameters<typeof quantityFromRooms>[0],
  rooms: QuoteRoom[],
): number | null {
  return entry?.category === 'prep' ? null : quantityFromRooms(entry, rooms)
}
