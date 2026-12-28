import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import type {
  PriceBookItem,
  Quote,
  QuotePhoto,
  QuoteRoom,
  QuoteWithItems,
  ScopeAnalysis,
  ScopeItem,
} from '../../shared/types'
import { CATEGORY_LABEL, CATEGORY_ORDER, UNIT_LABEL } from '../../shared/types'
import { calculateTotals, formatCents, lineTotalCents } from '../../shared/pricing'
import { autoFillQuantity, isUnfinished, lineIssues, quantityFromRooms } from '../../shared/lines'
import { api, ApiError } from '../lib/api'
import { draftCustom, draftFromBook, entryToAdd, toDraft, type DraftItem } from '../lib/draft'
import { prepareImage } from '../lib/image'
import { SaveQueue, type SaveState } from '../lib/save-queue'
import { useTablet } from '../lib/use-tablet'
import { DockContext } from '../components/dock'
import { AddWorkSheet } from '../components/add-work-sheet'
import { LineSheet } from '../components/line-sheet'
import { CurrencyContext, useMoney } from '../components/money'
import { JobPhotos } from '../components/photos'
import { DetailsSheet, ManageSheet, SendSheet } from '../components/quote-sheets'
import { RoomsSheet, RoomsSummary } from '../components/rooms'
import { ScopeSheet } from '../components/scope-sheet'
import { Tape, useCountUp } from '../components/tape'
import { dismissToast, toast } from '../components/toast'
import {
  BackIcon,
  Button,
  ButtonLink,
  ChevronIcon,
  ErrorNote,
  IconButton,
  IconLink,
  LoadingBlock,
  MoreIcon,
  PlusIcon,
} from '../components/ui'

/** What the server names a quote nobody has titled yet. */
const UNTITLED = 'New job'

interface Edits {
  fields: Partial<Quote>
  items: DraftItem[]
  rooms: QuoteRoom[]
}

type OpenSheet = 'line' | 'scope' | 'add' | 'rooms' | 'details' | 'send' | 'manage' | null

const messageFrom = (e: unknown, fallback: string) => (e instanceof ApiError ? e.message : fallback)
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

async function saveEdits(id: string, edits: Partial<Edits>) {
  if (edits.fields && Object.keys(edits.fields).length > 0) await api.updateQuote(id, edits.fields)
  if (edits.rooms) await api.saveRooms(id, edits.rooms)
  if (edits.items) await api.saveItems(id, edits.items)
}

export default function QuoteEditor() {
  const { id = '' } = useParams()
  // Keyed so that moving between quotes can never carry one job's state into another.
  return <Editor key={id} id={id} />
}

