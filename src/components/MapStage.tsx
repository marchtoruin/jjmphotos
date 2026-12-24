import { useEffect, useRef } from 'react'
import L from 'leaflet'
import { setWorkerUrl } from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import { maplibreGL } from '@maplibre/maplibre-gl-leaflet'
import 'leaflet/dist/leaflet.css'
import 'maplibre-gl/dist/maplibre-gl.css'
import type { MapPin } from '../data/mapTypes'

setWorkerUrl(workerUrl)

interface MapStageProps {
  pins: MapPin[]
  activePinId: string | null
  onSelectPin: (id: string) => void
  isEditMode?: boolean
  onPinMove?: (id: string, lat: number, lng: number) => void
  onMapClick?: (lat: number, lng: number) => void
  reduceMotion?: boolean | null
}

const FERRY_GLYPH_SVG = `
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
    <path d="M2 20a6 6 0 0 0 10 0 6 6 0 0 0 10 0" />
    <path d="M4 17l2-9h12l2 9" />
    <path d="M9 8V4h6v4" />
  </svg>
`

function createPinIcon(pin: MapPin, isActive: boolean) {
  if (pin.isFerry || pin.id === 'edmonds-kingston-ferry') {
    return L.divIcon({
      className: 'custom-map-pin',
      html: `
        <button type="button" class="pin-pip-inner" aria-label="${pin.title} (Ferry Waypoint)" role="button">
          <div class="pin-pip-ferry ${isActive ? 'pin-pip-ferry-active' : ''}">
            ${FERRY_GLYPH_SVG}
          </div>
        </button>
      `,
      iconSize: [26, 26],
      iconAnchor: [13, 13],
    })
  }

  return L.divIcon({
    className: 'custom-map-pin',
    html: `
      <button type="button" class="pin-pip-inner" aria-label="${pin.title}" role="button">
        <div class="pin-pip-circle ${isActive ? 'pin-pip-active' : 'pin-pip-default'}"></div>
      </button>
    `,
    iconSize: isActive ? [22, 22] : [16, 16],
    iconAnchor: isActive ? [11, 11] : [8, 8],
  })
}

export function MapStage({
  pins,
  activePinId,
  onSelectPin,
  isEditMode = false,
  onPinMove,
  onMapClick,
  reduceMotion = false,
}: MapStageProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<L.Map | null>(null)
  const markersRef = useRef<Map<string, L.Marker>>(new Map())
  const isInternalMoveRef = useRef(false)

  // Initialize Map
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return

    // Puget Sound default bounds
    const map = L.map(containerRef.current, {
      center: [47.75, -122.35],
      zoom: 9,
      minZoom: 2,
      maxZoom: 18,
      zoomControl: false,
    })

    const basemap = maplibreGL({ style: 'https://tiles.openfreemap.org/styles/dark' }).addTo(map)
    basemap.getMaplibreMap().once('load', () => {
      map.getContainer().dataset.basemapReady = 'true'
    })

    // Add zoom control top-left
    L.control.zoom({ position: 'topleft' }).addTo(map)

    map.on('click', (e: L.LeafletMouseEvent) => {
      onMapClick?.(Number(e.latlng.lat.toFixed(5)), Number(e.latlng.lng.toFixed(5)))
    })

    mapRef.current = map

    // Leaflet only tracks window resizes. A page scrollbar appearing also narrows
    // the map, which would leave the active pin off-center.
    const resizeObserver = new ResizeObserver(() => map.invalidateSize({ animate: false }))
    resizeObserver.observe(containerRef.current)

    return () => {
      resizeObserver.disconnect()
      map.remove()
      mapRef.current = null
      markersRef.current.clear()
    }
  }, [onMapClick])

  // Sync Markers
  useEffect(() => {
    const map = mapRef.current
    if (!map) return

    const existingMarkers = markersRef.current
    const currentPinIds = new Set(pins.map((p) => p.id))

    // Remove markers that no longer exist
    for (const [id, marker] of existingMarkers.entries()) {
      if (!currentPinIds.has(id)) {
        marker.remove()
        existingMarkers.delete(id)
      }
    }

    // Add or update markers
    for (const pin of pins) {
      const isActive = pin.id === activePinId
      let marker = existingMarkers.get(pin.id)

      if (!marker) {
        marker = L.marker([pin.lat, pin.lng], {
          icon: createPinIcon(pin, isActive),
          draggable: isEditMode,
        })

        marker.on('click', (e) => {
          L.DomEvent.stopPropagation(e)
          onSelectPin(pin.id)
        })

        marker.on('dragend', (e) => {
          const latlng = (e.target as L.Marker).getLatLng()
          onPinMove?.(pin.id, Number(latlng.lat.toFixed(5)), Number(latlng.lng.toFixed(5)))
        })

        marker.addTo(map)
        existingMarkers.set(pin.id, marker)
      } else {
        marker.setLatLng([pin.lat, pin.lng])
        marker.setIcon(createPinIcon(pin, isActive))
        if (isEditMode) {
          marker.dragging?.enable()
        } else {
          marker.dragging?.disable()
        }
      }
    }
  }, [pins, activePinId, isEditMode, onPinMove, onSelectPin])

  // Fly/Pan to active pin when activePinId changes
  useEffect(() => {
    const map = mapRef.current
    if (!map || !activePinId) return

    const activePin = pins.find((p) => p.id === activePinId)
    if (!activePin) return

    const currentCenter = map.getCenter()
    const dist = Math.hypot(currentCenter.lat - activePin.lat, currentCenter.lng - activePin.lng)

    // Only adjust if not already focused on this coordinate
    if (dist > 0.0001) {
      isInternalMoveRef.current = true
      const targetZoom = Math.max(map.getZoom(), 11)
      if (reduceMotion) {
        map.setView([activePin.lat, activePin.lng], targetZoom, { animate: false })
      } else {
        map.flyTo([activePin.lat, activePin.lng], targetZoom, {
          duration: 1.0,
          easeLinearity: 0.25,
        })
      }
    }
  }, [activePinId, pins, reduceMotion])

  // Fit bounds to all pins on initial mount if pins are loaded
  useEffect(() => {
    const map = mapRef.current
    if (!map || pins.length === 0 || activePinId) return

    const bounds = L.latLngBounds(pins.map((p) => [p.lat, p.lng]))
    map.fitBounds(bounds, { padding: [40, 40], maxZoom: 12, animate: false })
  }, [pins, activePinId])

  return (
    <div className="map-canvas-container relative h-full w-full">
      <div ref={containerRef} className="h-full w-full" tabIndex={0} aria-label="Interactive photographic location map" />
    </div>
  )
}
