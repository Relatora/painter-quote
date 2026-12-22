export type SaveState = 'saved' | 'pending' | 'saving' | 'error'

const inFlight = new Set<Promise<boolean>>()

/**
 * Resolves once every save under way has landed or failed. Read after this, not before: going
 * back to the list starts the last save and the list's own request at the same moment, and if
 * the list won, it would show the old name and total.
 */
export const savesSettled = async (): Promise<void> => {
  await Promise.allSettled([...inFlight])
}

/**
 * Trailing autosave that cannot lose an edit.
 *
 * Edits are merged while they wait, so changing two fields in quick succession sends both.
 * A failed save goes back in the queue underneath anything newer, so retrying sends the
 * painter's work rather than reloading over it. Only one save is in flight at a time,
 * which keeps an older list from landing after a newer one.
 */
export class SaveQueue<T extends object> {
  private pending: Partial<T> | null = null
  private running: Promise<boolean> | null = null
  private timer: ReturnType<typeof setTimeout> | undefined
  private closed = false
  private readonly save: (edits: Partial<T>) => Promise<unknown>
  private readonly onState: (state: SaveState, error?: unknown) => void
  private readonly merge: (older: Partial<T>, newer: Partial<T>) => Partial<T>
  private readonly delayMs: number

  constructor(options: {
    save: (edits: Partial<T>) => Promise<unknown>
    onState?: (state: SaveState, error?: unknown) => void
    merge?: (older: Partial<T>, newer: Partial<T>) => Partial<T>
    delayMs?: number
  }) {
    this.save = options.save
    this.onState = options.onState ?? (() => undefined)
    this.merge = options.merge ?? ((older, newer) => ({ ...older, ...newer }))
    this.delayMs = options.delayMs ?? 600
  }

  queue(edits: Partial<T>): void {
    if (this.closed) return
    this.pending = this.pending ? this.merge(this.pending, edits) : edits
    this.onState('pending')
    clearTimeout(this.timer)
    this.timer = setTimeout(() => void this.flush(), this.delayMs)
  }

  /** Saves everything now. Resolves true once nothing is left unsaved. */
  flush(): Promise<boolean> {
    const saving = this.saveAll()
    inFlight.add(saving)
    void saving.finally(() => inFlight.delete(saving))
    return saving
  }

  private async saveAll(): Promise<boolean> {
    clearTimeout(this.timer)
    if (this.running) {
      const ok = await this.running
      return ok && this.pending ? this.saveAll() : ok
    }
    if (!this.pending || this.closed) return true

    const edits = this.pending
    this.pending = null
    this.onState('saving')
    this.running = this.save(edits).then(
      () => {
        this.running = null
        this.onState(this.pending ? 'pending' : 'saved')
        return true
      },
      (error: unknown) => {
        this.running = null
        this.pending = this.pending ? this.merge(edits, this.pending) : edits
        this.onState('error', error)
        return false
      },
    )
    return this.running
  }

  /** Drops unsaved edits. Only for when the thing being edited no longer exists. */
  discard(): void {
    this.closed = true
    this.pending = null
    clearTimeout(this.timer)
  }
}
