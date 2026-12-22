import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SaveQueue, savesSettled, type SaveState } from './save-queue'

type Doc = { title: string; customer: string }

beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())

describe('SaveQueue', () => {
  it('sends both fields when two are edited before the delay passes', async () => {
    const save = vi.fn(async () => undefined)
    const q = new SaveQueue<Doc>({ save })
    q.queue({ title: 'Hall' })
    q.queue({ customer: 'Ana' })
    await vi.runAllTimersAsync()
    expect(save).toHaveBeenCalledExactlyOnceWith({ title: 'Hall', customer: 'Ana' })
  })

  it('saves at once on flush, without a second save from the timer', async () => {
    const save = vi.fn(async () => undefined)
    const q = new SaveQueue<Doc>({ save })
    q.queue({ title: 'Hall' })
    expect(await q.flush()).toBe(true)
    await vi.runAllTimersAsync()
    expect(save).toHaveBeenCalledTimes(1)
  })

  it('keeps a failed edit and lets newer edits win on retry', async () => {
    const states: SaveState[] = []
    const save = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(undefined)
    const q = new SaveQueue<Doc>({ save, onState: (s) => states.push(s) })
    q.queue({ title: 'Old', customer: 'Ana' })
    expect(await q.flush()).toBe(false)
    q.queue({ title: 'New' })
    expect(await q.flush()).toBe(true)
    expect(save).toHaveBeenLastCalledWith({ title: 'New', customer: 'Ana' })
    expect(states).toContain('error')
    expect(states.at(-1)).toBe('saved')
  })

  it('never runs two saves at once, and flush waits for both', async () => {
    let release = () => {}
    const save = vi
      .fn()
      .mockImplementationOnce(() => new Promise<void>((r) => (release = r)))
      .mockResolvedValue(undefined)
    const q = new SaveQueue<Doc>({ save })
    q.queue({ title: 'One' })
    const first = q.flush()
    q.queue({ title: 'Two' })
    const second = q.flush()
    expect(save).toHaveBeenCalledTimes(1)
    release()
    expect(await first).toBe(true)
    expect(await second).toBe(true)
    expect(save).toHaveBeenLastCalledWith({ title: 'Two' })
  })

  it('lets a reader wait until the last save has landed', async () => {
    let release = () => {}
    const q = new SaveQueue<Doc>({ save: () => new Promise<void>((r) => (release = r)) })
    q.queue({ title: 'Hall' })
    void q.flush()
    let settled = false
    const waiting = savesSettled().then(() => (settled = true))
    await Promise.resolve()
    expect(settled).toBe(false)
    release()
    await waiting
    expect(settled).toBe(true)
  })

  it('saves nothing after discard', async () => {
    const save = vi.fn(async () => undefined)
    const q = new SaveQueue<Doc>({ save })
    q.queue({ title: 'Hall' })
    q.discard()
    await vi.runAllTimersAsync()
    expect(save).not.toHaveBeenCalled()
  })
})
