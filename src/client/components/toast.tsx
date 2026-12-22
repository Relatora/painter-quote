import { useEffect, useSyncExternalStore } from 'react'

interface Toast {
  id: number
  message: string
  action?: { label: string; run: () => void }
}

let current: Toast | null = null
let nextId = 1
const listeners = new Set<() => void>()

function set(next: Toast | null) {
  current = next
  for (const listener of listeners) listener()
}

/** Shows one short confirmation. A newer one replaces it: these are never a queue to read. */
export function toast(message: string, action?: Toast['action']) {
  set({ id: nextId++, message, action })
}

export const dismissToast = () => set(null)

export function ToastHost() {
  const shown = useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => current,
  )

  useEffect(() => {
    if (!shown) return
    // Longer when there is something to undo, since that asks for a decision.
    const timer = window.setTimeout(() => set(null), shown.action ? 7000 : 3000)
    return () => window.clearTimeout(timer)
  }, [shown])

  return (
    <div
      role="status"
      className="no-print pointer-events-none fixed inset-x-0 top-0 z-50 flex justify-center px-3 pt-[max(0.75rem,env(safe-area-inset-top))]"
    >
      {shown && (
        <div
          key={shown.id}
          className="pointer-events-auto flex min-h-13 max-w-md items-center gap-2 rounded-[var(--radius-control)] bg-ink pr-2 pl-4 text-base font-medium text-canvas"
        >
          <span className="py-3 pr-2">{shown.message}</span>
          {shown.action && (
            <button
              type="button"
              className="min-h-11 rounded-[4px] bg-canvas px-4 font-bold text-ink focus-visible:outline-canvas"
              onClick={() => {
                shown.action?.run()
                set(null)
              }}
            >
              {shown.action.label}
            </button>
          )}
        </div>
      )}
    </div>
  )
}
