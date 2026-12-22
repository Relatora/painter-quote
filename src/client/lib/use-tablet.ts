import { useSyncExternalStore } from 'react'

/**
 * Room for two panes: every iPad in either orientation, most Android tablets, and desktops.
 *
 * The height matters as much as the width. A phone on its side is wide enough, but a number
 * pad would not fit, so it keeps the phone layout. Half of a split iPad screen is narrower
 * than this and gets the phone layout too. Keep in step with the `tab` variant in index.css.
 */
const QUERY = '(min-width: 44rem) and (min-height: 30rem)'

export function useTablet(): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const media = window.matchMedia(QUERY)
      media.addEventListener('change', onChange)
      return () => media.removeEventListener('change', onChange)
    },
    () => window.matchMedia(QUERY).matches,
  )
}
