import { useRef, useState } from 'react'
import type { QuotePhoto } from '../../shared/types'
import { photoUrl } from '../lib/api'
import { Button, CameraIcon, LibraryIcon, Sheet, Spinner, TrashIcon } from './ui'

/**
 * Job photos.
 *
 * Camera and photo library are separate buttons on purpose. A file input with `capture`
 * opens the camera and nothing else on most phones, which strands a painter who already
 * took the photos on the walk-through.
 */
export function JobPhotos({
  photos,
  uploading,
  reading,
  compact,
  onAdd,
  onRemove,
}: {
  photos: QuotePhoto[]
  uploading: number
  reading: boolean
  /** A thin strip, so the job stays in view while something else needs the panel. */
  compact: boolean
  onAdd: (files: File[]) => void
  onRemove: (id: string) => void
}) {
  const camera = useRef<HTMLInputElement>(null)
  const library = useRef<HTMLInputElement>(null)
  const [viewing, setViewing] = useState<string | null>(null)
  const empty = photos.length === 0 && uploading === 0
  const strip = compact ? 'h-24' : 'h-36'
  // On a short screen the number pad needs the strip's room more than the painter needs it.
  const yieldRoom = compact ? '[@media(max-height:44rem)]:hidden' : ''

  const input = (ref: typeof camera, capture: boolean) => (
    <input
      ref={ref}
      type="file"
      accept="image/*"
      capture={capture ? 'environment' : undefined}
      multiple={!capture}
      className="hidden"
      aria-hidden="true"
      tabIndex={-1}
      onChange={(e) => {
        onAdd(Array.from(e.target.files ?? []))
        // Reset so choosing the same file twice still fires a change event.
        e.target.value = ''
      }}
    />
  )

  return (
    <section aria-label="Job photos">
      {input(camera, true)}
      {input(library, false)}

      {empty && compact ? null : empty ? (
        <button
          type="button"
          onClick={() => camera.current?.click()}
          className="flex h-60 w-full flex-col items-start justify-end bg-plaster p-5 text-left active:bg-plaster-pressed"
        >
          <CameraIcon className="mb-auto h-14 w-14" />
          <span className="sign text-[1.75rem]">Photograph the job</span>
          <span className="mt-1.5 max-w-xs text-base text-body">
            Walls, ceiling and trim, then anything stained, split or peeling.
          </span>
        </button>
      ) : (
        <div className={`relative ${yieldRoom}`}>
          <ul className={`flex gap-[3px] overflow-x-auto [scrollbar-width:none] ${compact ? '' : 'tab:grid tab:grid-cols-3 tab:overflow-visible'}`} aria-busy={reading}>
            {photos.map((photo, i) => (
              <li key={photo.id} className={`shrink-0 ${i === 0 ? 'tab:col-span-3' : ''}`}>
                <button
                  type="button"
                  onClick={() => setViewing(photo.id)}
                  aria-label={`Open job photo ${i + 1} of ${photos.length}`}
                  className="block w-full focus-visible:-outline-offset-4 focus-visible:outline-canvas"
                >
                  <img
                    src={photoUrl(photo.id)}
                    alt=""
                    className={`${strip} bg-plaster object-cover ${
                      compact
                        ? 'w-32'
                        : i === 0
                          ? 'w-48 tab:h-60 tab:w-full'
                          : 'w-28 tab:h-28 tab:w-full'
                    }`}
                  />
                </button>
              </li>
            ))}
            {Array.from({ length: uploading }, (_, i) => (
              <li key={`pending-${i}`} className={`flex ${strip} w-28 shrink-0 items-center justify-center bg-plaster ${compact ? '' : 'tab:h-28 tab:w-full'}`}>
                <Spinner className="h-6 w-6" />
              </li>
            ))}
          </ul>
          {reading && <div className="roller" />}
        </div>
      )}

      <div className={`mt-2.5 grid grid-cols-2 gap-2.5 px-5 ${compact ? 'hidden' : ''}`}>
        <Button variant="secondary" className="!px-3 whitespace-nowrap" onClick={() => camera.current?.click()}>
          <CameraIcon className="h-5 w-5" />
          Take photo
        </Button>
        <Button variant="secondary" className="!px-3 whitespace-nowrap" onClick={() => library.current?.click()}>
          <LibraryIcon className="h-5 w-5" />
          Choose
        </Button>
      </div>

      <Sheet
        modal
        open={viewing !== null}
        onClose={() => setViewing(null)}
        title="Job photo"
        footer={
          <Button
            variant="danger"
            className="w-full"
            onClick={() => {
              if (viewing) onRemove(viewing)
              setViewing(null)
            }}
          >
            <TrashIcon className="h-5 w-5" />
            Delete photo
          </Button>
        }
      >
        {viewing && (
          <img src={photoUrl(viewing)} alt="Job photo" className="max-h-[60dvh] tab:max-h-[70dvh] w-full bg-plaster object-contain" />
        )}
      </Sheet>
    </section>
  )
}
