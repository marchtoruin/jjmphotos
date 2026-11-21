import { useEffect, useState } from 'react'
import { Download, Plus, RotateCcw, Save, Trash2, X } from 'lucide-react'
import type { MapPin } from '../data/mapTypes'
import { photographs } from '../data/photography'

interface MapEditorDrawerProps {
  pins: MapPin[]
  activePin: MapPin | null
  isFixture?: boolean
  onUpdatePin: (updated: MapPin) => void
  onAddPin: (newPin: MapPin) => void
  onDeletePin: (id: string) => void
  onResetDefaults?: () => void
  onClose: () => void
}

export function MapEditorDrawer({
  pins,
  activePin,
  isFixture = false,
  onUpdatePin,
  onAddPin,
  onDeletePin,
  onResetDefaults,
  onClose,
}: MapEditorDrawerProps) {
  const [statusMessage, setStatusMessage] = useState<string | null>(null)
  const [isSaving, setIsSaving] = useState(false)
  const [latStr, setLatStr] = useState(String(activePin?.lat ?? ''))
  const [lngStr, setLngStr] = useState(String(activePin?.lng ?? ''))

  useEffect(() => {
    if (activePin) {
      setLatStr(String(activePin.lat))
      setLngStr(String(activePin.lng))
    }
  }, [activePin?.id, activePin?.lat, activePin?.lng])

  const handleFieldChange = (field: keyof MapPin, value: unknown) => {
    if (!activePin) return
    onUpdatePin({
      ...activePin,
      [field]: value,
    })
  }

  const handleSaveToRepo = async () => {
    setIsSaving(true)
    setStatusMessage('Saving...')
    try {
      const isFixtureMode =
        isFixture ||
        (typeof window !== 'undefined' &&
          new URLSearchParams(window.location.search).has('fixture'))
      const endpoint = isFixtureMode ? '/api/save-pins?fixture=true' : '/api/save-pins'
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(isFixtureMode ? { 'X-Fixture-Save': 'true' } : {}),
        },
        body: JSON.stringify(pins, null, 2),
      })
      if (res.ok) {
        setStatusMessage(
          isFixtureMode
            ? '✓ Saved to isolated test fixture'
            : '✓ Saved directly to src/data/mapPins.json',
        )
      } else {
        setStatusMessage('Error saving to server. Use Export JSON below.')
      }
    } catch {
      setStatusMessage('Local server endpoint unavailable. Use Export JSON below.')
    } finally {
      setIsSaving(false)
      setTimeout(() => setStatusMessage(null), 5000)
    }
  }

  const handleExportJson = () => {
    const jsonStr = JSON.stringify(pins, null, 2)
    // Download file
    const blob = new Blob([jsonStr], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'mapPins.json'
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)

    // Copy to clipboard
    navigator.clipboard?.writeText(jsonStr).then(() => {
      setStatusMessage('✓ Downloaded mapPins.json and copied to clipboard')
      setTimeout(() => setStatusMessage(null), 4000)
    })
  }

  const handleAddNewPin = () => {
    const newId = `pin-${Date.now().toString(36)}`
    const defaultPin: MapPin = {
      id: newId,
      title: 'New Location',
      location: 'Washington State',
      lat: 47.75,
      lng: -122.35,
      date: 'Nov 2026',
      lens: null,
      note: 'Field note description.',
      photoId: null,
      frameTitle: null,
      isFerry: false,
    }
    onAddPin(defaultPin)
    setStatusMessage(`Added new pin. Drag it on map or enter coordinates.`)
    setTimeout(() => setStatusMessage(null), 4000)
  }

  return (
    <div className="flex h-full flex-col border-l border-white/10 bg-void p-5 text-stone shadow-2xl">
      <div className="flex items-center justify-between border-b border-white/10 pb-4">
        <div>
          <span className="eyebrow text-ember">
            {isFixture ? 'Local Owner Mode (Fixture)' : 'Local Owner Mode'}
          </span>
          <h2 className="font-serif text-lg text-stone">Map Pin Editor</h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="grid size-8 place-items-center border border-white/10 text-mist hover:bg-stone hover:text-ink"
          aria-label="Close editor"
        >
          <X size={16} />
        </button>
      </div>

      {statusMessage && (
        <div
          data-testid="status-message"
          className="mt-3 border border-ember/40 bg-ember/15 px-3 py-2 text-xs text-stone"
        >
          {statusMessage}
        </div>
      )}

      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={handleSaveToRepo}
          disabled={isSaving}
          className="flex items-center gap-1.5 border border-stone/40 bg-stone px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:bg-white"
        >
          <Save size={14} />
          Save to Repo JSON
        </button>
        <button
          type="button"
          onClick={handleExportJson}
          className="flex items-center gap-1.5 border border-white/20 bg-field px-3 py-1.5 text-xs text-stone transition-colors hover:border-stone"
        >
          <Download size={14} />
          Export JSON
        </button>
        <button
          type="button"
          onClick={handleAddNewPin}
          className="flex items-center gap-1.5 border border-white/20 bg-field px-3 py-1.5 text-xs text-stone transition-colors hover:border-stone"
        >
          <Plus size={14} />
          Add Pin
        </button>
        {onResetDefaults && (
          <button
            type="button"
            onClick={() => {
              onResetDefaults()
              setStatusMessage('Reverted to repo defaults')
              setTimeout(() => setStatusMessage(null), 3000)
            }}
            className="flex items-center gap-1.5 border border-white/10 bg-void px-2.5 py-1.5 text-xs text-mist transition-colors hover:border-white/30 hover:text-stone"
            title="Reset to mapPins.json defaults"
          >
            <RotateCcw size={13} />
            Reset
          </button>
        )}
      </div>

      {activePin ? (
        <div className="mt-5 flex-1 space-y-4 overflow-y-auto pr-1">
          <div className="border-b border-white/10 pb-3">
            <div className="flex items-center justify-between">
              <span className="text-xs uppercase tracking-widest text-mist">
                Editing: {activePin.id}
              </span>
              <button
                type="button"
                onClick={() => onDeletePin(activePin.id)}
                className="flex items-center gap-1 text-xs text-red-400 hover:text-red-300"
              >
                <Trash2 size={13} />
                Delete
              </button>
            </div>
            <p className="mt-1 text-xs text-mist">
              Tip: Drag marker on map or adjust coordinates below.
            </p>
          </div>

          <div>
            <label className="block text-xs uppercase tracking-wider text-mist">Location Title</label>
            <input
              type="text"
              value={activePin.title}
              onChange={(e) => handleFieldChange('title', e.target.value)}
              className="mt-1 w-full border border-white/15 bg-field px-2.5 py-1.5 text-sm text-stone focus:border-stone focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs uppercase tracking-wider text-mist">Location Subtitle</label>
            <input
              type="text"
              value={activePin.location}
              onChange={(e) => handleFieldChange('location', e.target.value)}
              className="mt-1 w-full border border-white/15 bg-field px-2.5 py-1.5 text-sm text-stone focus:border-stone focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs uppercase tracking-wider text-mist">Latitude</label>
              <input
                type="number"
                step="0.00001"
                value={latStr}
                onChange={(e) => {
                  setLatStr(e.target.value)
                  const num = parseFloat(e.target.value)
                  if (!Number.isNaN(num)) {
                    handleFieldChange('lat', num)
                  }
                }}
                className="mt-1 w-full border border-white/15 bg-field px-2.5 py-1.5 font-mono text-sm text-stone focus:border-stone focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs uppercase tracking-wider text-mist">Longitude</label>
              <input
                type="number"
                step="0.00001"
                value={lngStr}
                onChange={(e) => {
                  setLngStr(e.target.value)
                  const num = parseFloat(e.target.value)
                  if (!Number.isNaN(num)) {
                    handleFieldChange('lng', num)
                  }
                }}
                className="mt-1 w-full border border-white/15 bg-field px-2.5 py-1.5 font-mono text-sm text-stone focus:border-stone focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs uppercase tracking-wider text-mist">Date Precision</label>
              <input
                type="text"
                placeholder="e.g. Oct 11, 2026 or Oct 2026"
                value={activePin.date}
                onChange={(e) => handleFieldChange('date', e.target.value)}
                className="mt-1 w-full border border-white/15 bg-field px-2.5 py-1.5 text-sm text-stone focus:border-stone focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs uppercase tracking-wider text-mist">Lens Spec</label>
              <input
                type="text"
                placeholder="e.g. 70mm f/2.8 (or leave blank)"
                value={activePin.lens || ''}
                onChange={(e) => handleFieldChange('lens', e.target.value || null)}
                className="mt-1 w-full border border-white/15 bg-field px-2.5 py-1.5 text-sm text-stone focus:border-stone focus:outline-none"
              />
            </div>
          </div>

          <div className="flex items-center gap-2">
            <input
              type="checkbox"
              id="isFerry"
              checked={Boolean(activePin.isFerry)}
              onChange={(e) => handleFieldChange('isFerry', e.target.checked)}
              className="accent-ember"
            />
            <label htmlFor="isFerry" className="text-xs uppercase tracking-wider text-mist">
              Ferry location
            </label>
          </div>

          <div>
            <label className="block text-xs uppercase tracking-wider text-mist">Field Note</label>
            <textarea
              rows={3}
              value={activePin.note}
              onChange={(e) => handleFieldChange('note', e.target.value)}
              className="mt-1 w-full border border-white/15 bg-field px-2.5 py-1.5 text-sm text-stone focus:border-stone focus:outline-none"
            />
          </div>

          <div className="border-t border-white/10 pt-3">
            <label className="block text-xs uppercase tracking-wider text-mist">
              Attach Frame from Gallery
            </label>
            <select
              value={activePin.photoId || ''}
              onChange={(e) => {
                const id = e.target.value || null
                const selectedPhoto = id ? photographs.find((p) => p.id === id) : null
                onUpdatePin({
                  ...activePin,
                  photoId: id,
                  frameTitle: selectedPhoto ? selectedPhoto.title : activePin.frameTitle,
                })
              }}
              className="mt-1 w-full border border-white/15 bg-field px-2.5 py-1.5 text-sm text-stone focus:border-stone focus:outline-none"
            >
              <option value="">[ None / Frame Coming ]</option>
              {photographs.map((photo) => (
                <option key={photo.id} value={photo.id}>
                  {photo.id} — {photo.title} ({photo.category})
                </option>
              ))}
            </select>
          </div>
        </div>
      ) : (
        <div className="mt-8 text-center text-sm text-mist">
          Select a pin on the map or list to inspect and edit its details.
        </div>
      )}
    </div>
  )
}
