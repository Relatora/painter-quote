import { describe, expect, it } from 'vitest'
import { autoFillQuantity, isUnfinished, lineIssues, quantityFromRooms, startingQuantity } from './lines'
import type { QuoteRoom } from './types'

const room = (coats: number): QuoteRoom => ({
  id: 'r',
  quoteId: 'q',
  name: 'Bathroom',
  wallSqft: 190,
  ceilingSqft: 40,
  trimLinft: 26,
  coats,
  sortOrder: 0,
  createdAt: '',
})

describe('lineIssues', () => {
  it('flags a missing quantity and an unconfirmed price separately', () => {
    expect(lineIssues({ quantity: 0, isPriceUnconfirmed: false })).toEqual({ quantity: true, price: false })
    expect(lineIssues({ quantity: 3, isPriceUnconfirmed: true })).toEqual({ quantity: false, price: true })
  })

  it('treats a NaN quantity as missing', () => {
    expect(isUnfinished({ quantity: Number.NaN, isPriceUnconfirmed: false })).toBe(true)
  })

  it('passes a line with a quantity and a confirmed price', () => {
    expect(isUnfinished({ quantity: 0.5, isPriceUnconfirmed: false })).toBe(false)
  })
})

describe('startingQuantity', () => {
  it('never guesses an area or a length', () => {
    expect(startingQuantity('sqft')).toBe(0)
    expect(startingQuantity('linft')).toBe(0)
  })

  it('starts counts, hours and fees at one', () => {
    for (const unit of ['unit', 'hour', 'gallon', 'flat'] as const) expect(startingQuantity(unit)).toBe(1)
  })
})

describe('quantityFromRooms', () => {
  it('multiplies painted area by coats, but never a length of trim', () => {
    expect(quantityFromRooms({ surface: 'wall', unitType: 'sqft', category: 'labor' }, [room(2)])).toBe(380)
    expect(quantityFromRooms({ surface: 'trim', unitType: 'linft', category: 'labor' }, [room(2)])).toBe(26)
  })

  it('charges prep for the real area, however many coats follow', () => {
    const ceilingPrep = { surface: 'ceiling', unitType: 'sqft', category: 'prep' } as const
    expect(quantityFromRooms(ceilingPrep, [room(1)])).toBe(40)
    expect(quantityFromRooms(ceilingPrep, [room(3)])).toBe(40)
  })

  it('derives whole gallons from the coated area', () => {
    expect(quantityFromRooms({ surface: null, unitType: 'gallon', category: 'material' }, [room(2)])).toBe(2)
  })

  it('says nothing about counted work, unknown items or a quote with no rooms', () => {
    expect(quantityFromRooms({ surface: null, unitType: 'unit', category: 'labor' }, [room(2)])).toBeNull()
    expect(quantityFromRooms(undefined, [room(2)])).toBeNull()
    expect(quantityFromRooms({ surface: 'wall', unitType: 'sqft', category: 'labor' }, [])).toBeNull()
  })
})

describe('autoFillQuantity', () => {
  it('fills painted surfaces', () => {
    expect(autoFillQuantity({ surface: 'wall', unitType: 'sqft', category: 'labor' }, [room(2)])).toBe(380)
  })

  it('leaves prep to the painter, even where the room could suggest a figure', () => {
    const priming = { surface: 'wall', unitType: 'sqft', category: 'prep' } as const
    expect(autoFillQuantity(priming, [room(2)])).toBeNull()
    expect(quantityFromRooms(priming, [room(2)])).toBe(190)
  })

  it('has nothing to say about an item that is no longer in the price book', () => {
    expect(autoFillQuantity(undefined, [room(2)])).toBeNull()
  })
})
