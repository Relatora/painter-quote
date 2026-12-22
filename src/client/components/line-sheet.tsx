import { useEffect, useRef, useState } from 'react'
import { UNIT_LABEL } from '../../shared/types'
import { currencySymbol, formatCents, lineTotalCents, parsePriceToCents } from '../../shared/pricing'
import { lineIssues } from '../../shared/lines'
import type { DraftItem } from '../lib/draft'
import { useCurrency } from './money'
import { Button, DeleteKeyIcon, Sheet, TrashIcon } from './ui'
import { Tape, prefersReducedMotion } from './tape'

type FieldName = 'quantity' | 'price'

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'delete'] as const

/** How long the peel is on screen before the next line slides in. */
const PEEL_MS = 520

const priceText = (cents: number) => (cents / 100).toFixed(2)
const toQuantity = (text: string) => Number.parseFloat(text) || 0

/**
 * Settles one line: how much, and at what price.
 *
 * It carries its own number pad. The keys are larger than a phone keyboard's, which matters
 * with paint on your hands, and nothing on the screen jumps when it opens. A physical
 * keyboard works too.
 */
export function LineSheet({
  item,
  open,
  roomQuantity,
  position,
  onClose,
  onSettle,
  onDone,
  onRemove,
}: {
  item: DraftItem | null
  open: boolean
  /** What the measured rooms say this quantity is, offered as one tap. */
  roomQuantity: number | null
  /** Set while working through every unfinished line. */
  position: { current: number; total: number } | null
  onClose: () => void
  onSettle: (change: { quantity: number; unitPriceCents: number; priceConfirmed: boolean }) => void
  /** Called once the tape is off. */
  onDone: () => void
  onRemove: () => void
}) {
  return (
    <Sheet
      open={open && item !== null}
      onClose={onClose}
      title={item?.name ?? ''}
    >
      {item && (
        <LineForm
          key={item.key}
          item={item}
          roomQuantity={roomQuantity}
          position={position}
          onSettle={onSettle}
          onDone={onDone}
          onRemove={onRemove}
        />
      )}
    </Sheet>
  )
}

