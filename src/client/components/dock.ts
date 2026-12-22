import { createContext } from 'react'

/**
 * Where sheets open when there is room for two panes.
 *
 * A phone has to cover the quote to show a sheet. A tablet does not, so a screen can offer
 * an element here and every Sheet inside it opens there, beside the work, instead of over
 * it. Null means there is no such place and sheets are modal.
 */
export const DockContext = createContext<HTMLElement | null>(null)
