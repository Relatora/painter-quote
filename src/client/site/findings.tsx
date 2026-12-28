import { formatCents, lineTotalCents } from '../../shared/pricing'
import { Tape, useCountUp } from '../components/tape'
import tub from './img/tub.webp'
import stain from './img/stain.webp'
import door from './img/door.webp'

/** The paint work anyone would remember to quote. */
const PAINTING = [
  { quantity: 380, unitPriceCents: 110 }, // walls, sq ft
  { quantity: 1, unitPriceCents: 8500 }, // the door
]

/** The prep in the same bathroom that the quote left out, at the app's starting rates. */
export const FINDINGS = [
  {
    photo: tub,
    alt: 'A tiled tub surround. The caulk line where the tile meets the tub is split and dirty.',
    where: 'tub',
    work: 'Re-caulk the tub',
    sum: '26 lin ft at $1.75',
    line: { quantity: 26, unitPriceCents: 175 },
  },
  {
    photo: stain,
    alt: 'A bathroom ceiling with a brown water stain beside the vent.',
    where: 'ceiling',
    work: 'Prime the water stain',
    sum: '10 sq ft at $0.85',
    line: { quantity: 10, unitPriceCents: 85 },
  },
  {
    photo: door,
    alt: 'A bathroom wall and door, with nail holes and a dent above the towel bar.',
    where: 'wall',
    work: 'Patch the nail holes',
    sum: '1 hr at $65.00',
    line: { quantity: 1, unitPriceCents: 6500 },
  },
]

const sumOf = (lines: { quantity: number; unitPriceCents: number }[]) =>
  lines.reduce((sum, line) => sum + lineTotalCents(line), 0)
const money = (cents: number) => formatCents(cents, 'USD')

/** One finding's line of the quote, under tape until it is found. */
export function FindingLine({
  finding,
  open,
  onPeel,
  className = '',
}: {
  finding: (typeof FINDINGS)[number]
  open: boolean
  onPeel: () => void
  className?: string
}) {
  return (
    <div className={`relative bg-plaster ${className}`}>
      {/* Not in the page until it is peeled, so a screen reader gets the same reveal. */}
      {open && (
        <p className="flex h-full items-center justify-between gap-3 px-4 leading-tight">
          <span>
            <span className="block text-[1.0625rem] font-bold">{finding.work}</span>
            <span className="tabular mt-0.5 block text-[0.9375rem] text-body">{finding.sum}</span>
          </span>
          <strong className="tabular text-xl">{money(lineTotalCents(finding.line))}</strong>
        </p>
      )}
      <Tape on={!open} className="z-10">
        <span className="px-4 text-[1.0625rem] font-bold">What’s missing here?</span>
      </Tape>
      {!open && (
        <button
          type="button"
          aria-label={`What’s missing here? Show the work at the ${finding.where}`}
          onClick={onPeel}
          className="absolute inset-0 z-20 w-full"
        />
      )}
    </div>
  )
}

/** The running total, worked out by the same arithmetic as the app. */
export function RunningTotal({
  found,
  hint,
  onRestart,
}: {
  found: readonly number[]
  hint: string
  onRestart: () => void
}) {
  const prep = sumOf(found.map((i) => FINDINGS[i].line))
  const total = useCountUp(sumOf(PAINTING) + prep)
  const left = FINDINGS.length - found.length
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-2">
      <p className="max-w-[40rem] text-[1.0625rem] leading-snug sm:text-[1.1875rem]" aria-live="polite">
        {left === FINDINGS.length ? (
          <>This quote covers the walls and the door. {hint}</>
        ) : left > 0 ? (
          <>
            <strong>{money(prep)} of prep</strong> that wasn’t on the quote. {left} more to find.
          </>
        ) : (
          <>
            <strong>{money(prep)} of prep</strong> you would have done for free.
          </>
        )}
        {left === 0 && ' '}
        {left === 0 && (
          <button
            type="button"
            onClick={onRestart}
            className="font-semibold underline underline-offset-4"
          >
            Start over
          </button>
        )}
      </p>
      <p className="flex items-baseline gap-4">
        <span className="text-base text-body">Quote total</span>
        <span className="sign tabular text-[2.5rem] sm:text-[3.5rem]">{money(total)}</span>
      </p>
    </div>
  )
}
