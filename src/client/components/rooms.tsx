import { useId, useState } from 'react'
import type { QuoteRoom } from '../../shared/types'
import { roomFromDimensions, totalsForRooms, type RoomSurfaces } from '../../shared/rooms'
import { ROOM_PRESETS } from '../../shared/room-presets'
import { Button, ChevronIcon, IconButton, MinusIcon, PlusIcon, Sheet, TrashIcon } from './ui'

/** Two coats is the residential default, so a freshly added room starts there. */
const DEFAULT_COATS = 2

/** "Bathroom (5x8)" and "12 by 14 room" both carry their size in the name. */
function readName(name: string): { title: string; size: [number, number] | null } {
  const match = /(\d+(?:\.\d+)?)\s*(?:x|by)\s*(\d+(?:\.\d+)?)/i.exec(name)
  const title = name.replace(/\s*\([^)]*\)\s*/, '').trim()
  return { title: title || name, size: match ? [Number(match[1]), Number(match[2])] : null }
}

const sizeText = (size: [number, number]) => `${size[0]} × ${size[1]} ft`

/**
 * A floor plan at true relative scale, so a hallway looks like a hallway and the right
 * preset can be picked without reading. The gap in the wall is the door.
 */
function Plan({ size, className = '' }: { size: [number, number] | null; className?: string }) {
  const SPAN = 20
  if (!size) {
    return (
      <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
        <path d="M6 42V33h9v-9h9v-9h9V6h9" fill="none" stroke="currentColor" strokeWidth="3" />
      </svg>
    )
  }
  const scale = 44 / Math.max(SPAN, ...size)
  const w = Math.max(5, Math.max(...size) * scale)
  const h = Math.max(5, Math.min(...size) * scale)
  const x = 24 - w / 2
  const y = 24 - h / 2
  const door = Math.min(3 * scale, w / 3)
  return (
    <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
      <rect x={x} y={y} width={w} height={h} fill="var(--color-canvas)" />
      <path
        d={`M${x + w - door - 2} ${y + h}H${x}V${y}H${x + w}V${y + h}h-2`}
        fill="none"
        stroke="currentColor"
        strokeWidth="2.5"
      />
    </svg>
  )
}

const newRoom = (name: string, surfaces: RoomSurfaces): QuoteRoom => ({
  id: crypto.randomUUID(),
  quoteId: '',
  name,
  ...surfaces,
  coats: DEFAULT_COATS,
  sortOrder: 0,
  createdAt: '',
})

