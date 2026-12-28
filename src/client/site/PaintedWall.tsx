import { useEffect, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react'
import { Tape, prefersReducedMotion } from '../components/tape'
import { PAINTS, Wall } from './paint'

/** On a phone the last word takes its own line, so the lettering can be as big as the wall. */
const LINES = [['Get paid'], ['for the', 'prep']]
const LETTERS = LINES.flat().join('').replaceAll(' ', '').length

/** taped: blue letters on a bare wall. painting: the roller is over them. bare: tape is off. */
type Stage = 'taped' | 'painting' | 'peeling' | 'bare'

const READ_MS = 650 // long enough to read the headline in tape before it is painted over
const PEEL_STAGGER_MS = 42
const PEEL_MS = 720

/**
 * The headline, done the way a painter would do it: masked in tape, rolled over, peeled.
 * The crisp edge at the end is the argument for the sentence. That's what prep buys.
 *
 * The tape letters sit under the paint and the bare letters over it, in two copies of the
 * same heading laid out identically. Only one is read out.
 */
export function PaintedWall({
  paint,
  onPaint,
  children,
}: {
  paint: string
  onPaint: (color: string) => void
  /** What stands under the wall: the pitch and the way in. */
  children: ReactNode
}) {
  const still = prefersReducedMotion()
  const [stage, setStage] = useState<Stage>(still ? 'bare' : 'taped')
  const [holding, setHolding] = useState(false)
  const section = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const roller = useRef<HTMLDivElement>(null)
  const letters = useRef<HTMLHeadingElement>(null)
  const wall = useRef<Wall | null>(null)
  const job = useRef(0)
  const wet = useRef(paint)
  const last = useRef<{ x: number; y: number } | null>(null)

  function place(x: number, y: number, tilt = 0) {
    if (!roller.current || !wall.current) return
    roller.current.style.transform = `translate(${x - wall.current.rollerWidth / 2}px, ${y - 30}px) rotate(${tilt}deg)`
  }

  /** Up and down across the wall, left to right. Resolves false if another job took over. */
  function rollOut(color: string, ms: number): Promise<boolean> {
    const id = ++job.current
    const on = wall.current
    if (!on) return Promise.resolve(false)
    wet.current = color
    roller.current?.style.setProperty('--wet', color)
    const step = on.rollerWidth * 0.86
    const passes = Math.ceil(on.width / step)
    const reach = on.height + 80
    return new Promise((resolve) => {
      setHolding(true)
      let start: number | null = null
      let drawn = 0
      const frame = (now: number) => {
        if (id !== job.current) return resolve(false)
        start ??= now
        const t = Math.min(1, (now - start) / ms)
        // Quick to start and unhurried at the end, as if there were a person holding it.
        const at = passes * (t * (1.5 - 0.5 * t))
        while (drawn < at) {
          const pass = Math.floor(drawn)
          const next = Math.min(at, pass + 1)
          const down = pass % 2 === 0
          const y = (part: number) => (down ? part : 1 - part) * reach - 40
          const x = pass * step + step / 2
          on.roll(x, y(drawn - pass), y(next - pass), color)
          place(x, y(next - pass), down ? 1.5 : -1.5)
          drawn = next === drawn ? pass + 1 : next
        }
        const edge = (Math.floor(at) + 0.6) * step
        letters.current?.querySelectorAll<HTMLElement>('.glyph').forEach((el) => {
          if (el.dataset.x && Number(el.dataset.x) < edge) el.dataset.covered = ''
        })
        if (t < 1) return requestAnimationFrame(frame)
        setHolding(false)
        resolve(true)
      }
      requestAnimationFrame(frame)
    })
  }

  useEffect(() => {
    // Held here because the refs empty before the effect ends when the page is left.
    const box = section.current!
    const surface = canvas.current!
    const tool = roller.current!
    let timers: number[] = []
    let cancelled = false
    const measure = () => {
      wall.current = new Wall(surface, box.clientWidth, box.clientHeight)
      tool.style.width = `${wall.current.rollerWidth}px`
    }
    measure()

    if (still) wall.current!.fill(wet.current)
    else
      void document.fonts.load('800 80px Archivo').catch(() => undefined).then(() => {
        if (cancelled) return
        const origin = box.getBoundingClientRect().left
        letters.current!.querySelectorAll<HTMLElement>('.glyph').forEach((el) => {
          const at = el.getBoundingClientRect()
          el.dataset.x = String(at.left + at.width / 2 - origin)
        })
        const wait = (ms: number, then: () => void) => timers.push(window.setTimeout(then, ms))
        wait(READ_MS, () => {
          setStage('painting')
          void rollOut(wet.current, 2100).then((finished) => {
            if (cancelled) return
            // Interrupted by a visitor painting for themselves: finish the wall for them.
            if (!finished) wall.current?.fill(wet.current)
            wait(260, () => setStage('peeling'))
            wait(260 + LETTERS * PEEL_STAGGER_MS + PEEL_MS, () => setStage('bare'))
          })
        })
      })

    // Turning a phone or dragging a window edge starts from a dry wall, so paint it at once.
    let size = `${box.clientWidth}x${box.clientHeight}`
    const watch = new ResizeObserver(() => {
      const now = `${box.clientWidth}x${box.clientHeight}`
      // Hidden rather than resized: React does this while the next screen loads.
      if (now === size || !box.clientWidth) return
      size = now
      job.current++
      measure()
      wall.current!.fill(wet.current)
      setHolding(false)
      setStage('bare')
    })
    watch.observe(box)
    return () => {
      cancelled = true
      job.current++
      watch.disconnect()
      timers.forEach(clearTimeout)
      timers = []
    }
    // Runs once: later colours are painted by choose().
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function choose(color: string) {
    onPaint(color)
    if (still) {
      wet.current = color
      wall.current?.fill(color)
      return
    }
    setStage('bare')
    void rollOut(color, 1500)
  }

  // A mouse can paint. A finger can't, because on a phone that gesture is how you scroll.
  function drag(e: PointerEvent<HTMLDivElement>) {
    if (e.pointerType !== 'mouse' || !last.current || !wall.current) return
    const box = section.current!.getBoundingClientRect()
    const to = { x: e.clientX - box.left, y: e.clientY - box.top }
    const from = last.current
    const steps = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / 14))
    for (let i = 1; i <= steps; i++) {
      const x = from.x + ((to.x - from.x) * i) / steps
      const y = from.y + ((to.y - from.y) * i) / steps
      wall.current.roll(x, y - 26, y + 26, wet.current)
    }
    place(to.x, to.y, Math.max(-14, Math.min(14, (to.x - from.x) * 0.7)))
    last.current = to
  }

  let index = 0
  return (
    <>
      <div
        ref={section}
        className="wall"
        data-stage={stage}
        style={{ '--wet': paint } as CSSProperties}
        onPointerDown={(e) => {
          if (e.pointerType !== 'mouse' || stage !== 'bare') return
          job.current++
          const next = PAINTS[(PAINTS.findIndex((p) => p.color === wet.current) + 1) % PAINTS.length].color
          wet.current = next
          roller.current?.style.setProperty('--wet', next)
          onPaint(next)
          const box = section.current!.getBoundingClientRect()
          last.current = { x: e.clientX - box.left, y: e.clientY - box.top }
          e.currentTarget.setPointerCapture(e.pointerId)
          setHolding(true)
          drag(e)
        }}
        onPointerMove={drag}
        onPointerUp={() => {
          if (!last.current) return
          last.current = null
          setHolding(false)
        }}
        onPointerCancel={() => {
          last.current = null
          setHolding(false)
        }}
      >
        <div className="wall-type" aria-hidden="true">
          <p className="wall-letters wall-taped">
            {LINES.map((line) => (
              <span key={line[0]} className="block">
                {line.map((part, i) => (
                  <span key={part} className="wall-part">
                    {i > 0 && ' '}
                    {part}
                  </span>
                ))}
              </span>
            ))}
          </p>
        </div>
        <canvas ref={canvas} className="absolute inset-0 h-full w-full" aria-hidden="true" />
        <div className="wall-type">
          <h1 ref={letters} className="wall-letters" aria-label={LINES.flat().join(' ')}>
            {LINES.map((line) => (
              <span key={line[0]} className="block" aria-hidden="true">
                {line.map((part, n) => (
                  <span key={part} className="wall-part">
                    {n > 0 && ' '}
                    {[...part].map((letter, i) =>
                      letter === ' ' ? (
                        ' '
                      ) : (
                        <span key={i} className="glyph" style={{ '--i': index++ } as CSSProperties}>
                          <span className="glyph-bare">{letter}</span>
                          <span className="glyph-lift">
                            <span className="glyph-front">{letter}</span>
                            <span className="glyph-back">{letter}</span>
                          </span>
                        </span>
                      ),
                    )}
                  </span>
                ))}
              </span>
            ))}
          </h1>
        </div>
        <div ref={roller} className="roller-tool" data-holding={holding || undefined} aria-hidden="true">
          <svg viewBox="0 0 230 330" className="block w-full overflow-visible">
            <path d="M214 30h11v66l-110 34v44" fill="none" stroke="#8d9391" strokeWidth="7" strokeLinejoin="round" />
            <path d="M101 172h28l5 142q-19 14-38 0z" fill="#191c1b" />
            <path d="M103 186h24M102 200h26" stroke="#4d5452" strokeWidth="3" />
          </svg>
          <span className="roller-sleeve" />
        </div>
        {/* The masking line along the trim. It comes off last, as it does on a job. */}
        <div className="absolute inset-x-0 -bottom-3 z-20 h-6">
          <Tape on={stage !== 'bare'} durationMs={900} />
        </div>
      </div>

      <div className="mx-auto grid w-full max-w-[96rem] items-end gap-x-12 gap-y-7 px-5 pt-9 pb-16 sm:px-8 lg:grid-cols-[1fr_auto] lg:pb-20">
        {children}
        <fieldset className="min-w-0">
          <legend className="mb-2 text-[0.9375rem]">Pick a colour for the wall</legend>
          <div className="flex gap-2">
            {PAINTS.map(({ name, color }) => (
              <button
                key={name}
                type="button"
                aria-pressed={paint === color}
                onClick={() => choose(color)}
                className={`min-w-0 flex-1 border-2 bg-canvas pb-2 text-left text-[0.8125rem] font-semibold sm:w-24 sm:flex-none ${paint === color ? 'border-ink' : 'border-line'}`}
              >
                <span className="mb-1.5 block h-14" style={{ background: color }} />
                <span className="px-2">{name}</span>
              </button>
            ))}
          </div>
        </fieldset>
      </div>
    </>
  )
}
