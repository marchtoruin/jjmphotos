import { useEffect, useRef, useState } from 'react'
import { Map, Marker, NavigationControl } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import type { MapPin } from '../data/mapTypes'

interface GlobeStageProps {
  pins: MapPin[]
  activePinId: string
  onSelectPin: (id: string) => void
  reduceMotion?: boolean | null
}

export default function GlobeStage({ pins, activePinId, onSelectPin, reduceMotion }: GlobeStageProps) {
  const container = useRef<HTMLDivElement>(null)
  const globe = useRef<Map | null>(null)
  const previousSelection = useRef(activePinId)
  const [unavailable, setUnavailable] = useState(false)

  useEffect(() => {
    if (!container.current) return
    let map: Map
    try {
      map = new Map({
        container: container.current,
        center: [-170, 42],
        zoom: 0.3,
        minZoom: 0,
        maxZoom: 5,
        dragRotate: false,
        pitchWithRotate: false,
        style: 'https://tiles.openfreemap.org/styles/dark',
        transformStyle: (_previousStyle, style) => ({
          ...style,
          projection: { type: 'globe' },
        }),
      })
    } catch {
      setUnavailable(true)
      return
    }
    map.once('load', () => {
      map.getContainer().dataset.basemapReady = 'true'
    })
    map.addControl(new NavigationControl({ showCompass: false }), 'top-left')
    globe.current = map
    return () => {
      globe.current = null
      map.remove()
    }
  }, [])

  useEffect(() => {
    const map = globe.current
    if (!map) return
    const markers = pins.map((pin) => {
      const button = document.createElement('button')
      const active = pin.id === activePinId
      button.type = 'button'
      button.className = 'globe-pin grid size-7 cursor-pointer place-items-center rounded-full focus-visible:outline-2 focus-visible:outline-stone'
      button.style.zIndex = active ? '2' : '1'
      button.setAttribute('aria-label', pin.title)
      button.setAttribute('aria-pressed', String(active))
      const dot = document.createElement('span')
      dot.className = active ? 'size-4 rounded-full border-2 border-stone bg-ember' : 'size-3 rounded-full border border-ember bg-void'
      button.append(dot)
      button.onclick = () => onSelectPin(pin.id)
      return new Marker({ element: button, opacityWhenCovered: '0' }).setLngLat([pin.lng, pin.lat]).addTo(map)
    })
    return () => markers.forEach((marker) => marker.remove())
  }, [pins, activePinId, onSelectPin])

  useEffect(() => {
    const map = globe.current
    if (!map || previousSelection.current === activePinId) return
    previousSelection.current = activePinId
    const active = pins.find((pin) => pin.id === activePinId)
    if (!active) return
    map.easeTo({ center: [active.lng, active.lat], duration: reduceMotion ? 0 : 800 })
  }, [activePinId, pins, reduceMotion])

  return (
    <div className="h-full w-full bg-void">
      <div ref={container} className="h-full w-full" aria-label="Interactive photographic globe" />
      {unavailable && (
        <p className="absolute inset-0 grid place-items-center p-6 text-center text-sm text-mist" role="status">
          Globe view is unavailable on this device. Switch to Map to explore the pins.
        </p>
      )}
    </div>
  )
}
