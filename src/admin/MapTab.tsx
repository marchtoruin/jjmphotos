import { useRef, useState } from 'react'
import { Image as ImageIcon, MapPin as MapPinIcon, Plus, Trash2, Upload } from 'lucide-react'
import { MapStage } from '../components/MapStage'
import type { MapPin } from '../data/mapTypes'
import { photographs } from '../data/photography'
import type { PhotoMetadata, QueuedUploadFile } from './types'

interface MapTabProps {
  pins: MapPin[]
  onUpdatePins: (pins: MapPin[]) => void
  metadata: PhotoMetadata
  onUpdateMetadata: (metadata: PhotoMetadata) => void
  onQueueFileUpload: (file: QueuedUploadFile) => void
}

export function MapTab({
  pins,
  onUpdatePins,
  metadata,
  onUpdateMetadata,
  onQueueFileUpload,
}: MapTabProps) {
  const [activePinId, setActivePinId] = useState<string>(pins[0]?.id || '')
  const fileInputRef = useRef<HTMLInputElement>(null)

  const activePin = pins.find((p) => p.id === activePinId) || pins[0] || null

  const handleSelectPin = (id: string) => {
    setActivePinId(id)
  }

  const handlePinMove = (id: string, lat: number, lng: number) => {
    onUpdatePins(
      pins.map((p) => (p.id === id ? { ...p, lat, lng } : p)),
    )
  }

  const handleMapClick = (lat: number, lng: number) => {
    // If active pin exists and user clicked, either move or create
    const newId = `pin-${Math.random().toString(36).substring(2, 10)}`
    const newPin: MapPin = {
      id: newId,
      title: 'New Location',
      location: 'Washington State',
      lat,
      lng,
      date: new Date().toLocaleDateString('en-US', { month: 'short', year: 'numeric' }),
      lens: '50mm f/1.8',
      filmStock: 'Portra 400',
      note: 'Added via Studio Admin map editor.',
      photoId: null,
      frameTitle: null,
      isFerry: false,
    }
    onUpdatePins([...pins, newPin])
    setActivePinId(newId)
  }

  const handleAddPin = () => {
    const newId = `pin-${Math.random().toString(36).substring(2, 10)}`
    const newPin: MapPin = {
      id: newId,
      title: 'New Waypoint',
      location: 'Puget Sound, Washington',
      lat: 47.75,
      lng: -122.35,
      date: 'Nov 2026',
      lens: null,
      filmStock: null,
      note: 'Waypoint note.',
      photoId: null,
      frameTitle: null,
      isFerry: false,
    }
    onUpdatePins([...pins, newPin])
    setActivePinId(newId)
  }

  const handleDeletePin = (id: string) => {
    if (pins.length <= 1) return
    const nextPins = pins.filter((p) => p.id !== id)
    onUpdatePins(nextPins)
    setActivePinId(nextPins[0]?.id || '')
  }

  const handleFieldChange = <K extends keyof MapPin>(field: K, value: MapPin[K]) => {
    if (!activePin) return
    onUpdatePins(
      pins.map((p) => (p.id === activePin.id ? { ...p, [field]: value } : p)),
    )
  }

  // Handle local image file upload for best-frame slot
  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file || !activePin) return

    const reader = new FileReader()
    reader.onload = () => {
      const base64Data = (reader.result as string).split(',')[1] || ''
      const previewUrl = reader.result as string
      const sanitizedFilename = file.name.replace(/[^a-zA-Z0-9._-]/g, '_')
      const targetPath = `photos/originals/Memory Lane Map/${sanitizedFilename}`
      const photoId = `map-${sanitizedFilename.replace(/\.[^.]+$/, '').toLowerCase()}`

      onQueueFileUpload({
        name: sanitizedFilename,
        path: targetPath,
        previewUrl,
        contentBase64: base64Data,
      })

      // Update metadata.json entry
      const nextMetadata: PhotoMetadata = {
        ...metadata,
        photos: {
          ...metadata.photos,
          [sanitizedFilename]: {
            id: photoId,
            title: activePin.title,
            description: activePin.note || activePin.title,
            location: activePin.location,
          },
        },
      }
      onUpdateMetadata(nextMetadata)

      // Attach to pin
      handleFieldChange('photoId', photoId)
      handleFieldChange('frameTitle', activePin.title)
    }
    reader.readAsDataURL(file)
  }

  // Find currently attached photograph object for preview
  const attachedPhoto = activePin?.photoId
    ? photographs.find((p) => p.id === activePin.photoId)
    : null

  return (
    <div className="flex h-[calc(100vh-3.5rem)] flex-col md:flex-row">
      {/* Basemap container */}
      <div className="relative h-[42vh] w-full flex-1 md:h-full">
        <MapStage
          pins={pins}
          activePinId={activePinId}
          onSelectPin={handleSelectPin}
          isEditMode={true}
          onPinMove={handlePinMove}
          onMapClick={handleMapClick}
        />
        <div className="pointer-events-none absolute bottom-4 left-4 z-20 hidden border border-white/10 bg-void/85 px-3 py-1.5 font-mono text-[0.7rem] text-stone backdrop-blur md:block">
          Click map to drop pin · Drag pin to recalculate coordinates
        </div>
      </div>

      {/* Editor Drawer */}
      <aside
        className="h-[58vh] w-full overflow-y-auto border-t border-white/10 bg-void p-5 md:h-full md:w-[420px] md:border-l md:border-t-0"
        aria-label="Pin Studio Editor"
      >
        <div className="mb-4 flex items-center justify-between border-b border-white/10 pb-3">
          <div className="flex items-center gap-2">
            <MapPinIcon size={16} className="text-ember" />
            <span className="font-mono text-xs uppercase tracking-wider text-stone">
              Pin Editor ({pins.length})
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleAddPin}
              className="flex min-h-[44px] items-center gap-1 border border-white/10 bg-field px-2.5 py-1 text-xs uppercase tracking-wider text-stone transition-colors hover:border-stone/40"
              aria-label="Add new pin"
            >
              <Plus size={13} />
              <span className="hidden sm:inline">Add</span>
            </button>
            {activePin && (
              <button
                type="button"
                onClick={() => handleDeletePin(activePin.id)}
                disabled={pins.length <= 1}
                className="flex min-h-[44px] items-center gap-1 border border-white/10 bg-field px-2.5 py-1 text-xs uppercase tracking-wider text-red-400 transition-colors hover:border-red-400/40 disabled:opacity-30"
                aria-label="Delete active pin"
              >
                <Trash2 size={13} />
              </button>
            )}
          </div>
        </div>

        {activePin ? (
          <div className="space-y-4">
            {/* Coordinates */}
            <div className="grid grid-cols-2 gap-2 border border-white/5 bg-field p-2.5">
              <div>
                <label className="block font-mono text-[0.65rem] uppercase text-mist">
                  Latitude
                </label>
                <input
                  type="number"
                  step="0.00001"
                  value={activePin.lat}
                  onChange={(e) => handleFieldChange('lat', parseFloat(e.target.value) || 0)}
                  className="w-full border-b border-white/10 bg-transparent py-1 font-mono text-xs text-stone focus:border-stone focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-mono text-[0.65rem] uppercase text-mist">
                  Longitude
                </label>
                <input
                  type="number"
                  step="0.00001"
                  value={activePin.lng}
                  onChange={(e) => handleFieldChange('lng', parseFloat(e.target.value) || 0)}
                  className="w-full border-b border-white/10 bg-transparent py-1 font-mono text-xs text-stone focus:border-stone focus:outline-none"
                />
              </div>
            </div>

            {/* Title & Location */}
            <div>
              <label className="mb-1 block text-[0.7rem] uppercase tracking-wider text-mist">
                Pin Title
              </label>
              <input
                type="text"
                value={activePin.title}
                onChange={(e) => handleFieldChange('title', e.target.value)}
                className="w-full border border-white/10 bg-field px-3 py-2 text-xs text-stone focus:border-stone/40 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-[0.7rem] uppercase tracking-wider text-mist">
                Location Subtitle
              </label>
              <input
                type="text"
                value={activePin.location}
                onChange={(e) => handleFieldChange('location', e.target.value)}
                className="w-full border border-white/10 bg-field px-3 py-2 text-xs text-stone focus:border-stone/40 focus:outline-none"
              />
            </div>

            {/* Date & Lens & Film Stock */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-[0.7rem] uppercase tracking-wider text-mist">
                  Date
                </label>
                <input
                  type="text"
                  value={activePin.date}
                  onChange={(e) => handleFieldChange('date', e.target.value)}
                  placeholder="e.g. Oct 2026"
                  className="w-full border border-white/10 bg-field px-3 py-2 text-xs text-stone focus:border-stone/40 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-[0.7rem] uppercase tracking-wider text-mist">
                  Lens Spec
                </label>
                <input
                  type="text"
                  value={activePin.lens || ''}
                  onChange={(e) => handleFieldChange('lens', e.target.value || null)}
                  placeholder="e.g. 70mm f/2.8"
                  className="w-full border border-white/10 bg-field px-3 py-2 text-xs text-stone focus:border-stone/40 focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-[0.7rem] uppercase tracking-wider text-mist">
                  Film Stock
                </label>
                <input
                  type="text"
                  value={activePin.filmStock || ''}
                  onChange={(e) => handleFieldChange('filmStock', e.target.value || null)}
                  placeholder="e.g. Portra 400"
                  className="w-full border border-white/10 bg-field px-3 py-2 text-xs text-stone focus:border-stone/40 focus:outline-none"
                />
              </div>

              {/* Ferry Waypoint toggle */}
              <div className="flex flex-col justify-end">
                <label className="flex min-h-[44px] cursor-pointer items-center gap-2 border border-white/10 bg-field px-3 py-2">
                  <input
                    type="checkbox"
                    checked={Boolean(activePin.isFerry)}
                    onChange={(e) => handleFieldChange('isFerry', e.target.checked)}
                    className="accent-ember size-4"
                  />
                  <span className="text-[0.7rem] uppercase tracking-wider text-stone">
                    Ferry Waypoint
                  </span>
                </label>
              </div>
            </div>

            {/* Note */}
            <div>
              <label className="mb-1 block text-[0.7rem] uppercase tracking-wider text-mist">
                Observation Note
              </label>
              <textarea
                rows={2}
                value={activePin.note}
                onChange={(e) => handleFieldChange('note', e.target.value)}
                className="w-full border border-white/10 bg-field px-3 py-2 text-xs text-stone focus:border-stone/40 focus:outline-none"
              />
            </div>

            {/* Best-Frame Photo Slot */}
            <div className="border border-white/10 bg-field p-3.5">
              <label className="mb-2 block font-mono text-[0.68rem] uppercase tracking-wider text-stone">
                Best-Frame Photo Slot
              </label>

              {attachedPhoto ? (
                <div className="mb-3 flex items-center gap-3">
                  <img
                    src={attachedPhoto.thumbnailSrc || attachedPhoto.src}
                    alt={attachedPhoto.title}
                    className="size-16 border border-white/15 object-cover"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-medium text-stone">{attachedPhoto.title}</p>
                    <p className="font-mono text-[0.65rem] text-mist">{activePin.photoId}</p>
                    <button
                      type="button"
                      onClick={() => {
                        handleFieldChange('photoId', null)
                        handleFieldChange('frameTitle', null)
                      }}
                      className="mt-1 text-[0.65rem] text-red-400 hover:underline"
                    >
                      Detach frame
                    </button>
                  </div>
                </div>
              ) : (
                <div className="mb-3 flex items-center gap-2 text-xs text-mist">
                  <ImageIcon size={14} />
                  <span>No photo attached to this waypoint.</span>
                </div>
              )}

              {/* Action buttons: Replace/Upload or Select from Gallery */}
              <div className="space-y-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handlePhotoUpload}
                  className="hidden"
                />

                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex min-h-[44px] w-full items-center justify-center gap-2 border border-white/15 bg-void py-2 text-xs uppercase tracking-wider text-stone transition-colors hover:border-stone/40"
                >
                  <Upload size={13} />
                  <span>Upload Local Best-Frame</span>
                </button>

                <div>
                  <label className="mb-1 block text-[0.65rem] uppercase text-mist">
                    Or Select Frame from Gallery
                  </label>
                  <select
                    value={activePin.photoId || ''}
                    onChange={(e) => {
                      const selId = e.target.value
                      const selPhoto = photographs.find((p) => p.id === selId)
                      handleFieldChange('photoId', selId || null)
                      handleFieldChange('frameTitle', selPhoto?.title || null)
                    }}
                    className="w-full border border-white/10 bg-void px-2.5 py-2 font-mono text-xs text-stone focus:border-stone/40 focus:outline-none"
                  >
                    <option value="">-- None / Select frame --</option>
                    {photographs.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.title} ({p.id})
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <p className="text-xs text-mist">Select a pin or click the map to add one.</p>
        )}
      </aside>
    </div>
  )
}
