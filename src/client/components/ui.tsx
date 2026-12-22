import { useContext, useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import { DockContext } from './dock'

/* ---------------------------------------------------------------------------
   Icons. Authored SVG on a 24px grid at a uniform stroke: never emoji or
   unicode glyphs standing in for an icon system.
   --------------------------------------------------------------------------- */

type IconProps = { className?: string }

const icon = (path: ReactNode) =>
  function Icon({ className = 'w-6 h-6' }: IconProps) {
    return (
      <svg
        className={className}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.25"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        {path}
      </svg>
    )
  }

export const PlusIcon = icon(<path d="M12 5v14M5 12h14" />)
export const BackIcon = icon(<path d="M15 18l-6-6 6-6" />)
export const ChevronIcon = icon(<path d="M9 18l6-6-6-6" />)
export const TrashIcon = icon(
  <>
    <path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6" />
    <path d="M10 11v5M14 11v5" />
  </>,
)
export const SettingsIcon = icon(
  <>
    <circle cx="12" cy="12" r="3" />
    <path d="M19.9 14.6a1.6 1.6 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.6 1.6 0 00-1.8-.3 1.6 1.6 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.6 1.6 0 00-1-1.5 1.6 1.6 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.6 1.6 0 00.3-1.8 1.6 1.6 0 00-1.5-1H3a2 2 0 110-4h.1a1.6 1.6 0 001.5-1 1.6 1.6 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.6 1.6 0 001.8.3H9a1.6 1.6 0 001-1.5V3a2 2 0 114 0v.1a1.6 1.6 0 001 1.5 1.6 1.6 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.6 1.6 0 00-.3 1.8V9a1.6 1.6 0 001.5 1H21a2 2 0 110 4h-.1a1.6 1.6 0 00-1.5 1z" />
  </>,
)
export const ShareIcon = icon(
  <>
    <path d="M4 12v7a2 2 0 002 2h12a2 2 0 002-2v-7" />
    <path d="M16 6l-4-4-4 4M12 2v14" />
  </>,
)
export const CheckIcon = icon(<path d="M20 6L9 17l-5-5" />)
export const AlertIcon = icon(
  <>
    <circle cx="12" cy="12" r="10" />
    <path d="M12 8v5M12 16.5v.01" />
  </>,
)
export const CameraIcon = icon(
  <>
    <path d="M3 8a2 2 0 012-2h2.2a2 2 0 001.7-.9l.6-1a2 2 0 011.7-.9h1.6a2 2 0 011.7.9l.6 1a2 2 0 001.7.9H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2z" />
    <circle cx="12" cy="12.5" r="3.5" />
  </>,
)

export const MoreIcon = icon(<path d="M5 12v.01M12 12v.01M19 12v.01" strokeWidth="3.5" />)
export const LibraryIcon = icon(
  <>
    <path d="M4 5h16v14H4z" />
    <path d="M4 16l4.5-4.5L13 16l2.5-2.5L20 18M15.5 9v.01" />
  </>,
)
export const DeleteKeyIcon = icon(<path d="M9 5h12v14H9l-6-7zM12.5 9.5l5 5M17.5 9.5l-5 5" />)
export const MinusIcon = icon(<path d="M5 12h14" />)

/* ---------------------------------------------------------------------------
   Controls
   --------------------------------------------------------------------------- */

/**
 * Black commits. Blue continues with something still taped. Outline is everything else.
 * Primary sits at 60px, above the 44px floor: the user may have paint on their hands and
 * be standing in a customer's hallway.
 */
const SIZES = {
  lg: 'min-h-15 px-6 text-[1.1875rem] font-bold',
  md: 'min-h-13 px-5 text-[1.0625rem] font-semibold',
} as const

const VARIANTS = {
  primary: 'bg-ink text-canvas active:bg-body',
  tape: 'bg-tape text-white active:bg-tape-pressed',
  secondary: 'bg-canvas text-ink border-2 border-ink active:bg-plaster-pressed',
  danger: 'bg-canvas text-alert border-2 border-alert active:bg-plaster-pressed',
} as const

const buttonClass = (variant: keyof typeof VARIANTS, size: keyof typeof SIZES, extra = '') =>
  `inline-flex items-center justify-center gap-2.5 rounded-[var(--radius-control)] text-center
   transition-colors select-none disabled:cursor-not-allowed disabled:border-plaster
   disabled:bg-plaster disabled:text-mute ${SIZES[size]} ${VARIANTS[variant]} ${extra}`

interface ButtonStyle {
  variant?: keyof typeof VARIANTS
  size?: keyof typeof SIZES
  className?: string
}

export function Button({
  children,
  onClick,
  variant = 'primary',
  size = 'md',
  type = 'button',
  disabled,
  busy,
  className,
}: ButtonStyle & {
  children: ReactNode
  onClick?: () => void
  type?: 'button' | 'submit'
  disabled?: boolean
  busy?: boolean
}) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      className={buttonClass(variant, size, className)}
    >
      {busy && <Spinner className="h-5 w-5" />}
      {children}
    </button>
  )
}