function Editor({ id }: { id: string }) {
  const navigate = useNavigate()

  const [quote, setQuote] = useState<QuoteWithItems | null>(null)
  const [priceBook, setPriceBook] = useState<PriceBookItem[]>([])
  const [items, setItems] = useState<DraftItem[]>([])
  const [photos, setPhotos] = useState<QuotePhoto[]>([])
  const [rooms, setRooms] = useState<QuoteRoom[]>([])
  const [loadError, setLoadError] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [uploading, setUploading] = useState(0)
  const [reading, setReading] = useState(false)
  const [analysis, setAnalysis] = useState<ScopeAnalysis | null>(null)
  const [sheet, setSheet] = useState<OpenSheet>(null)

  // On a tablet, sheets open in a panel beside the quote. See DockContext.
  const tablet = useTablet()
  const [dock, setDock] = useState<HTMLElement | null>(null)

  // The line being settled, and the run through every unfinished one if that is under way.
  const [lineKey, setLineKey] = useState<string | null>(null)
  const [run, setRun] = useState<{ current: number; total: number } | null>(null)
  // Lines keep their tape on the list while a sheet covers it, then shed it together.
  const [taped, setTaped] = useState<string[] | null>(null)
  const [peelOrder, setPeelOrder] = useState<string[]>([])

  // --- Saving ---------------------------------------------------------------
  // The painter is mid-conversation with a customer; a Save button is one more thing to
  // forget. Every edit goes through one queue, which keeps failed work and retries it.
  const [saveState, setSaveState] = useState<SaveState>('saved')
  const [queue] = useState(
    () =>
      new SaveQueue<Edits>({
        save: (edits) => saveEdits(id, edits),
        onState: setSaveState,
        merge: (older, newer) => ({
          ...older,
          ...newer,
          fields: { ...older.fields, ...newer.fields },
        }),
      }),
  )

  useEffect(() => {
    const flush = () => void queue.flush()
    const onHide = () => document.hidden && flush()
    window.addEventListener('online', flush)
    window.addEventListener('pagehide', flush)
    document.addEventListener('visibilitychange', onHide)
    return () => {
      window.removeEventListener('online', flush)
      window.removeEventListener('pagehide', flush)
      document.removeEventListener('visibilitychange', onHide)
      // Leaving with no signal must not drop the last edit, so it goes out when signal returns.
      void queue.flush().then((ok) => {
        if (!ok) window.addEventListener('online', flush, { once: true })
      })
      dismissToast()
    }
  }, [queue])

  const load = useCallback(async () => {
    setLoadError(null)
    try {
      const [q, book] = await Promise.all([api.getQuote(id), api.getPriceBook()])
      setQuote(q)
      setItems(q.lineItems.map(toDraft))
      setPhotos(q.photos)
      setRooms(q.rooms)
      setPriceBook(book)
    } catch (e) {
      setLoadError(messageFrom(e, 'Could not open this quote.'))
    }
  }, [id])

  useEffect(() => {
    void load()
  }, [load])

  const patchQuote = (patch: Partial<Quote>) => {
    setQuote((q) => (q ? { ...q, ...patch } : q))
    queue.queue({ fields: patch })
  }
  const updateItems = (next: DraftItem[]) => {
    // An undo restores the whole list, so it must not outlive the edit it belongs to.
    dismissToast()
    setItems(next)
    queue.queue({ items: next })
  }
  const updateRooms = (next: QuoteRoom[]) => {
    setRooms(next)
    queue.queue({ rooms: next })
  }

  // --- Derived --------------------------------------------------------------
  const totals = useMemo(
    () =>
      calculateTotals({
        lineItems: items,
        taxRateBps: quote?.taxRateBps ?? 0,
        jobMinimumCents: quote?.jobMinimumCents ?? 0,
      }),
    [items, quote?.taxRateBps, quote?.jobMinimumCents],
  )
  const bookEntry = (item: DraftItem) => priceBook.find((p) => p.id === item.priceBookItemId)
  const fillable = items.filter((item) => {
    const quantity = autoFillQuantity(bookEntry(item), rooms)
    return quantity !== null && quantity !== item.quantity
  }).length

  const openTape = items.filter(isUnfinished).map((i) => i.key)
  const shownTape = taped ?? openTape
  const line = items.find((i) => i.key === lineKey) ?? null

  // --- Settling lines -------------------------------------------------------
  function openLine(key: string, nextRun: typeof run) {
    // Beside the quote there is nothing to hide, so each piece peels as it is settled.
    setTaped(tablet ? null : openTape)
    setPeelOrder([])
    setLineKey(key)
    setRun(nextRun)
    setSheet('line')
  }

  function closeLine() {
    setSheet(null)
    setRun(null)
    if (tablet) return
    // Once the sheet is out of the way, so the tape can be seen coming off.
    window.setTimeout(() => {
      setPeelOrder(taped ?? [])
      setTaped(null)
    }, 240)
  }

  function lineDone() {
    const left = items.filter((i) => i.key !== lineKey && isUnfinished(i))
    if (!run || left.length === 0) return closeLine()
    setLineKey(left[0].key)
    // Counted from what is left, so it stays right if lines changed along the way.
    setRun({ current: run.current + 1, total: run.current + left.length })
  }

  /**
   * Confirming a price is how the price book fills itself in: the number is written back,
   * so the painter is never asked again.
   */
  function settleLine(change: { quantity: number; unitPriceCents: number; priceConfirmed: boolean }) {
    if (!line) return
    updateItems(
      items.map((i) =>
        i.key === line.key
          ? { ...i, quantity: change.quantity, unitPriceCents: change.unitPriceCents, isPriceUnconfirmed: false }
          : i,
      ),
    )
    if (change.priceConfirmed && line.priceBookItemId) {
      api
        .confirmPrice(line.priceBookItemId, change.unitPriceCents)
        .then(setPriceBook)
        .catch(() => {
          /* The line is still correct; the book just keeps its default for now. */
        })
    }
  }

  function removeLine() {
    if (!line) return
    const before = items
    const rest = items.filter((i) => i.key !== line.key)
    updateItems(rest)
    // Removing a line is one way of dealing with it, so a run carries on to the next.
    const next = run && rest.find(isUnfinished)
    if (run && next) {
      setLineKey(next.key)
      setRun({ current: run.current, total: run.current - 1 + rest.filter(isUnfinished).length })
    } else closeLine()
    toast(`${line.name} removed`, { label: 'Undo', run: () => updateItems(before) })
  }

  // --- Photos and the AI ----------------------------------------------------
  async function addPhotos(files: File[]) {
    if (files.length === 0) return
    setError(null)
    setUploading((n) => n + files.length)
    // Sequential rather than parallel: a phone on a weak connection handles one upload
    // far better than five, and the strip fills in visibly as each lands.
    for (const file of files) {
      try {
        const prepared = await prepareImage(file)
        const photo = await api.uploadPhoto(id, prepared.blob, prepared.width, prepared.height)
        setPhotos((current) => [...current, photo])
      } catch (e) {
        setError(messageFrom(e, 'Could not add that photo.'))
      } finally {
        setUploading((n) => n - 1)
      }
    }
  }

  async function removePhoto(photoId: string) {
    const removed = photos.find((p) => p.id === photoId)
    setPhotos((current) => current.filter((p) => p.id !== photoId))
    try {
      await api.deletePhoto(photoId)
    } catch (e) {
      // Only this one goes back: another photo may have finished uploading in the meantime.
      if (removed) setPhotos((current) => [...current, removed].sort((a, b) => a.sortOrder - b.sortOrder))
      setError(messageFrom(e, 'Could not delete that photo.'))
    }
  }

  async function findWork() {
    setReading(true)
    setError(null)
    try {
      // The job title is part of what the model reads, so it has to be there first.
      await queue.flush()
      setAnalysis(await api.analyzeQuote(id))
      setSheet('scope')
    } catch (e) {
      setError(messageFrom(e, 'The photos could not be read. Try again, or add the work by hand.'))
    } finally {
      setReading(false)
    }
  }

  /**
   * Turns accepted suggestions into lines. No quantity is ever inferred: the model may not
   * estimate area, so areas and lengths arrive empty and taped for the painter to set.
   */
  function acceptFindings(accepted: ScopeItem[]) {
    const next = [...items]
    for (const suggestion of accepted) {
      const entry = entryToAdd(suggestion, priceBook, next)
      if (entry) next.push(draftFromBook(entry, suggestion.label))
    }
    const added = next.length - items.length
    setSheet(null)
    if (added === 0) return
    updateItems(next)
    toast(`${plural(added, 'line')} added`, { label: 'Undo', run: () => updateItems(items) })
  }

  /**
   * Fans room sizes out across the quote. It overwrites quantities, so it is an explicit
   * button with an undo rather than something that happens whenever a room changes.
   */
  function fillFromRooms() {
    const before = items
    updateItems(items.map((item) => ({ ...item, quantity: autoFillQuantity(bookEntry(item), rooms) ?? item.quantity })))
    setSheet(null)
    toast(`${plural(fillable, 'line')} filled in`, { label: 'Undo', run: () => updateItems(before) })
  }

  // --- Sending --------------------------------------------------------------
  function openSend() {
    // Saved before the sheet offers a link, so a customer can never open older numbers.
    void queue.flush()
    setSheet('send')
  }

  function markSent(message: string) {
    if (quote?.status === 'draft') patchQuote({ status: 'sent' })
    setSheet(null)
    toast(message)
  }

  async function deleteQuote() {
    try {
      await api.deleteQuote(id)
      queue.discard()
      navigate('/quotes', { replace: true })
      toast('Quote deleted')
    } catch (e) {
      setSheet(null)
      setError(messageFrom(e, 'Could not delete this quote.'))
    }
  }

  if (loadError)
    return (
      <main className="pt-safe mx-auto min-h-dvh max-w-xl">
        <ErrorNote message={loadError} onRetry={() => void load()} />
        <div className="px-5">
          <ButtonLink to="/quotes">Back to quotes</ButtonLink>
        </div>
      </main>
    )
  if (!quote) return <LoadingBlock label="Opening quote" />

  const customer = [quote.customerName, quote.jobAddress].filter(Boolean).join(', ')
  const canRead = photos.length > 0 || (quote.title.trim() !== '' && quote.title !== UNTITLED)

  const photosAndRooms = (
    <>
      <JobPhotos
        photos={photos}
        uploading={uploading}
        reading={reading}
        compact={tablet && sheet !== null}
        onAdd={(files) => void addPhotos(files)}
        onRemove={(photoId) => void removePhoto(photoId)}
      />
      {!(tablet && sheet !== null) && (
        <div className="mt-5 space-y-5">
          {canRead && (
            <div className="px-5">
              <Button
                size={items.length === 0 ? 'lg' : 'md'}
                variant={items.length === 0 ? 'primary' : 'secondary'}
                className="w-full"
                onClick={() => void findWork()}
                busy={reading}
                disabled={uploading > 0}
              >
                {reading ? 'Reading the job' : items.length === 0 ? 'Find the work' : 'Check for missed prep'}
              </Button>
            </div>
          )}
          <RoomsSummary rooms={rooms} onOpen={() => setSheet('rooms')} />
        </div>
      )}
    </>
  )

  return (
    <CurrencyContext value={quote.currency}>
    <DockContext value={tablet ? dock : null}>
      <div className="tab:grid tab:grid-cols-[minmax(0,1fr)_22.5rem] xl:grid-cols-[minmax(0,1fr)_27rem]">
        <div className="flex min-h-dvh min-w-0 flex-col">
          <header className="pt-safe sticky top-0 z-20 bg-canvas">
            <div className="mx-auto flex w-full max-w-4xl items-center px-1.5 py-1 tab:px-3">
              <IconLink to="/quotes" label="Back to quotes">
                <BackIcon className="h-7 w-7" />
              </IconLink>
              <SaveNote state={saveState} />
              <IconButton label="Status and delete" onClick={() => setSheet('manage')}>
                <MoreIcon className="h-7 w-7" />
              </IconButton>
            </div>
          </header>

          <main className="mx-auto w-full max-w-4xl flex-1 pb-12 tab:px-3">
            <div className="px-5 pb-4 tab:pb-6">
              <TitleField value={quote.title} onChange={(title) => patchQuote({ title })} />
              <button
                type="button"
                onClick={() => setSheet('details')}
                className="-mx-2 mt-1 inline-flex min-h-11 max-w-full items-center gap-1 rounded-[4px] px-2 text-left text-[1.0625rem] active:bg-plaster"
              >
                <span className={customer ? '' : 'font-semibold underline underline-offset-4'}>
                  {customer || 'Add the customer'}
                </span>
                {customer && <ChevronIcon className="h-5 w-5 shrink-0" />}
              </button>
              {(quote.status === 'sent' || quote.status === 'accepted') && (
                <p className="mt-2 text-base font-medium">
                  {openTape.length > 0
                    ? 'Your customer has this link. It says you’re updating the quote until every line is finished.'
                    : 'Your customer has this link. Changes show up there right away.'}
                </p>
              )}
            </div>

            {saveState === 'error' && (
              <ErrorNote
                message="Your changes aren’t saved yet. Keep this page open."
                onRetry={() => void queue.flush()}
              />
            )}
            {error && <ErrorNote message={error} />}

            {!tablet && photosAndRooms}

            <section aria-label="Work" className="pt-6 tab:pt-0">
              {items.length === 0 && (
                <div className="px-5 pb-4">
                  <h2 className="sign text-[1.5625rem]">No work on this quote yet</h2>
                  <p className="mt-1.5 max-w-md text-[1.0625rem] text-body">
                    Let the photos suggest it, or add it yourself from your price book.
                  </p>
                </div>
              )}

              {CATEGORY_ORDER.map((category) => {
                const lines = items.filter((i) => i.category === category)
                if (lines.length === 0) return null
                const subtotal = lines.reduce((sum, i) => sum + lineTotalCents(i), 0)
                return (
                  <div key={category} className="mb-6">
                    <h2 className="flex items-baseline justify-between px-5 pb-2 text-[1.1875rem] font-bold">
                      {CATEGORY_LABEL[category]}
                      <span className="tabular">{formatCents(subtotal, quote.currency)}</span>
                    </h2>
                    <ul>
                      {lines.map((item) => (
                        <LineRow
                          key={item.key}
                          item={item}
                          taped={shownTape.includes(item.key)}
                          peelDelayMs={Math.max(0, peelOrder.indexOf(item.key)) * 150}
                          current={tablet && sheet === 'line' && item.key === lineKey}
                          onOpen={() => openLine(item.key, null)}
                        />
                      ))}
                    </ul>
                  </div>
                )
              })}

              <div className="px-5">
                <Button variant="secondary" className="w-full" onClick={() => setSheet('add')}>
                  <PlusIcon className="h-5 w-5" />
                  Add work
                </Button>
              </div>
            </section>
          </main>

          {items.length > 0 && (
            <TotalBar
              totalCents={totals.totalCents}
              detail={
                totals.minimumAdjustmentCents > 0
                  ? totals.taxCents > 0
                    ? 'Your job minimum, with tax'
                    : 'Your job minimum'
                  : totals.taxCents > 0
                    ? 'Total with tax'
                    : 'Total'
              }
              unfinished={shownTape.length}
              peelDelayMs={!tablet && taped === null ? peelOrder.length * 150 + 200 : 0}
              onFinish={() => openLine(openTape[0], { current: 1, total: openTape.length })}
              onSend={openSend}
            />
          )}
        </div>

        {tablet && (
          <aside
            aria-label="Photos and tools"
            className="pt-safe sticky top-0 flex h-dvh flex-col overflow-hidden border-l border-line"
          >
            <div className={sheet === null ? 'min-h-0 flex-1 overflow-y-auto pb-8' : 'shrink-0'}>
              {photosAndRooms}
            </div>
            <div ref={setDock} className={sheet === null ? 'hidden' : 'flex min-h-0 flex-1 flex-col'} />
          </aside>
        )}
      </div>

      <LineSheet
        item={line}
        open={sheet === 'line'}
        roomQuantity={line ? quantityFromRooms(bookEntry(line), rooms) : null}
        position={run}
        onClose={closeLine}
        onSettle={settleLine}
        onDone={lineDone}
        onRemove={removeLine}
      />
      <ScopeSheet
        analysis={analysis}
        open={sheet === 'scope'}
        priceBook={priceBook}
        items={items}
        onClose={() => setSheet(null)}
        onAccept={acceptFindings}
      />
      <AddWorkSheet
        open={sheet === 'add'}
        priceBook={priceBook}
        items={items}
        onClose={() => setSheet(null)}
        onPick={(entry) => updateItems([...items, draftFromBook(entry)])}
        onCustom={(name) => updateItems([...items, draftCustom(name)])}
      />
      <RoomsSheet
        open={sheet === 'rooms'}
        rooms={rooms}
        fillable={fillable}
        onClose={() => setSheet(null)}
        onChange={updateRooms}
        onApply={fillFromRooms}
      />
      <DetailsSheet open={sheet === 'details'} quote={quote} onClose={() => setSheet(null)} onPatch={patchQuote} />
      <SendSheet
        open={sheet === 'send'}
        quote={quote}
        totalCents={totals.totalCents}
        saveFailed={saveState === 'error'}
        onRetrySave={() => void queue.flush()}
        onClose={() => setSheet(null)}
        onSent={markSent}
      />
      <ManageSheet
        open={sheet === 'manage'}
        quote={quote}
        onClose={() => setSheet(null)}
        onStatus={(status) => {
          patchQuote({ status })
          setSheet(null)
        }}
        onDelete={() => void deleteQuote()}
      />
    </DockContext>
    </CurrencyContext>
  )
}

