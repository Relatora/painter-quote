import { useState } from 'react'
import { FINDINGS, FindingLine, RunningTotal } from './findings'

/**
 * The same hunt as the 3D bathroom, in photos and at the reader's own pace. Shown when the
 * browser can't draw the room, or when someone has asked their device for less motion.
 */
export function PrepHunt() {
  const [found, setFound] = useState<readonly number[]>([])
  return (
    <section aria-labelledby="hunt" className="mx-auto w-full max-w-[96rem] px-5 pb-20 sm:px-8 lg:pb-28">
      <h2 id="hunt" className="sign mb-8 text-[clamp(2.125rem,5vw,4rem)]">
        What did this quote miss?
      </h2>
      <ul className="mb-6 grid gap-x-3 gap-y-5 sm:grid-cols-3">
        {FINDINGS.map((finding, i) => (
          <li key={finding.where}>
            <img
              src={finding.photo}
              alt={finding.alt}
              width={900}
              height={675}
              className="aspect-[5/2] w-full rounded-t-[var(--radius-control)] object-cover sm:aspect-[4/3]"
            />
            <FindingLine
              finding={finding}
              open={found.includes(i)}
              onPeel={() => setFound((all) => (all.includes(i) ? all : [...all, i]))}
              className="h-19"
            />
          </li>
        ))}
      </ul>
      <div className="border-t-3 border-ink pt-5">
        <RunningTotal found={found} hint="Peel the tape to see what it left out." onRestart={() => setFound([])} />
      </div>
    </section>
  )
}
