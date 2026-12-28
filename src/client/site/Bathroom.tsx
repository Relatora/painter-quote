import { useEffect, useRef, useState } from 'react'
import { prefersReducedMotion } from '../components/tape'
import { FINDINGS, FindingLine, RunningTotal } from './findings'
import { PrepHunt } from './PrepHunt'
import type { Room } from './room'

/** How far through the scroll each piece of tape has come away. */
const FOUND_AT = [0.3, 0.54, 0.77]

function canDraw3d(): boolean {
  if (prefersReducedMotion()) return false
  try {
    const context = document.createElement('canvas').getContext('webgl2')
    context?.getExtension('WEBGL_lose_context')?.loseContext()
    return context !== null
  } catch {
    return false
  }
}

/**
 * The missing prep, found by walking up to it. The page scrolls as it always does; the room
 * stays put while it passes, and how far it has passed decides where the camera stands, how
 * much tape is off and what the quote comes to. Scrolling back undoes all of it.
 */
export function Bathroom({ paint }: { paint: string }) {
  const [drawn, setDrawn] = useState(canDraw3d)
  return drawn ? <Walk paint={paint} onFail={() => setDrawn(false)} /> : <PrepHunt />
}

function Walk({ paint, onFail }: { paint: string; onFail: () => void }) {
  const track = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const color = useRef(paint)
  const redraw = useRef<() => void>(() => {})
  const [found, setFound] = useState(0)

  useEffect(() => {
    color.current = paint
    redraw.current()
  }, [paint])

  useEffect(() => {
    const section = track.current!
    const surface = canvas.current!
    let room: Room | null = null
    let frame = 0
    let gone = false
    let shown = 0
    const lean = { x: 0, y: 0, toX: 0, toY: 0 }

    const progress = () => {
      const box = section.getBoundingClientRect()
      return Math.min(1, Math.max(0, -box.top / (box.height - window.innerHeight)))
    }

    // Draws only while something is still moving, so a resting page costs nothing.
    const tick = () => {
      frame = 0
      const target = progress()
      shown += (target - shown) * 0.14
      if (Math.abs(target - shown) < 0.0004) shown = target
      lean.x += (lean.toX - lean.x) * 0.08
      lean.y += (lean.toY - lean.y) * 0.08
      setFound(FOUND_AT.filter((at) => shown >= at).length)
      if (!room) return
      room.draw(shown, color.current, lean.x, lean.y)
      surface.dataset.ready = ''
      const resting =
        shown === target && Math.abs(lean.toX - lean.x) + Math.abs(lean.toY - lean.y) < 0.002
      if (!resting) ask()
    }
    const ask = () => {
      if (!frame && !gone) frame = requestAnimationFrame(tick)
    }
    redraw.current = ask

    const near = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return
        near.disconnect()
        import('./room')
          .then(({ createRoom }) => {
            if (gone) return
            room = createRoom(surface)
            room.resize(surface.clientWidth, surface.clientHeight)
            shown = progress()
            ask()
          })
          .catch(() => !gone && onFail())
      },
      { rootMargin: '120% 0px' },
    )
    near.observe(section)

    const size = new ResizeObserver(() => {
      // Hidden, not resized: the next screen is loading.
      if (!surface.clientWidth) return
      room?.resize(surface.clientWidth, surface.clientHeight)
      ask()
    })
    size.observe(surface)

    const move = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return
      lean.toX = e.clientX / window.innerWidth - 0.5
      lean.toY = e.clientY / window.innerHeight - 0.5
      ask()
    }
    const lost = (e: Event) => {
      e.preventDefault()
      if (!gone) onFail()
    }
    window.addEventListener('scroll', ask, { passive: true })
    section.addEventListener('pointermove', move)
    surface.addEventListener('webglcontextlost', lost)
    return () => {
      gone = true
      cancelAnimationFrame(frame)
      near.disconnect()
      size.disconnect()
      window.removeEventListener('scroll', ask)
      section.removeEventListener('pointermove', move)
      surface.removeEventListener('webglcontextlost', lost)
      room?.dispose()
    }
    // The room is built once; colour reaches it through the ref.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function walkTo(progress: number) {
    const box = track.current!.getBoundingClientRect()
    window.scrollTo({
      top: window.scrollY + box.top + progress * (box.height - window.innerHeight),
      behavior: 'smooth',
    })
  }

  return (
    <section aria-labelledby="hunt">
      <h2
        id="hunt"
        className="sign mx-auto max-w-[96rem] px-5 pb-8 text-[clamp(2.25rem,6.4vw,6rem)] !leading-none sm:px-8 lg:pb-10"
      >
        What did this quote miss?
      </h2>
      <div ref={track} className="walk">
        <div className="walk-view">
          <div className="relative min-h-0 flex-1 bg-[#dfe2e0]">
            <canvas ref={canvas} className="walk-canvas" aria-hidden="true" />
          </div>
          <div className="mx-auto w-full max-w-[96rem] px-5 pt-3 pb-4 sm:px-8 sm:pt-4 sm:pb-6">
            <ul className="mb-3 grid gap-2 sm:mb-4 sm:grid-cols-3 sm:gap-3">
              {FINDINGS.map((finding, i) => (
                <li key={finding.where}>
                  <FindingLine
                    finding={finding}
                    open={i < found}
                    onPeel={() => walkTo(FOUND_AT[i] + 0.03)}
                    className="h-13 sm:h-17"
                  />
                </li>
              ))}
            </ul>
            <RunningTotal
              found={FINDINGS.map((_, i) => i).slice(0, found)}
              hint="Scroll to see what it left out."
              onRestart={() => walkTo(0)}
            />
          </div>
        </div>
      </div>
    </section>
  )
}