/** A link that looks like a button. Never nest a real button inside a link. */
export function ButtonLink({
  children,
  variant = 'secondary',
  size = 'md',
  className,
  to,
  ...anchor
}: ButtonStyle & {
  children: ReactNode
  to?: string
  href?: string
  target?: string
  onClick?: () => void
}) {
  const style = buttonClass(variant, size, className)
  return to ? (
    <Link to={to} className={style}>
      {children}
    </Link>
  ) : (
    <a className={style} rel="noreferrer" {...anchor}>
      {children}
    </a>
  )
}

const ICON_BUTTON = `inline-flex h-12 w-12 shrink-0 items-center justify-center
  rounded-[var(--radius-control)] active:bg-plaster-pressed`

export function IconButton({
  children,
  onClick,
  label,
}: {
  children: ReactNode
  onClick: () => void
  label: string
}) {
  return (
    <button type="button" onClick={onClick} aria-label={label} className={ICON_BUTTON}>
      {children}
    </button>
  )
}

export function IconLink({ children, to, label }: { children: ReactNode; to: string; label: string }) {
  return (
    <Link to={to} aria-label={label} className={ICON_BUTTON}>
      {children}
    </Link>
  )
}

export function Spinner({ className = 'w-4 h-4' }: IconProps) {
  return (
    <svg className={`${className} animate-spin`} viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="3" opacity="0.25" fill="none" />
      <path d="M21 12a9 9 0 00-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" fill="none" />
    </svg>
  )
}

/* ---------------------------------------------------------------------------
   Fields
   --------------------------------------------------------------------------- */

const FIELD_CLASS = `w-full rounded-[var(--radius-control)] bg-plaster px-4 py-3.5 text-[1.0625rem]
  text-ink placeholder:text-mute border-2 border-transparent
  focus:border-ink focus:bg-canvas focus:outline-none`

export function Field({
  label,
  value,
  onChange,
  placeholder,
  type = 'text',
  inputMode,
  autoComplete,
  hint,
  multiline,
}: {
  label: string
  value: string
  onChange: (v: string) => void
  placeholder?: string
  type?: string
  inputMode?: 'text' | 'decimal' | 'numeric' | 'tel' | 'email'
  autoComplete?: string
  hint?: string
  multiline?: boolean
}) {
  const id = useId()
  const shared = {
    id,
    value,
    placeholder,
    autoComplete,
    'aria-describedby': hint ? `${id}-hint` : undefined,
  }
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-base font-semibold">
        {label}
      </label>
      {multiline ? (
        <textarea
          {...shared}
          rows={4}
          onChange={(e) => onChange(e.target.value)}
          className={`${FIELD_CLASS} resize-y`}
        />
      ) : (
        <input
          {...shared}
          type={type}
          inputMode={inputMode}
          onChange={(e) => onChange(e.target.value)}
          className={FIELD_CLASS}
        />
      )}
      {hint && (
        <p id={`${id}-hint`} className="mt-1.5 text-[0.9375rem] text-body">
          {hint}
        </p>
      )}
    </div>
  )
}

