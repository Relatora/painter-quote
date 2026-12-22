import { useEffect, useRef, useState, type ReactNode } from 'react'

export const prefersReducedMotion = () =>
  window.matchMedia('(prefers-reduced-motion: reduce)').matches

/**
 * A strip of painter's tape over something that is not settled yet.
 *
 * It fills its nearest positioned ancestor. When `on` turns false the strip peels: the fold
 * travels from left to right, and the part already lifted lies back over what is still
 * stuck, the way real tape comes off. Whatever sits underneath shows through behind it.
 */
export function Tape({
  on,
  children,
  className = '',
  delayMs = 0,
  durationMs = 430,
}: {
  on: boolean
  children?: ReactNode
  className?: string
  delayMs?: number
  durationMs?: number
}) {
  const [phase, setPhase] = useState<'on' | 'peeling' | 'off'>(on ? 'on' : 'off')
  if (on && phase !== 'on') setPhase('on')
  if (!on && phase === 'on') setPhase('peeling')

  const strip = useRef<HTMLSpanElement>(null)
  const hold = useRef<HTMLSpanElement>(null)
  const flap = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    if (phase !== 'peeling') return
    const done = () => setPhase('off')
    let frame = 0
    let start: number | null = null

    // Never leave tape stuck to a settled price: if frames are not being drawn (a
    // background tab, a locked phone) the timer takes it off anyway.
    const fallback = window.setTimeout(done, delayMs + durationMs + 600)

    const step = (now: number) => {
      const el = strip.current
      if (!el || !hold.current || !flap.current || prefersReducedMotion()) return done()
      start ??= now
      const t = Math.min(1, Math.max(0, (now - start - delayMs) / durationMs))
      const eased = t * t * (3 - 2 * t)
      const width = el.offsetWidth
      const edge = eased * width
      const lift = `translateY(${-eased * 7}px) skewY(${-eased * 7}deg)`

      hold.current.style.clipPath = `inset(0 0 0 ${edge}px)`
      flap.current.style.left = `${edge}px`
      flap.current.style.width = `${Math.min(edge * 0.85, width * 0.5, 120)}px`
      flap.current.style.transform = lift

      if (t < 1) {
        frame = requestAnimationFrame(step)
        return
      }
      flap.current.animate(
        [
          { transform: lift, opacity: 1 },
          { transform: 'translate(70px, -46px) rotate(-28deg) scaleX(0.6)', opacity: 0 },
        ],
        { duration: 260, easing: 'ease-in', fill: 'forwards' },
      ).onfinish = done
    }
    frame = requestAnimationFrame(step)
    return () => {
      cancelAnimationFrame(frame)
      window.clearTimeout(fallback)
    }
  }, [phase, delayMs, durationMs])

  if (phase === 'off') return null
  return (
    <span ref={strip} className={`tape ${className}`} aria-hidden="true">
      <span ref={hold} className="tape-hold">
        <span className="tape-front">{children}</span>
      </span>
      <span ref={flap} className="tape-flap" />
    </span>
  )
}

/** Runs a displayed amount up or down to its new value. */
export function useCountUp(target: number): number {
  const [shown, setShown] = useState(target)
  const current = useRef(target)

  useEffect(() => {
    const from = current.current
    if (from === target) return
    const start = performance.now()
    const instant = prefersReducedMotion() || document.hidden
    let frame = requestAnimationFrame(function step(now) {
      const t = instant ? 1 : Math.min(1, Math.max(0, (now - start) / 420))
      const value = Math.round(from + (target - from) * (1 - (1 - t) ** 3))
      current.current = value
      setShown(value)
      if (t < 1) frame = requestAnimationFrame(step)
    })
    return () => cancelAnimationFrame(frame)
  }, [target])

  return shown
}