function LineForm({
  item,
  roomQuantity,
  position,
  onSettle,
  onDone,
  onRemove,
}: {
  item: DraftItem
  roomQuantity: number | null
  position: { current: number; total: number } | null
  onSettle: (change: { quantity: number; unitPriceCents: number; priceConfirmed: boolean }) => void
  onDone: () => void
  onRemove: () => void
}) {
  // What was unsettled when the sheet opened. Settling it must not rearrange the sheet
  // while the tape is still coming off.
  const [initial] = useState(() => lineIssues(item))
  const [quantity, setQuantity] = useState(item.quantity > 0 ? String(item.quantity) : '')
  const [price, setPrice] = useState(priceText(item.unitPriceCents))
  const [field, setField] = useState<FieldName>(initial.quantity ? 'quantity' : 'price')
  const [settled, setSettled] = useState({ quantity: !initial.quantity, price: !initial.price })
  // The first key replaces what is there, as a calculator does.
  const [fresh, setFresh] = useState(true)
  // Set once the line is settled: the button keeps its words while the tape comes off.
  const [doneLabel, setDoneLabel] = useState<string | null>(null)
  const leaving = doneLabel !== null
  // On a tablet another line can be tapped while the tape is still coming off this one. That
  // tap wins, so moving on by itself has to be called off.
  const done = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(done.current), [])

  const currency = useCurrency()
  const symbol = currencySymbol(currency)
  const unit = UNIT_LABEL[item.unitType]
  const isFlat = item.unitType === 'flat'
  const quantityValue = toQuantity(quantity)
  const cents = parsePriceToCents(price)

  function focusField(next: FieldName) {
    setField(next)
    setFresh(true)
  }

  function press(key: string) {
    if (leaving) return
    const current = fresh ? '' : field === 'quantity' ? quantity : price
    let next = current
    if (key === 'delete') next = current.slice(0, -1)
    else if (key === '.') next = current.includes('.') ? current : `${current || '0'}.`
    else if (!/\.\d\d$/.test(current) && current.length < 8) next = current + key
    setFresh(false)
    if (field === 'quantity') setQuantity(next)
    else setPrice(next)
  }

  function confirm() {
    if (leaving) return
    // One decision at a time: settling one value moves on to the other if it is still open.
    if (field === 'quantity' && !settled.price) {
      setSettled((s) => ({ ...s, quantity: true }))
      focusField('price')
      return
    }
    if (field === 'price' && quantityValue <= 0) {
      setSettled((s) => ({ ...s, price: true }))
      focusField('quantity')
      return
    }
    setDoneLabel(confirmLabel())
    setSettled({ quantity: true, price: true })
    setPrice(priceText(cents))
    onSettle({ quantity: quantityValue, unitPriceCents: cents, priceConfirmed: initial.price })
    const peeling = initial.price || initial.quantity
    done.current = window.setTimeout(onDone, peeling && !prefersReducedMotion() ? PEEL_MS : 0)
  }

  const untouchedZeroPrice = field === 'price' && !settled.price && cents === 0 && fresh
  const blocked = (field === 'quantity' && quantityValue <= 0) || untouchedZeroPrice

  function confirmLabel(): string {
    if (untouchedZeroPrice) return 'Enter your price'
    if (field === 'quantity') {
      if (blocked) return unit && unit !== 'ea' ? `Enter the ${unit}` : 'Enter the quantity'
      if (!settled.price || initial.quantity) return `Set ${quantityValue} ${unit}`
    } else if (!settled.price) {
      return `${cents === item.unitPriceCents && cents > 0 ? 'Keep' : 'Set'} ${symbol}${priceText(cents)}`
    }
    return position ? 'Next' : 'Done'
  }

  // A desktop keyboard. Held in a ref so the listener is attached once and always sees the
  // latest state.
  const keyboard = useRef<(e: KeyboardEvent) => void>(() => undefined)
  useEffect(() => {
    keyboard.current = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return
      // Beside the quote rather than over it, so digits may belong to the job title.
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
      if (/^[\d.]$/.test(e.key)) press(e.key)
      else if (e.key === 'Backspace') press('delete')
      else if (e.key === 'Enter' && !(e.target instanceof HTMLButtonElement) && !blocked) confirm()
      else return
      e.preventDefault()
    }
  })
  useEffect(() => {
    const listener = (e: KeyboardEvent) => keyboard.current(e)
    document.addEventListener('keydown', listener)
    return () => document.removeEventListener('keydown', listener)
  }, [])

  const offerRooms =
    roomQuantity !== null && roomQuantity !== quantityValue && !leaving && !isFlat

  return (
    <div className="px-5">
      <div className={position ? 'slide-next' : ''}>
        {item.description && <p className="text-base text-body">{item.description}</p>}

        <div className={`mt-3 grid gap-2.5 ${isFlat ? '' : 'grid-cols-[1fr_1.15fr]'}`}>
          {!isFlat && (
            <ValueCell
              label={settled.quantity ? 'Quantity' : 'How much?'}
              active={field === 'quantity' && !leaving}
              taped={!settled.quantity}
              onSelect={() => focusField('quantity')}
              value={quantity || '0'}
              unit={unit}
            />
          )}
          <ValueCell
            label={settled.price ? 'Your price' : item.unitPriceCents > 0 ? 'Is this your price?' : 'Your price for this'}
            active={field === 'price' && !leaving}
            taped={!settled.price}
            onSelect={() => focusField('price')}
            value={`${symbol}${price || '0'}`}
            unit={unit && `/ ${unit}`}
          />
        </div>

        <div className="mt-1 flex min-h-11 items-center justify-between gap-3 text-[1.0625rem]">
          {offerRooms ? (
            <button
              type="button"
              className="min-h-11 text-left font-semibold underline underline-offset-4 active:bg-plaster"
              onClick={() => {
                setQuantity(String(roomQuantity))
                setFresh(true)
              }}
            >
              Use {roomQuantity} {unit} from rooms
            </button>
          ) : (
            <span>Line total</span>
          )}
          <strong className="tabular text-xl font-bold" aria-live="polite">
            {formatCents(lineTotalCents({ quantity: quantityValue, unitPriceCents: cents }), currency)}
          </strong>
        </div>
      </div>

      <div className="mt-1.5 grid grid-cols-3 gap-1.5">
        {KEYS.map((key) => (
          <button
            key={key}
            type="button"
            onClick={() => press(key)}
            aria-label={key === 'delete' ? 'Delete' : key === '.' ? 'Decimal point' : key}
            className="flex h-13 items-center justify-center rounded-[4px] bg-plaster text-2xl font-semibold select-none active:bg-ink active:text-canvas"
          >
            {key === 'delete' ? <DeleteKeyIcon className="h-7 w-7" /> : key}
          </button>
        ))}
      </div>

      <Button size="lg" className="mt-3 w-full" onClick={confirm} disabled={blocked}>
        {doneLabel ?? confirmLabel()}
      </Button>

      <div className="mt-1.5 flex min-h-12 items-center justify-between gap-3">
        <button
          type="button"
          onClick={onRemove}
          className="-ml-2 inline-flex min-h-12 items-center gap-2 rounded-[4px] px-2 text-base font-semibold active:bg-plaster"
        >
          <TrashIcon className="h-5 w-5" />
          Remove line
        </button>
        {position ? (
          <span className="tabular text-base">
            {position.current} of {position.total}
          </span>
        ) : (
          initial.price &&
          item.priceBookItemId && (
            <span className="text-right text-[0.9375rem] text-body">Saved for your next quote</span>
          )
        )}
      </div>
    </div>
  )
}

function ValueCell({
  label,
  value,
  unit,
  active,
  taped,
  onSelect,
}: {
  label: string
  value: string
  unit: string
  active: boolean
  taped: boolean
  onSelect: () => void
}) {
  const content = (
    <>
      <span className="text-[1.75rem] font-bold">{value}</span>
      {unit && <span className="ml-1.5 text-base font-medium">{unit}</span>}
    </>
  )
  return (
    <div>
      <span className="mb-1 block text-[0.9375rem]">{label}</span>
      <button
        type="button"
        onClick={onSelect}
        aria-pressed={active}
        aria-label={`${label} ${value} ${unit}`}
        className={`tabular relative flex h-16 w-full items-center rounded-[4px] border-3 px-3 whitespace-nowrap ${
          active && !taped ? 'border-ink' : 'border-transparent bg-plaster'
        }`}
      >
        <span className="flex items-baseline">{content}</span>
        {/* The same figures on the tape and under it, so the number stays put as it peels. */}
        <Tape on={taped} className="!-inset-[3px]">
          <span className="flex items-baseline px-[15px]">{content}</span>
        </Tape>
      </button>
      {/* Tape covers the border, so a taped box shows it is the one being filled in here. */}
      <span className={`mt-1.5 block h-1 rounded-full ${active && taped ? 'bg-ink' : ''}`} />
    </div>
  )
}
