import { createContext, useContext } from 'react'
import { formatCents } from '../../shared/pricing'
import type { Currency } from '../../shared/types'

/** The currency of the quote on screen, which may not be the one in settings. */
export const CurrencyContext = createContext<Currency | null>(null)

export function useCurrency(): Currency {
  const currency = useContext(CurrencyContext)
  // Guessing here would show a price in the wrong currency and look right.
  if (!currency) throw new Error('No CurrencyContext above this component')
  return currency
}

export function useMoney(): (cents: number) => string {
  const currency = useCurrency()
  return (cents) => formatCents(cents, currency)
}