/** The phone's own picker, which is easier to hit than any list drawn here. */
export function SelectField<T extends string>({
  label,
  value,
  options,
  onChange,
  hint,
}: {
  label: string
  value: T
  options: Array<{ value: T; label: string }>
  onChange: (v: T) => void
  hint?: string
}) {
  const id = useId()
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-base font-semibold">
        {label}
      </label>
      <div className="relative">
        <select
          id={id}
          value={value}
          aria-describedby={hint ? `${id}-hint` : undefined}
          onChange={(e) => onChange(e.target.value as T)}
          className={`${FIELD_CLASS} appearance-none pr-12`}
        >
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <ChevronIcon className="pointer-events-none absolute top-1/2 right-3.5 h-6 w-6 -translate-y-1/2 rotate-90" />
      </div>
      {hint && (
        <p id={`${id}-hint`} className="mt-1.5 text-[0.9375rem] text-body">
          {hint}
        </p>
      )}
    </div>
  )
}

/** Two or three choices, all in view. Real radio buttons underneath, so arrow keys work. */
export function Choice<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: T
  options: Array<{ value: T; label: string }>
  onChange: (v: T) => void
}) {
  const name = useId()
  return (
    <fieldset className="flex gap-1.5 rounded-[var(--radius-control)] bg-plaster p-1.5">
      <legend className="sr-only">{label}</legend>
      {options.map((option) => (
        <label
          key={option.value}
          className="relative flex min-h-12 flex-1 cursor-pointer items-center justify-center rounded-[4px] text-[1.0625rem] font-semibold transition-colors select-none active:bg-plaster-pressed has-checked:bg-ink has-checked:text-canvas has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-ink"
        >
          <input
            type="radio"
            name={name}
            value={option.value}
            checked={option.value === value}
            onChange={() => onChange(option.value)}
            className="absolute inset-0 h-full w-full cursor-pointer appearance-none focus-visible:outline-none"
          />
          {option.label}
        </label>
      ))}
    </fieldset>
  )
}

/* ---------------------------------------------------------------------------
   Sheet
   --------------------------------------------------------------------------- */

interface SheetProps {
  open: boolean
  onClose: () => void
  title: string
  children: ReactNode
  footer?: ReactNode
  closeLabel?: string
}

/**
 * One piece of work at a time: beside the quote where a screen offers a dock, over it
 * otherwise. `modal` keeps something that needs the whole screen, such as a photo, on top.
 */
export function Sheet({ modal = false, ...props }: SheetProps & { modal?: boolean }) {
  const dock = useContext(DockContext)
  if (dock && !modal) return props.open ? createPortal(<DockedSheet {...props} />, dock) : null
  return <ModalSheet {...props} wide={modal} />
}

/**
 * Not a dialog: the quote beside it stays live, so nothing is made inert and focus is free to
 * move. Escape still closes it, and focus returns to whatever opened it.
 */
function DockedSheet({ onClose, title, children, footer, closeLabel = 'Close' }: SheetProps) {
  const ref = useRef<HTMLElement>(null)
  const titleId = useId()

  useEffect(() => {
    const opener = document.activeElement
    ref.current?.focus({ preventScroll: true })
    return () => {
      const focusIsLoose = !document.activeElement || document.activeElement === document.body
      if (focusIsLoose && opener instanceof HTMLElement) opener.focus({ preventScroll: true })
    }
  }, [])

  return (
    <section
      ref={ref}
      className="docked"
      aria-labelledby={titleId}
      tabIndex={-1}
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose()
      }}
    >
      <SheetHeader id={titleId} title={title} closeLabel={closeLabel} onClose={onClose} />
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">{children}</div>
      {footer ? <footer className="pb-safe shrink-0 px-5 pt-3">{footer}</footer> : <div className="pb-safe" />}
    </section>
  )
}