/* --------------------------------------------------------------------------- */

const SAVE_TEXT: Record<SaveState, string> = {
  saved: 'Saved',
  pending: 'Saving',
  saving: 'Saving',
  error: 'Not saved',
}

function SaveNote({ state }: { state: SaveState }) {
  return (
    <span
      className={`ml-auto pr-1 text-[0.9375rem] font-semibold ${state === 'error' ? 'text-alert' : ''}`}
    >
      {SAVE_TEXT[state]}
    </span>
  )
}

/** The job title, edited where it stands. It grows with its text instead of scrolling. */
function TitleField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const ref = useRef<HTMLTextAreaElement>(null)

  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const fit = () => {
      el.style.height = '0'
      el.style.height = `${el.scrollHeight}px`
    }
    fit()
    // The line breaks move when the web font arrives and when the phone is turned.
    void document.fonts.ready.then(fit)
    window.addEventListener('resize', fit)
    return () => window.removeEventListener('resize', fit)
  }, [value])

  return (
    <textarea
      ref={ref}
      rows={1}
      aria-label="Job title"
      placeholder="Name this job"
      value={value === UNTITLED ? '' : value}
      onChange={(e) => onChange(e.target.value.replace(/\n/g, ' '))}
      onBlur={() => value.trim() === '' && onChange(UNTITLED)}
      onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
      className="sign -mx-2 block w-[calc(100%+1rem)] resize-none overflow-hidden rounded-[4px] bg-transparent px-2 py-1 text-[2rem] placeholder:text-mute focus:bg-plaster focus:outline-none tab:text-[2.5rem]"
    />
  )
}

