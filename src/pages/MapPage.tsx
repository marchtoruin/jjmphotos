import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useReducedMotion } from 'motion/react'
import { Compass, Edit3, ExternalLink, MapPin as MapPinIcon, Navigation } from 'lucide-react'
import { Lightbox } from '../components/Lightbox'
import { MapEditorDrawer } from '../components/MapEditorDrawer'
import { MapStage } from '../components/MapStage'
import initialPins from '../data/mapPins.json'
import type { MapPin } from '../data/mapTypes'
import { getPhotoById, type Photograph } from '../data/photography'

const GlobeStage = lazy(() => import('../components/GlobeStage'))

const FIXTURE_SEED_PINS: MapPin[] = [
  {
    id: 'fixture-seed-1',
    title: 'Fixture Seed Location',
    location: 'Discovery Bay, Washington',
    lat: 48.0,
    lng: -122.8,
    date: 'Nov 2026',
    lens: null,
    note: 'Initial fixture test pin for automated QA.',
    photoId: null,
    frameTitle: null,
    isFerry: false,
  },
]

export function MapPage() {
  const isFixture = useMemo(() => {
    return typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('fixture')
  }, [])

  const [pins, setPins] = useState<MapPin[]>(() => {
    if (typeof window !== 'undefined' && import.meta.env.DEV) {
      const searchParams = new URLSearchParams(window.location.search)
      const isFix = searchParams.has('fixture')
      const storageKey = isFix ? 'jjm_map_pins_fixture' : 'jjm_map_pins_draft'
      const saved = localStorage.getItem(storageKey)
      if (saved) {
        try {
          const parsed = JSON.parse(saved)
          if (Array.isArray(parsed) && parsed.length > 0) return parsed
        } catch {}
      }
      if (isFix) {
        return FIXTURE_SEED_PINS
      }
    }
    return initialPins as MapPin[]
  })
  const [activePinId, setActivePinId] = useState<string>(pins[0]?.id || '')
  const [lightboxFrame, setLightboxFrame] = useState<{ photo: Photograph; previewSrc: string } | null>(null)
  const [isLightboxOpen, setIsLightboxOpen] = useState(false)
  const [showGlobe, setShowGlobe] = useState(false)
  const [isEditMode, setIsEditMode] = useState(false)
  const [showEditorDrawer, setShowEditorDrawer] = useState(false)

  const reduceMotion = useReducedMotion()
  const frameButtonRef = useRef<HTMLButtonElement>(null)
  const listContainerRef = useRef<HTMLDivElement>(null)
  const detailCardRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (import.meta.env.DEV && typeof window !== 'undefined') {
      const isFix = new URLSearchParams(window.location.search).has('fixture')
      const storageKey = isFix ? 'jjm_map_pins_fixture' : 'jjm_map_pins_draft'
      localStorage.setItem(storageKey, JSON.stringify(pins))
    }
  }, [pins])

  const activePin = useMemo(() => {
    return pins.find((p) => p.id === activePinId) || pins[0] || null
  }, [pins, activePinId])

  const activeIndex = useMemo(() => {
    return pins.findIndex((p) => p.id === activePinId)
  }, [pins, activePinId])

  const attachedPhotograph = useMemo(() => {
    if (!activePin?.photoId) return null
    return getPhotoById(activePin.photoId) || null
  }, [activePin])

  const handleSelectPin = useCallback((id: string) => {
    setActivePinId(id)
  }, [])

  const handleSelectFromMap = useCallback(
    (id: string) => {
      setActivePinId(id)
      if (typeof window !== 'undefined' && window.innerWidth < 768) {
        detailCardRef.current?.scrollIntoView({
          behavior: reduceMotion ? 'auto' : 'smooth',
          block: 'nearest',
        })
      }
    },
    [reduceMotion],
  )

  const handleOpenLightbox = () => {
    if (attachedPhotograph) {
      setLightboxFrame({
        photo: attachedPhotograph,
        previewSrc: frameButtonRef.current?.querySelector('img')?.currentSrc || attachedPhotograph.src,
      })
      setIsLightboxOpen(true)
    }
  }

  const handleCloseLightbox = () => {
    setIsLightboxOpen(false)
  }

  const handleLightboxExited = () => {
    setLightboxFrame(null)
    frameButtonRef.current?.focus({ preventScroll: true })
  }

  // Pin editing handlers (local dev only)
  const handleUpdatePin = (updated: MapPin) => {
    setPins((prev) => prev.map((p) => (p.id === updated.id ? updated : p)))
  }

  const handlePinMove = (id: string, lat: number, lng: number) => {
    setPins((prev) => prev.map((p) => (p.id === id ? { ...p, lat, lng } : p)))
  }

  const handleAddPin = (newPin: MapPin) => {
    setPins((prev) => [...prev, newPin])
    setActivePinId(newPin.id)
  }

  const handleDeletePin = (id: string) => {
    setPins((prev) => prev.filter((p) => p.id !== id))
    if (activePinId === id && pins.length > 1) {
      const remaining = pins.filter((p) => p.id !== id)
      setActivePinId(remaining[0].id)
    }
  }

  const handleResetDefaults = () => {
    if (typeof window !== 'undefined') {
      const isFix = new URLSearchParams(window.location.search).has('fixture')
      const storageKey = isFix ? 'jjm_map_pins_fixture' : 'jjm_map_pins_draft'
      localStorage.removeItem(storageKey)
      if (isFix) {
        setPins(FIXTURE_SEED_PINS)
        setActivePinId(FIXTURE_SEED_PINS[0].id)
        return
      }
    }
    setPins(initialPins as MapPin[])
    setActivePinId((initialPins as MapPin[])[0]?.id || '')
  }

  // Keyboard navigation on list (ArrowUp / ArrowDown)
  const handleKeyDown = (e: React.KeyboardEvent, index: number) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      const nextIndex = (index + 1) % pins.length
      setActivePinId(pins[nextIndex].id)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      const prevIndex = (index - 1 + pins.length) % pins.length
      setActivePinId(pins[prevIndex].id)
    }
  }

  // Scroll active list item into view if necessary
  useEffect(() => {
    const activeEl = listContainerRef.current?.querySelector(`[data-pin-id="${activePinId}"]`)
    if (activeEl) {
      activeEl.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'nearest' })
    }
  }, [activePinId, reduceMotion])

  const isDev = import.meta.env.DEV

  return (
    <div className="relative min-h-[calc(100vh-4rem)] pt-16">
      <div className="flex flex-col md:flex-row">
        {/* Map Stage: Top on Mobile, Left 58vw on Desktop */}
        <section
          className="relative h-[46vh] w-full border-b border-white/12 md:sticky md:top-16 md:h-[calc(100vh-4rem)] md:w-[58vw] md:border-b-0 md:border-r"
          aria-label="Photographic location map"
        >
          {showGlobe && !isEditMode ? (
            <Suspense fallback={<p role="status" className="p-6 text-sm text-mist">Loading globe</p>}>
              <GlobeStage
                pins={pins}
                activePinId={activePinId}
                onSelectPin={handleSelectFromMap}
                reduceMotion={reduceMotion}
              />
            </Suspense>
          ) : (
            <MapStage
              pins={pins}
              activePinId={activePinId}
              onSelectPin={handleSelectFromMap}
              isEditMode={isEditMode}
              onPinMove={handlePinMove}
              reduceMotion={reduceMotion}
            />
          )}
          <div className="absolute right-4 top-4 z-[400] flex gap-1 bg-void/90 p-1" role="group" aria-label="Map view">
            {[false, true].map((globeView) => (
              <button
                key={String(globeView)}
                type="button"
                aria-pressed={showGlobe === globeView}
                disabled={isEditMode && globeView}
                onClick={() => setShowGlobe(globeView)}
                className="px-3 py-2 text-xs text-mist aria-pressed:bg-ember aria-pressed:text-void disabled:opacity-40"
              >
                {globeView ? 'Globe' : 'Map'}
              </button>
            ))}
          </div>

          {/* Dev-only Owner Controls in Map Corner */}
          {isDev && (
            <div className="absolute top-16 right-4 z-[400] flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setShowGlobe(false)
                  setIsEditMode(!isEditMode)
                  setShowEditorDrawer(!isEditMode)
                }}
                className={`flex items-center gap-1.5 border px-3 py-1.5 text-xs font-mono tracking-wider transition-colors shadow-lg ${
                  isEditMode
                    ? 'border-ember bg-ember text-stone'
                    : 'border-white/20 bg-void/90 text-mist hover:text-stone'
                }`}
                aria-label="Toggle owner edit mode"
              >
                <Edit3 size={13} />
                <span>{isEditMode ? 'EDITING ACTIVE' : 'OWNER EDIT'}</span>
              </button>
            </div>
          )}
        </section>

        {/* List & Detail Rail: Bottom on Mobile, Right 42vw on Desktop */}
        <section
          className="w-full bg-void/60 backdrop-blur-md md:w-[42vw] md:min-h-[calc(100vh-4rem)]"
          aria-label="Location index and details"
        >
          <div className="p-5 md:p-8">
            {/* Header / Eyebrow */}
            <div className="flex items-center justify-between border-b border-white/8 pb-4">
              <div>
                <span className="eyebrow">
                  PLATE: {String(activeIndex + 1).padStart(2, '0')} / {String(pins.length).padStart(2, '0')} LOCATIONS
                </span>
                <h1 className="font-serif text-xl tracking-tight text-stone md:text-2xl">
                  Photographic Map
                </h1>
              </div>
              <div className="flex items-center gap-1 text-xs text-mist">
                <Compass size={14} className="text-ember" />
                <span className="font-mono">Worldwide</span>
              </div>
            </div>

            {/* Active Pin Detail Card */}
            {activePin && (
              <div ref={detailCardRef} className="mt-6 border border-white/10 bg-field p-5 shadow-xl transition-all">
                {/* Eyebrow & Coordinates */}
                <div className="flex flex-wrap items-center justify-between gap-2 text-[0.68rem] tracking-[0.18em] uppercase text-mist">
                  <span className="font-mono">
                    {Math.abs(activePin.lat).toFixed(5)}° {activePin.lat < 0 ? 'S' : 'N'}, {Math.abs(activePin.lng).toFixed(5)}° {activePin.lng < 0 ? 'W' : 'E'}
                  </span>
                  <span>{activePin.date}</span>
                </div>

                {/* Title */}
                <h2 className="mt-2 font-serif text-2xl text-stone">
                  {activePin.title}
                </h2>
                <p className="text-xs text-mist">{activePin.location}</p>

                {/* Attached Frame Container or "Frame Coming" fallback */}
                <div className="mt-4">
                  {attachedPhotograph ? (
                    <button
                      ref={frameButtonRef}
                      type="button"
                      onClick={handleOpenLightbox}
                      className="group relative block w-full overflow-hidden border border-white/15 bg-void text-left transition-all hover:border-stone"
                      aria-label={`Open photo viewer for ${attachedPhotograph.title}`}
                    >
                      <div className="relative w-full overflow-hidden md:aspect-[3/2]">
                        <img
                          src={attachedPhotograph.src}
                          srcSet={attachedPhotograph.srcSet}
                          sizes="(min-width: 768px) calc(42vw - 108px), calc(100vw - 84px)"
                          alt={attachedPhotograph.alt || attachedPhotograph.title}
                          width={attachedPhotograph.width}
                          height={attachedPhotograph.height}
                          className="block h-auto w-full md:h-full md:object-cover md:transition-transform md:duration-500 md:group-hover:scale-105"
                          loading="lazy"
                        />
                        <div className="absolute inset-0 bg-void/20 transition-opacity group-hover:opacity-0" />
                        <div className="absolute bottom-2.5 right-2.5 flex items-center gap-1 bg-void/80 px-2 py-1 text-[0.65rem] tracking-wider uppercase text-stone backdrop-blur-sm">
                          <ExternalLink size={12} />
                          <span>View Frame</span>
                        </div>
                      </div>
                      <div className="border-t border-white/8 p-3">
                        <p className="font-serif text-sm text-stone">{attachedPhotograph.title}</p>
                        {attachedPhotograph.caption && (
                          <p className="mt-0.5 text-xs text-mist">{attachedPhotograph.caption}</p>
                        )}
                      </div>
                    </button>
                  ) : (
                    <div
                      className="flex aspect-[3/2] w-full flex-col items-center justify-center border border-dashed border-white/15 bg-void/40 p-6 text-center"
                      role="img"
                      aria-label="Photograph pending selection"
                    >
                      <MapPinIcon size={24} className="text-mist/40" />
                      <span className="mt-2 font-mono text-xs tracking-[0.2em] uppercase text-mist">
                        [ FRAME COMING ]
                      </span>
                      {activePin.frameTitle && (
                        <p className="mt-1 text-xs text-mist/70 italic">
                          Selected: {activePin.frameTitle}
                        </p>
                      )}
                    </div>
                  )}
                </div>

                {/* Lens Spec (Only when supported by metadata) */}
                {activePin.lens && (
                  <div className="mt-3 flex items-center gap-2 border-t border-white/6 pt-3 text-xs">
                    <span className="uppercase tracking-wider text-mist">Lens:</span>
                    <span className="font-mono text-stone">{activePin.lens}</span>
                  </div>
                )}

                {/* Field Note */}
                {activePin.note && (
                  <div className="mt-3 border-t border-white/6 pt-3">
                    <p className="text-sm leading-relaxed text-mist/90">
                      {activePin.note}
                    </p>
                  </div>
                )}
              </div>
            )}

            {/* Complete Pin Collection List */}
            <div className="mt-8">
              <h3 className="eyebrow text-mist/80 mb-3">All Seed Locations</h3>
              <div ref={listContainerRef} className="space-y-1.5" role="listbox" aria-label="Seed locations list">
                {pins.map((pin, index) => {
                  const isActive = pin.id === activePinId
                  const hasFrame = Boolean(pin.photoId)

                  return (
                    <button
                      key={pin.id}
                      data-pin-id={pin.id}
                      type="button"
                      role="option"
                      aria-selected={isActive}
                      onClick={() => handleSelectPin(pin.id)}
                      onKeyDown={(e) => handleKeyDown(e, index)}
                      className={`group flex w-full items-center justify-between border px-4 py-3 text-left transition-all ${
                        isActive
                          ? 'border-ember bg-field text-stone shadow-md'
                          : 'border-white/6 bg-void/30 text-mist hover:border-white/15 hover:bg-field/50 hover:text-stone'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <span className="font-mono text-xs text-mist/60 group-hover:text-mist">
                          {String(index + 1).padStart(2, '0')}
                        </span>
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-medium text-stone text-sm">{pin.title}</span>
                            {pin.isFerry && (
                              <span className="rounded bg-ember/20 px-1.5 py-0.5 text-[0.6rem] uppercase tracking-wider text-stone">
                                Ferry
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-mist/80">{pin.location}</p>
                        </div>
                      </div>

                      <div className="flex items-center gap-3">
                        <span className="hidden font-mono text-[0.65rem] text-mist/60 sm:inline">
                          {pin.date}
                        </span>
                        <span
                          className={`rounded px-1.5 py-0.5 text-[0.62rem] uppercase tracking-wider ${
                            hasFrame
                              ? 'bg-stone/15 text-stone'
                              : 'bg-white/5 text-mist/70'
                          }`}
                        >
                          {hasFrame ? 'Frame' : 'Coming'}
                        </span>
                        <Navigation
                          size={13}
                          className={`transition-transform ${
                            isActive ? 'text-ember rotate-45' : 'text-mist/40 group-hover:text-mist'
                          }`}
                        />
                      </div>
                    </button>
                  )
                })}
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* Dev-Only Owner Editor Drawer (gated by import.meta.env.DEV) */}
      {isDev && showEditorDrawer && (
        <aside
          className="fixed inset-x-0 bottom-0 z-[60] h-[52vh] w-full border-t border-white/10 md:inset-y-0 md:left-auto md:right-0 md:top-0 md:h-full md:w-full md:max-w-md md:border-t-0 md:pt-16"
          aria-label="Local Map Pin Editor"
        >
          <MapEditorDrawer
            pins={pins}
            activePin={activePin}
            isFixture={isFixture}
            onUpdatePin={handleUpdatePin}
            onAddPin={handleAddPin}
            onDeletePin={handleDeletePin}
            onResetDefaults={handleResetDefaults}
            onClose={() => {
              setShowEditorDrawer(false)
              setIsEditMode(false)
            }}
          />
        </aside>
      )}

      {/* Lightbox Modal */}
      <Lightbox
        photos={lightboxFrame ? [lightboxFrame.photo] : []}
        activeIndex={isLightboxOpen && lightboxFrame ? 0 : null}
        sharedPhotoId={lightboxFrame?.photo.id || null}
        previewSrc={lightboxFrame?.previewSrc || null}
        onClose={handleCloseLightbox}
        onChange={() => {}}
        onExited={handleLightboxExited}
      />
    </div>
  )
}