/** The rooms as they sit on the quote: one tappable strip. */
export function RoomsSummary({ rooms, onOpen }: { rooms: QuoteRoom[]; onOpen: () => void }) {
  const totals = totalsForRooms(rooms)
  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex w-full items-center gap-3 border-y border-line px-5 py-3.5 text-left active:bg-plaster"
    >
      <span className="flex shrink-0 -space-x-2">
        {rooms.length === 0 ? (
          <Plan size={[10, 12]} className="h-12 w-12" />
        ) : (
          rooms.slice(0, 3).map((room) => <Plan key={room.id} size={readName(room.name).size} className="h-12 w-12" />)
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[1.0625rem] font-semibold">
          {rooms.length === 0
            ? 'Add room sizes'
            : rooms.length === 1
              ? readName(rooms[0].name).title
              : `${rooms.length} rooms`}
        </span>
        <span className="tabular block text-[0.9375rem] text-body">
          {rooms.length === 0
            ? 'Fills in square feet for you'
            : `${totals.wallSqft.toLocaleString('en-US')} sq ft walls, ${totals.ceilingSqft.toLocaleString('en-US')} ceiling, with coats`}
        </span>
      </span>
      <ChevronIcon className="h-6 w-6 shrink-0" />
    </button>
  )
}

export function RoomsSheet({
  open,
  rooms,
  fillable,
  onClose,
  onChange,
  onApply,
}: {
  open: boolean
  rooms: QuoteRoom[]
  /** How many lines on the quote these rooms would change. */
  fillable: number
  onClose: () => void
  onChange: (rooms: QuoteRoom[]) => void
  onApply: () => void
}) {
  const [custom, setCustom] = useState({ length: '', width: '', height: '8', doors: 1, windows: 1 })
  const length = Number.parseFloat(custom.length)
  const width = Number.parseFloat(custom.width)
  const measured = roomFromDimensions({
    lengthFt: length,
    widthFt: width,
    heightFt: Number.parseFloat(custom.height),
    doors: custom.doors,
    windows: custom.windows,
  })
  const complete = length > 0 && width > 0 && measured.wallSqft > 0

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Room sizes"
      closeLabel="Done"
      footer={
        rooms.length > 0 && (
          <Button size="lg" className="w-full" onClick={fillable > 0 ? onApply : onClose}>
            {fillable > 0 ? `Fill in ${fillable} ${fillable === 1 ? 'line' : 'lines'}` : 'Done'}
          </Button>
        )
      }
    >
      {rooms.length > 0 && (
        <ul className="mb-6">
          {rooms.map((room) => {
            const { title, size } = readName(room.name)
            return (
              <li key={room.id} className="border-t border-line px-5 py-3">
                <div className="flex items-center gap-3">
                  <Plan size={size} className="h-12 w-12 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <p className="text-[1.0625rem] font-semibold">{title}</p>
                    <p className="tabular text-[0.9375rem] text-body">
                      {room.wallSqft} sq ft walls, {room.ceilingSqft} ceiling
                    </p>
                  </div>
                  <IconButton
                    label={`Remove ${title}`}
                    onClick={() => onChange(rooms.filter((r) => r.id !== room.id))}
                  >
                    <TrashIcon className="h-5 w-5" />
                  </IconButton>
                </div>
                <div role="group" aria-label={`Coats for ${title}`} className="mt-2 grid grid-cols-3 gap-1.5">
                  {[1, 2, 3].map((n) => (
                    <button
                      key={n}
                      type="button"
                      aria-pressed={room.coats === n}
                      onClick={() => onChange(rooms.map((r) => (r.id === room.id ? { ...r, coats: n } : r)))}
                      className={`min-h-12 rounded-[4px] text-base font-semibold ${
                        room.coats === n ? 'bg-ink text-canvas' : 'bg-plaster active:bg-plaster-pressed'
                      }`}
                    >
                      {n} {n === 1 ? 'coat' : 'coats'}
                    </button>
                  ))}
                </div>
              </li>
            )
          })}
        </ul>
      )}

      <section className="px-5">
        <h3 className="mb-2.5 text-[1.1875rem] font-bold">{rooms.length > 0 ? 'Add another' : 'Pick the closest size'}</h3>
        <ul className="grid grid-cols-2 gap-2">
          {ROOM_PRESETS.map((preset) => {
            const { title, size } = readName(preset.name)
            return (
              <li key={preset.name}>
                <button
                  type="button"
                  onClick={() => onChange([...rooms, newRoom(preset.name, preset)])}
                  className="flex h-full w-full items-center gap-2.5 rounded-[var(--radius-control)] bg-plaster p-2.5 text-left active:bg-plaster-pressed"
                >
                  <Plan size={size} className="h-13 w-13 shrink-0" />
                  <span>
                    <span className="block leading-tight font-semibold">{title}</span>
                    {size && <span className="tabular block text-[0.9375rem] text-body">{sizeText(size)}</span>}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      </section>

      <section className="mt-7 px-5 pb-4">
        <h3 className="mb-2.5 text-[1.1875rem] font-bold">Or measure it</h3>
        <div className="grid grid-cols-3 gap-2">
          <FeetBox label="Length" value={custom.length} onChange={(v) => setCustom({ ...custom, length: v })} />
          <FeetBox label="Width" value={custom.width} onChange={(v) => setCustom({ ...custom, width: v })} />
          <FeetBox label="Height" value={custom.height} onChange={(v) => setCustom({ ...custom, height: v })} />
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <Stepper label="Doors" value={custom.doors} onChange={(doors) => setCustom({ ...custom, doors })} />
          <Stepper label="Windows" value={custom.windows} onChange={(windows) => setCustom({ ...custom, windows })} />
        </div>
        <div className="my-3 flex min-h-13 items-center gap-3">
          {complete && (
            <>
              <Plan size={[length, width]} className="h-13 w-13 shrink-0" />
              <p className="tabular text-base">
                {measured.wallSqft} sq ft walls, {measured.ceilingSqft} ceiling, {measured.trimLinft} lin ft trim
              </p>
            </>
          )}
          {!complete && <p className="text-base text-body">Enter a length and width in feet.</p>}
        </div>
        <Button
          variant="secondary"
          className="w-full"
          disabled={!complete}
          onClick={() => {
            onChange([...rooms, newRoom(`Room (${length}x${width})`, measured)])
            setCustom((c) => ({ ...c, length: '', width: '' }))
          }}
        >
          Add this room
        </Button>
      </section>
    </Sheet>
  )
}

function FeetBox({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const id = useId()
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-[0.9375rem]">
        {label}
      </label>
      <input
        id={id}
        inputMode="decimal"
        autoComplete="off"
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/[^\d.]/g, ''))}
        className="tabular w-full rounded-[4px] border-2 border-transparent bg-plaster px-3 py-2.5 text-xl font-semibold focus:border-ink focus:bg-canvas focus:outline-none"
      />
    </div>
  )
}

function Stepper({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  return (
    <div role="group" aria-label={label}>
      <span className="mb-1 block text-[0.9375rem]">{label}</span>
      <div className="flex items-center justify-between rounded-[4px] bg-plaster">
        <IconButton label={`Fewer ${label.toLowerCase()}`} onClick={() => onChange(Math.max(0, value - 1))}>
          <MinusIcon className="h-5 w-5" />
        </IconButton>
        <span className="tabular text-xl font-semibold" aria-live="polite">
          {value}
        </span>
        <IconButton label={`More ${label.toLowerCase()}`} onClick={() => onChange(Math.min(20, value + 1))}>
          <PlusIcon className="h-5 w-5" />
        </IconButton>
      </div>
    </div>
  )
}
