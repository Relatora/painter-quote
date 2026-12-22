export type Theme = 'light' | 'dark'

/**
 * Light unless the painter chooses dark: the usual place for this app is outdoors, where a
 * dark screen is hard to read. The choice belongs to the device, not the account, because a
 * phone in the sun and a tablet in the evening want different things.
 *
 * index.html applies the saved choice before the first paint. This only reads and changes it.
 */
export const currentTheme = (): Theme =>
  document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'

export function setTheme(theme: Theme) {
  const root = document.documentElement
  if (theme === 'dark') root.dataset.theme = 'dark'
  else delete root.dataset.theme
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', getComputedStyle(root).getPropertyValue('--color-canvas').trim())
  try {
    localStorage.setItem('theme', theme)
  } catch {
    /* Storage is blocked. The choice lasts until the app is closed. */
  }
}