function LineRow({
  item,
  taped,
  peelDelayMs,
  current,
  onOpen,
}: {
  item: DraftItem
  taped: boolean
  peelDelayMs: number
  /** Being settled in the panel beside the list. */
  current: boolean
  onOpen: () => void
}) {
  const ref = useRef<HTMLLIElement>(null)
  useEffect(() => {
    if (current) ref.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [current])

  const issues = lineIssues(item)
  const unit = UNIT_LABEL[item.unitType]
  const money = useMoney()
  const rate = money(item.unitPriceCents)
  const amount = issues.quantity ? 'How much?' : issues.price && item.unitPriceCents === 0 ? 'Set price' : money(lineTotalCents(item))
  const detail = issues.quantity
    ? `${rate} per ${unit || 'job'}`
    : item.unitType === 'flat'
      ? item.description
      : `${item.quantity.toLocaleString('en-US')} ${unit} at ${rate}`

  return (
    <li ref={ref} className="scroll-mt-20 scroll-mb-44 border-t border-line">
      <button
        type="button"
        onClick={onOpen}
        aria-current={current || undefined}
        className={`flex w-full items-center gap-3 px-5 py-3 text-left transition-colors active:bg-plaster ${
          current ? 'bg-plaster' : ''
        }`}
      >
        <span className="min-w-0 flex-1">
          <span className="block text-[1.0625rem] font-semibold">{item.name}</span>
          {detail && <span className="tabular mt-0.5 block text-[0.9375rem] text-body">{detail}</span>}
        </span>
        <span className="tabular relative -mr-2.5 flex min-h-10 min-w-26 shrink-0 items-center justify-end px-2.5 text-[1.1875rem] font-bold">
          {amount}
          <Tape on={taped} delayMs={peelDelayMs} durationMs={380}>
            <span className="ml-auto px-2.5">{amount}</span>
          </Tape>
        </span>
        {taped && <span className="sr-only">Not finished</span>}
      </button>
    </li>
  )
}

/**
 * The running total and the one next step. While anything is unfinished a strip of tape
 * runs across it and the button works through the list; when the last piece comes off, the
 * strip goes too and the same button sends the quote.
 */
function TotalBar({
  totalCents,
  detail,
  unfinished,
  peelDelayMs,
  onFinish,
  onSend,
}: {
  totalCents: number
  detail: string
  unfinished: number
  peelDelayMs: number
  onFinish: () => void
  onSend: () => void
}) {
  const money = useMoney()
  const shown = useCountUp(totalCents)
  const ready = unfinished === 0
  // Remembered so the strip does not read "0 lines" while it peels away.
  const [lastCount, setLastCount] = useState(unfinished)
  if (unfinished > 0 && unfinished !== lastCount) setLastCount(unfinished)

  return (
    <footer className="sticky bottom-0 z-10 border-t-2 border-ink bg-canvas">
      <div className="absolute inset-x-0 -top-[18px] h-9 overflow-x-clip">
        <div className="absolute inset-y-0 -inset-x-2 -rotate-[0.9deg] tab:-rotate-[0.5deg]">
          <Tape on={!ready} delayMs={peelDelayMs} durationMs={620}>
            <span className="mx-auto w-full max-w-4xl px-7 text-base font-semibold tab:px-10">
              {plural(lastCount, 'line')} to finish
            </span>
          </Tape>
        </div>
      </div>
      <div className="pb-safe mx-auto flex max-w-4xl flex-col gap-3 px-5 pt-6 tab:px-8 lg:flex-row lg:items-center lg:justify-between lg:gap-8">
        <p className="flex items-baseline justify-between gap-6">
          <span className="text-base">{detail}</span>
          <span className="sign tabular text-[2.375rem]" aria-hidden="true">
            {money(shown)}
          </span>
          <span className="sr-only">{money(totalCents)}</span>
        </p>
        <Button
          size="lg"
          variant={ready ? 'primary' : 'tape'}
          className="w-full duration-500 lg:w-72"
          onClick={ready ? onSend : onFinish}
        >
          {ready ? 'Send quote' : `Finish ${plural(unfinished, 'line')}`}
        </Button>
      </div>
    </footer>
  )
}