function SheetHeader({
  id,
  title,
  closeLabel,
  onClose,
}: {
  id: string
  title: string
  closeLabel: string
  onClose: () => void
}) {
  return (
    <header className="flex shrink-0 items-start justify-between gap-3 pt-4 pr-2 pb-3 pl-5">
      <h2 id={id} className="sign pt-2 text-[1.5625rem]">
        {title}
      </h2>
      <button
        type="button"
        onClick={onClose}
        className="min-h-12 shrink-0 rounded-[var(--radius-control)] px-3 text-base font-semibold active:bg-plaster-pressed"
      >
        {closeLabel}
      </button>
    </header>
  )
}

/**
 * Slides up from the bottom on a phone, where a thumb can reach it, and sits centered on
 * anything larger. While it slides away it keeps showing what it last held, so callers can clear
 * their state the moment they close it.
 */
function ModalSheet({
  open,
  onClose,
  title,
  children,
  footer,
  closeLabel = 'Close',
  wide,
}: SheetProps & { wide: boolean }) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const [mounted, setMounted] = useState(open)
  const [held, setHeld] = useState({ title, children, footer, closeLabel })
  if (open && !mounted) setMounted(true)
  if (open && (held.children !== children || held.footer !== footer || held.title !== title)) {
    setHeld({ title, children, footer, closeLabel })
  }

  useEffect(() => {
    const dialog = ref.current
    if (!dialog || !mounted) return
    if (open) {
      delete dialog.dataset.closing
      if (!dialog.open) {
        dialog.showModal()
        // The sheet itself, not its first button: Safari would draw a focus ring on Close.
        dialog.focus({ preventScroll: true })
      }
      return
    }
    dialog.dataset.closing = ''
    const timer = window.setTimeout(() => {
      dialog.close()
      setMounted(false)
    }, 220)
    return () => window.clearTimeout(timer)
  }, [open, mounted])

  useEffect(() => {
    if (!mounted) return
    // Stop the page behind the sheet scrolling with it.
    const previous = document.documentElement.style.overflow
    document.documentElement.style.overflow = 'hidden'
    return () => {
      document.documentElement.style.overflow = previous
    }
  }, [mounted])

  if (!mounted) return null
  return (
    <dialog
      ref={ref}
      className={`sheet ${wide ? 'sheet-wide' : ''}`}
      aria-labelledby={titleId}
      tabIndex={-1}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <SheetHeader id={titleId} title={held.title} closeLabel={held.closeLabel} onClose={onClose} />
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">{held.children}</div>
      {held.footer ? (
        <footer className="pb-safe shrink-0 px-5 pt-3">{held.footer}</footer>
      ) : (
        <div className="pb-safe" />
      )}
    </dialog>
  )
}

/* ---------------------------------------------------------------------------
   States
   --------------------------------------------------------------------------- */

export function ErrorNote({
  message,
  onRetry,
  className = 'mx-5 my-4',
}: {
  message: string
  onRetry?: () => void
  className?: string
}) {
  return (
    <div
      role="alert"
      className={`flex items-center gap-3 rounded-[var(--radius-control)] border-2 border-alert
        py-2 pr-2 pl-4 ${className}`}
    >
      <AlertIcon className="h-6 w-6 shrink-0 text-alert" />
      <p className="flex-1 py-1.5 text-base font-medium">{message}</p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="min-h-11 shrink-0 rounded-[4px] px-3 text-base font-bold underline underline-offset-4 active:bg-plaster"
        >
          Try again
        </button>
      )}
    </div>
  )
}

export function LoadingBlock({ label }: { label: string }) {
  return (
    <div role="status" className="flex items-center justify-center gap-3 px-6 py-24 text-body">
      <Spinner className="h-6 w-6" />
      <span className="text-[1.0625rem]">{label}</span>
    </div>
  )
}
