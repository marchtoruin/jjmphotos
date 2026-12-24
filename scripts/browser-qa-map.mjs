import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { existsSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { createServer } from 'vite'

const CHROME_PATHS = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
]

function getBrowserPath() {
  for (const p of CHROME_PATHS) {
    if (existsSync(p)) return p
  }
  throw new Error('No supported browser found (Chrome or Edge)')
}

class CDPClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl)
    this.id = 0
    this.callbacks = new Map()
    this.ready = new Promise((resolve, reject) => {
      this.ws.onopen = resolve
      this.ws.onerror = reject
    })
    this.ws.onmessage = (event) => {
      const msg = JSON.parse(event.data)
      if (msg.id && this.callbacks.has(msg.id)) {
        const { resolve, reject } = this.callbacks.get(msg.id)
        this.callbacks.delete(msg.id)
        if (msg.error) {
          reject(new Error(msg.error.message || JSON.stringify(msg.error)))
        } else {
          resolve(msg.result)
        }
      }
    }
  }

  async send(method, params = {}) {
    await this.ready
    const id = ++this.id
    return new Promise((resolve, reject) => {
      this.callbacks.set(id, { resolve, reject })
      this.ws.send(JSON.stringify({ id, method, params }))
    })
  }

  async eval(expression) {
    const res = await this.send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true,
    })
    if (res.exceptionDetails) {
      throw new Error(`Eval error: ${JSON.stringify(res.exceptionDetails)}`)
    }
    return res.result?.value
  }

  async waitFor(predicateExpr, timeoutMs = 10000, intervalMs = 100) {
    const start = Date.now()
    while (Date.now() - start < timeoutMs) {
      try {
        const val = await this.eval(predicateExpr)
        if (val) return val
      } catch {}
      await new Promise((r) => setTimeout(r, intervalMs))
    }
    throw new Error(`Timed out waiting for: ${predicateExpr}`)
  }

  async close() {
    this.ws.close()
  }
}

async function getWsUrl(port = 9222) {
  for (let i = 0; i < 40; i++) {
    try {
      const body = await new Promise((resolve, reject) => {
        const req = http.get(`http://127.0.0.1:${port}/json/list`, (res) => {
          let data = ''
          res.on('data', (c) => (data += c))
          res.on('end', () => resolve(data))
        })
        req.on('error', reject)
      })
      const list = JSON.parse(body)
      const page = list.find((item) => item.type === 'page') || list[0]
      if (page?.webSocketDebuggerUrl) {
        return page.webSocketDebuggerUrl
      }
    } catch {}
    await new Promise((r) => setTimeout(r, 250))
  }
  throw new Error('Could not connect to Chrome DevTools port')
}

async function dragMarkerWithMouse(cdp, deltaX = 120, deltaY = 90) {
  await cdp.waitFor(`
    (() => {
      const marker = document.querySelector('.leaflet-marker-draggable:has(.pin-pip-active)')
      const map = document.querySelector('.leaflet-container')
      if (!marker || !map) return false
      const pin = marker.getBoundingClientRect()
      const viewport = map.getBoundingClientRect()
      const x = pin.left + pin.width / 2
      const y = pin.top + pin.height / 2
      return Math.abs(x - viewport.left - viewport.width / 2) < 3
        && Math.abs(y - viewport.top - viewport.height / 2) < 3
        && marker.contains(document.elementFromPoint(x, y))
    })()
  `)
  const rect = await cdp.eval(`
    (() => {
      const activePip = document.querySelector('.pin-pip-active') || document.querySelector('.pin-pip-ferry-active')
      const marker = activePip ? activePip.closest('.leaflet-marker-icon') : (document.querySelector('.leaflet-marker-icon.leaflet-marker-draggable') || document.querySelector('.leaflet-marker-icon'))
      if (!marker) return null
      const r = marker.getBoundingClientRect()
      return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }
    })()
  `)
  if (!rect) throw new Error('No draggable marker found on map for mouse drag')

  await cdp.send('Input.dispatchMouseEvent', {
    type: 'mouseMoved',
    x: rect.x,
    y: rect.y,
  })
  await cdp.send('Input.dispatchMouseEvent', {
    type: 'mousePressed',
    x: rect.x,
    y: rect.y,
    button: 'left',
    buttons: 1,
    clickCount: 1,
  })

  const steps = 12
  for (let i = 1; i <= steps; i++) {
    await cdp.send('Input.dispatchMouseEvent', {
      type: 'mouseMoved',
      x: Math.round(rect.x + (deltaX * i) / steps),
      y: Math.round(rect.y + (deltaY * i) / steps),
      button: 'left',
      buttons: 1,
    })
    await new Promise((r) => setTimeout(r, 20))
  }

  await cdp.send('Input.dispatchMouseEvent', {
    type: 'mouseReleased',
    x: rect.x + deltaX,
    y: rect.y + deltaY,
    button: 'left',
    buttons: 0,
  })
  await new Promise((r) => setTimeout(r, 300))
}

async function dragMarkerWithTouch(cdp, deltaX = 60, deltaY = 60) {
  await cdp.waitFor(`
    (() => {
      const marker = document.querySelector('.leaflet-marker-draggable:has(.pin-pip-active)')
      const map = document.querySelector('.leaflet-container')
      if (!marker || !map) return false
      const pin = marker.getBoundingClientRect()
      const viewport = map.getBoundingClientRect()
      const x = pin.left + pin.width / 2
      const y = pin.top + pin.height / 2
      return Math.abs(x - viewport.left - viewport.width / 2) < 3
        && Math.abs(y - viewport.top - viewport.height / 2) < 3
        && marker.contains(document.elementFromPoint(x, y))
    })()
  `)
  const rect = await cdp.eval(`
    (() => {
      const activePip = document.querySelector('.pin-pip-active') || document.querySelector('.pin-pip-ferry-active')
      const marker = activePip ? activePip.closest('.leaflet-marker-icon') : (document.querySelector('.leaflet-marker-icon.leaflet-marker-draggable') || document.querySelector('.leaflet-marker-icon'))
      if (!marker) return null
      const r = marker.getBoundingClientRect()
      return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }
    })()
  `)
  if (!rect) throw new Error('No draggable marker found on mobile map for touch drag')

  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x: rect.x, y: rect.y, id: 1 }],
  })
  await new Promise((r) => setTimeout(r, 50))

  const steps = 12
  for (let i = 1; i <= steps; i++) {
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [
        {
          x: Math.round(rect.x + (deltaX * i) / steps),
          y: Math.round(rect.y + (deltaY * i) / steps),
          id: 1,
        },
      ],
    })
    await new Promise((r) => setTimeout(r, 20))
  }

  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchEnd',
    touchPoints: [],
  })
  await new Promise((r) => setTimeout(r, 300))
}

async function runLiveBrowserQA() {
  const initialRepoPins = readFileSync('src/data/mapPins.json', 'utf8')
  const expectedPinCount = JSON.parse(initialRepoPins).length
  console.log('=== Starting Live Browser QA for /map ===')

  // 1. Start Vite dev server on isolated port
  const serverPort = 5188
  const viteServer = await createServer({
    server: { port: serverPort, strictPort: true },
    logLevel: 'error',
  })
  await viteServer.listen()
  console.log(`✓ Vite dev server started at http://localhost:${serverPort}`)

  // 2. Launch headless browser with CDP
  const browserPath = getBrowserPath()
  const userDataDir = path.join(os.tmpdir(), `jjm-browser-qa-${Date.now()}`)
  const cdpPort = 9228

  const browserProc = spawn(browserPath, [
    `--remote-debugging-port=${cdpPort}`,
    '--headless=new',
    '--no-first-run',
    '--no-default-browser-check',
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    `--user-data-dir=${userDataDir}`,
    'about:blank',
  ])

  let cdp = null
  try {
    const wsUrl = await getWsUrl(cdpPort)
    cdp = new CDPClient(wsUrl)
    await cdp.send('Page.enable')

    console.log(`✓ Browser connected via Chrome DevTools Protocol (${path.basename(browserPath)})`)

    // -------------------------------------------------------------------------
    // SUITE 1: Desktop Viewport QA (1440x900)
    // -------------------------------------------------------------------------
    console.log('\n--- Suite 1: Desktop Viewport QA (1440x900) ---')
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1440,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false,
    })
    await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: false })

    await cdp.send('Page.navigate', { url: `http://localhost:${serverPort}/map` })
    await cdp.waitFor('document.readyState === "complete"')
    await cdp.waitFor(`document.querySelectorAll(".custom-map-pin").length === ${expectedPinCount}`, 12000)

    await cdp.waitFor(`Boolean(document.querySelector('.leaflet-container[data-basemap-ready="true"]'))`, 20000)

    // Verify pins rendered on map
    const mapPinCount = await cdp.eval('document.querySelectorAll(".custom-map-pin").length')
    assert.equal(mapPinCount, expectedPinCount, 'All saved pins rendered on map')
    console.log(`  ✓ Map pins verified: ${mapPinCount}/${expectedPinCount} present`)

    // Verify items in location list
    const listCount = await cdp.eval('document.querySelectorAll("[role=\'listbox\'] button").length')
    assert.equal(listCount, expectedPinCount, 'All saved locations listed in side index')
    console.log(`  ✓ Location index verified: ${listCount}/${expectedPinCount} present`)

    // Verify ferry pin custom icon and badge
    const ferryBadge = await cdp.eval(`
      (() => {
        const btn = document.querySelector('[data-pin-id="edmonds-kingston-ferry"]')
        return btn?.textContent?.includes('Ferry')
      })()
    `)
    assert.ok(ferryBadge, 'Ferry pin displays Ferry badge in list')

    const ferryPip = await cdp.eval(`Boolean(document.querySelector('.pin-pip-ferry'))`)
    assert.ok(ferryPip, 'Ferry pin renders custom ferry boat SVG icon')
    console.log('  ✓ Ferry waypoint styling and badge verified')

    // Pin to Photo Selection: click narbeck-wetland pin on map
    await cdp.eval(`
      (() => {
        const pin = document.querySelector('[aria-label*="Narbeck Wetland"]')
        if (pin) pin.click()
        else document.querySelector('.custom-map-pin button')?.click()
      })()
    `)
    await cdp.waitFor(`document.querySelector('h2.font-serif')?.textContent?.includes('Narbeck Wetland')`)
    const narbeckTitle = await cdp.eval(`document.querySelector('h2.font-serif')?.textContent`)
    assert.ok(narbeckTitle?.includes('Narbeck Wetland'), 'Active detail card updated to Narbeck Wetland Sanctuary')

    const hasViewFrame = await cdp.eval(`Boolean(document.querySelector('button[aria-label*="Open photo viewer"]'))`)
    assert.ok(hasViewFrame, 'Narbeck Wetland displays attached frame photo card with View Frame button')
    console.log('  ✓ Pin to photo selection verified (Narbeck Wetland card and attached frame displayed)')

    await cdp.eval(`document.querySelector('[data-pin-id="pin-mwqzembd"]')?.click()`)
    await cdp.waitFor(`(() => {
      const frame = document.querySelector('button[aria-label="Open photo viewer for Beach and Birds"] img')
      return frame?.complete && frame.naturalWidth > 0 && frame.currentSrc.includes('map-edmonds-ferry')
    })()`)

    // Photo to Pin Selection: click Maryhill Stonehenge Memorial from list
    await cdp.eval(`
      (() => {
        const btn = document.querySelector('[data-pin-id="columbia-river-gorge"]')
        btn?.click()
      })()
    `)
    await cdp.waitFor(`document.querySelector('h2.font-serif')?.textContent?.includes('Maryhill Stonehenge Memorial')`)
    const gorgeTitle = await cdp.eval(`document.querySelector('h2.font-serif')?.textContent`)
    assert.ok(gorgeTitle?.includes('Maryhill Stonehenge Memorial'), 'Detail card updated to Maryhill Stonehenge Memorial')

    // Click Deception Pass from list
    await cdp.eval(`
      (() => {
        const btn = document.querySelector('[data-pin-id="deception-pass"]')
        btn?.click()
      })()
    `)
    await cdp.waitFor(`document.querySelector('h2.font-serif')?.textContent?.includes('Deception Pass')`)
    console.log('  ✓ Photo to pin selection verified in both directions')

    // Lightbox Open & Close
    await cdp.eval(`document.querySelector('[data-pin-id="narbeck-wetland"]')?.click()`)
    await cdp.waitFor(`Boolean(document.querySelector('button[aria-label*="Open photo viewer"]'))`)

    // Click View Frame to open Lightbox
    await cdp.eval(`document.querySelector('button[aria-label*="Open photo viewer"]')?.click()`)
    await cdp.waitFor(`Boolean(document.querySelector('[role="dialog"]'))`, 6000)

    const lightboxOpen = await cdp.eval(`Boolean(document.querySelector('[role="dialog"]'))`)
    assert.ok(lightboxOpen, 'Lightbox dialog modal is open')

    // Verify single-photo carousel navigation arrows are hidden
    const arrowCount = await cdp.eval(`document.querySelectorAll('.lightbox-arrow').length`)
    assert.equal(arrowCount, 0, 'Lightbox carousel arrows hidden when single photo displayed')

    // Close Lightbox via close button
    await cdp.eval(`document.querySelector('button[aria-label="Close image viewer"]')?.click()`)
    await cdp.waitFor(`!document.querySelector('[role="dialog"]')`, 6000)

    const lightboxClosed = await cdp.eval(`!document.querySelector('[role="dialog"]')`)
    assert.ok(lightboxClosed, 'Lightbox dialog closed successfully')

    // Verify focus return
    const focusedTag = await cdp.eval(`document.activeElement?.tagName?.toLowerCase()`)
    assert.equal(focusedTag, 'button', 'Focus restored to triggering button upon Lightbox exit')
    console.log('  ✓ Lightbox open and close verified with focus management and hidden single-frame arrows')

    await cdp.eval(`document.querySelector('[aria-label="Map view"] button:last-child')?.click()`)
    await cdp.waitFor(`Boolean(document.querySelector('[aria-label="Interactive photographic globe"][data-basemap-ready="true"] .maplibregl-canvas'))`, 20000)
    await cdp.waitFor(`Boolean(document.querySelector('.globe-pin[aria-label="Akihabara"]'))`, 10000)
    await cdp.eval(`document.querySelector('.globe-pin[aria-label="Akihabara"]')?.click()`)
    await cdp.waitFor(`document.querySelector('h2.font-serif')?.textContent?.includes('Akihabara')`)
    await cdp.waitFor(`Boolean(document.querySelector('button[aria-label="Open photo viewer for Akihabara in the Rain"]'))`)
    await cdp.eval(`document.querySelector('[aria-label="Map view"] button')?.click()`)
    await cdp.waitFor(`Boolean(document.querySelector('.leaflet-container'))`)
    await cdp.waitFor(`document.querySelector('h2.font-serif')?.textContent?.includes('Akihabara')`)
    console.log('  Globe view, Akihabara frame, and selection across views verified')

    // -------------------------------------------------------------------------
    // SUITE 2: Mobile Viewport QA (390x844) with Touch Emulation
    // -------------------------------------------------------------------------
    console.log('\n--- Suite 2: Mobile Viewport QA (390x844) with Touch Emulation ---')
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 390,
      height: 844,
      deviceScaleFactor: 3,
      mobile: true,
      hasTouch: true,
    })
    await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 })

    await cdp.send('Page.navigate', { url: `http://localhost:${serverPort}/map` })
    await cdp.waitFor('document.readyState === "complete"')
    await cdp.waitFor(`document.querySelectorAll(".custom-map-pin").length === ${expectedPinCount}`, 10000)

    // Verify mobile layout: map is top, details rail is below
    const layoutIsStacked = await cdp.eval(`
      (() => {
        const mapSection = document.querySelector('section[aria-label*="map"]')
        const listSection = document.querySelector('section[aria-label*="index"]')
        const mapRect = mapSection?.getBoundingClientRect()
        const listRect = listSection?.getBoundingClientRect()
        return mapRect && listRect && mapRect.top < listRect.top
      })()
    `)
    assert.ok(layoutIsStacked, 'Mobile layout stacks map stage above location rail')
    console.log('  ✓ Responsive stacked mobile layout verified')

    // Touch selection: tap Edmonds Waterfront from index
    await cdp.eval(`document.querySelector('[data-pin-id="edmonds-waterfront"]')?.click()`)
    await cdp.waitFor(`document.querySelector('h2.font-serif')?.textContent?.includes('Edmonds Waterfront')`)
    const edmondsTitle = await cdp.eval(`document.querySelector('h2.font-serif')?.textContent`)
    assert.ok(edmondsTitle?.includes('Edmonds Waterfront'), 'Touch selection on mobile updated detail card')

    // Tap Narbeck Wetland and open Lightbox on mobile
    await cdp.eval(`document.querySelector('[data-pin-id="narbeck-wetland"]')?.click()`)
    await cdp.waitFor(`Boolean(document.querySelector('button[aria-label*="Open photo viewer"]'))`)
    await cdp.waitFor(`
      (() => {
        const preview = document.querySelector('button[aria-label*="Open photo viewer"] img')
        return preview?.complete && preview.naturalWidth > 0
          && preview.currentSrc.includes('tl-23-') && !preview.currentSrc.endsWith('-480.webp')
      })()
    `)
    await cdp.eval(`document.querySelector('button[aria-label*="Open photo viewer"]')?.click()`)
    await cdp.waitFor(`Boolean(document.querySelector('[role="dialog"]'))`, 6000)
    const viewerFits = await cdp.eval(`
      (() => {
        window.scrollTo({ top: 0, behavior: 'instant' })
        const dialog = document.querySelector('[role="dialog"]')
        const toggle = document.querySelector('[aria-label="Map view"] button').getBoundingClientRect()
        const frame = dialog.querySelector('.lightbox-photo').getBoundingClientRect()
        return dialog.contains(document.elementFromPoint(toggle.x + toggle.width / 2, toggle.y + toggle.height / 2))
          && frame.left >= 0 && frame.right <= innerWidth
          && frame.top >= 0 && frame.bottom <= innerHeight
      })()
    `)
    assert.ok(viewerFits, 'Mobile photo fits the viewport and the viewer covers the map controls')
    await cdp.eval(`document.querySelector('button[aria-label="Close image viewer"]')?.click()`)
    await cdp.waitFor(`!document.querySelector('[role="dialog"]')`, 6000)
    console.log('  ✓ Mobile touch selection and Lightbox open/close verified')

    // -------------------------------------------------------------------------
    // SUITE 3A: Desktop Pointer Marker Drag & Persistence (Isolated Fixture)
    // -------------------------------------------------------------------------
    console.log('\n--- Suite 3A: Desktop Pointer Marker Drag & Persistence (Isolated Fixture) ---')
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1440,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false,
    })
    await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: false })

    await cdp.eval(`localStorage.removeItem('jjm_map_pins_fixture')`)
    await cdp.send('Page.navigate', { url: `http://localhost:${serverPort}/map?fixture=1` })
    await cdp.waitFor('document.readyState === "complete"')
    await cdp.waitFor('document.querySelectorAll(".custom-map-pin").length === 1', 8000)

    // Open Owner Edit Drawer
    await cdp.eval(`document.querySelector('button[aria-label="Toggle owner edit mode"]')?.click()`)
    await cdp.waitFor(`Boolean(document.querySelector('aside[aria-label="Local Map Pin Editor"]'))`)
    console.log('  ✓ Owner edit drawer opened in isolated fixture mode')

    // Add a pin
    await cdp.eval(`
      (() => {
        const addBtn = Array.from(document.querySelectorAll('aside button')).find(b => b.textContent.includes('Add Pin'))
        addBtn?.click()
      })()
    `)
    await cdp.waitFor('document.querySelectorAll(".custom-map-pin").length === 2')
    console.log('  ✓ Add pin: new pin created on map (total fixture pins: 2)')

    // Capture coordinates BEFORE pointer drag
    const desktopBeforeLat = parseFloat(await cdp.eval(`document.querySelectorAll('aside input[type="number"]')[0]?.value`))
    const desktopBeforeLng = parseFloat(await cdp.eval(`document.querySelectorAll('aside input[type="number"]')[1]?.value`))
    console.log(`  • Desktop pointer drag initial coordinates: lat=${desktopBeforeLat.toFixed(5)}, lng=${desktopBeforeLng.toFixed(5)}`)

    // Perform desktop pointer drag
    await dragMarkerWithMouse(cdp, 140, 95)

    // Capture coordinates AFTER pointer drag
    await cdp.waitFor(`
      (() => {
        const lat = parseFloat(document.querySelectorAll('aside input[type="number"]')[0]?.value || '0')
        return Math.abs(lat - ${desktopBeforeLat}) > 0.001
      })()
    `, 5000)

    const desktopAfterLat = parseFloat(await cdp.eval(`document.querySelectorAll('aside input[type="number"]')[0]?.value`))
    const desktopAfterLng = parseFloat(await cdp.eval(`document.querySelectorAll('aside input[type="number"]')[1]?.value`))
    console.log(`  • Desktop pointer drag updated coordinates: lat=${desktopAfterLat.toFixed(5)}, lng=${desktopAfterLng.toFixed(5)}`)

    const desktopLatDiff = Math.abs(desktopAfterLat - desktopBeforeLat)
    const desktopLngDiff = Math.abs(desktopAfterLng - desktopBeforeLng)
    assert.ok(desktopLatDiff > 0.001, `Latitude changed after pointer drag (Δlat=${desktopLatDiff.toFixed(5)})`)
    assert.ok(desktopLngDiff > 0.001, `Longitude changed after pointer drag (Δlng=${desktopLngDiff.toFixed(5)})`)
    console.log(`  ✓ Desktop pointer drag verified: Δlat=${desktopLatDiff.toFixed(5)}, Δlng=${desktopLngDiff.toFixed(5)}`)

    // Attach frame tl-23
    await cdp.eval(`
      (() => {
        const select = document.querySelector('aside select')
        if (select) {
          select.value = 'tl-23'
          select.dispatchEvent(new Event('change', { bubbles: true }))
        }
      })()
    `)
    const attachedId = await cdp.eval(`document.querySelector('aside select')?.value`)
    assert.equal(attachedId, 'tl-23', 'Attached frame set to tl-23')
    console.log('  ✓ Frame tl-23 attached to dragged pin')

    // Save to isolated fixture
    const fixtureFilePath = path.join(process.cwd(), 'src/data/__fixtures__/savedPins.fixture.json')
    if (existsSync(fixtureFilePath)) rmSync(fixtureFilePath)

    await cdp.eval(`
      (() => {
        const saveBtn = Array.from(document.querySelectorAll('aside button')).find(b => b.textContent.includes('Save to Repo JSON'))
        saveBtn?.click()
      })()
    `)
    await cdp.waitFor(`
      (() => {
        const banner = document.querySelector('[data-testid="status-message"]')
        return banner?.textContent?.includes('Saved to isolated test fixture')
      })()
    `, 6000)

    assert.ok(existsSync(fixtureFilePath), 'Isolated fixture file saved to disk')
    const savedDesktopFixture = JSON.parse(readFileSync(fixtureFilePath, 'utf8'))
    const savedDesktopPin = savedDesktopFixture.find((p) => Math.abs(p.lat - desktopAfterLat) < 0.001)
    assert.ok(savedDesktopPin, 'Dragged pin coordinates saved to isolated fixture file')
    assert.equal(savedDesktopPin.photoId, 'tl-23', 'Attached photo tl-23 saved in fixture file')
    console.log('  ✓ Dragged coordinates and attached photo confirmed in savedPins.fixture.json')

    // Reload and confirm persistence
    await cdp.send('Page.navigate', { url: `http://localhost:${serverPort}/map?fixture=1` })
    await cdp.waitFor('document.readyState === "complete"')
    await cdp.waitFor('document.querySelectorAll(".custom-map-pin").length === 2', 8000)

    // Select the second (dragged) pin
    await cdp.eval(`document.querySelectorAll('[role="listbox"] button')[1]?.click()`)
    await cdp.waitFor(`Boolean(document.querySelector('button[aria-label*="Open photo viewer"]'))`, 6000)

    const reloadedDesktopLat = parseFloat(await cdp.eval(`
      (() => {
        const text = document.querySelector('div.bg-field .font-mono')?.textContent || ''
        const match = text.match(/([0-9.]+)° N/)
        return match ? match[1] : '0'
      })()
    `))
    assert.ok(Math.abs(reloadedDesktopLat - desktopAfterLat) < 0.001, 'Reload preserved desktop dragged latitude')
    console.log('  ✓ Desktop dragged coordinates and attached frame persisted after reload')

    // -------------------------------------------------------------------------
    // SUITE 3B: Mobile Touch-Emulated Marker Drag & Persistence (Isolated Fixture)
    // -------------------------------------------------------------------------
    console.log('\n--- Suite 3B: Mobile Touch-Emulated Marker Drag & Persistence (Isolated Fixture) ---')
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 390,
      height: 844,
      deviceScaleFactor: 3,
      mobile: true,
      hasTouch: true,
    })
    await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 })

    // Reload mobile with fixture
    await cdp.send('Page.navigate', { url: `http://localhost:${serverPort}/map?fixture=1` })
    await cdp.waitFor('document.readyState === "complete"')
    await cdp.waitFor('document.querySelectorAll(".custom-map-pin").length === 2', 8000)

    // Open Owner Editor bottom sheet on mobile
    await cdp.eval(`document.querySelector('button[aria-label="Toggle owner edit mode"]')?.click()`)
    await cdp.waitFor(`Boolean(document.querySelector('aside[aria-label="Local Map Pin Editor"]'))`)

    // Select the first seed pin to drag via touch
    await cdp.eval(`document.querySelectorAll('[role="listbox"] button')[0]?.click()`)
    await new Promise((r) => setTimeout(r, 400))

    const touchBeforeLat = parseFloat(await cdp.eval(`document.querySelectorAll('aside input[type="number"]')[0]?.value`))
    const touchBeforeLng = parseFloat(await cdp.eval(`document.querySelectorAll('aside input[type="number"]')[1]?.value`))
    console.log(`  • Touch drag initial coordinates: lat=${touchBeforeLat.toFixed(5)}, lng=${touchBeforeLng.toFixed(5)}`)

    // Perform emulated touch drag on mobile
    await dragMarkerWithTouch(cdp, 70, 65)

    // Capture coordinates AFTER touch drag
    await cdp.waitFor(`
      (() => {
        const lat = parseFloat(document.querySelectorAll('aside input[type="number"]')[0]?.value || '0')
        return Math.abs(lat - ${touchBeforeLat}) > 0.001
      })()
    `, 5000)

    const touchAfterLat = parseFloat(await cdp.eval(`document.querySelectorAll('aside input[type="number"]')[0]?.value`))
    const touchAfterLng = parseFloat(await cdp.eval(`document.querySelectorAll('aside input[type="number"]')[1]?.value`))
    console.log(`  • Touch drag updated coordinates: lat=${touchAfterLat.toFixed(5)}, lng=${touchAfterLng.toFixed(5)}`)

    const touchLatDiff = Math.abs(touchAfterLat - touchBeforeLat)
    const touchLngDiff = Math.abs(touchAfterLng - touchBeforeLng)
    assert.ok(touchLatDiff > 0.001, `Latitude changed after touch drag (Δlat=${touchLatDiff.toFixed(5)})`)
    assert.ok(touchLngDiff > 0.001, `Longitude changed after touch drag (Δlng=${touchLngDiff.toFixed(5)})`)
    console.log(`  ✓ Touch-emulated drag verified: Δlat=${touchLatDiff.toFixed(5)}, Δlng=${touchLngDiff.toFixed(5)}`)

    // Save to isolated fixture
    await cdp.eval(`
      (() => {
        const saveBtn = Array.from(document.querySelectorAll('aside button')).find(b => b.textContent.includes('Save to Repo JSON'))
        saveBtn?.click()
      })()
    `)
    await cdp.waitFor(`
      (() => {
        const banner = document.querySelector('[data-testid="status-message"]')
        return banner?.textContent?.includes('Saved to isolated test fixture')
      })()
    `, 6000)

    const savedTouchFixture = JSON.parse(readFileSync(fixtureFilePath, 'utf8'))
    const savedTouchPin = savedTouchFixture.find((p) => Math.abs(p.lat - touchAfterLat) < 0.001)
    assert.ok(savedTouchPin, 'Touch-dragged pin coordinates saved to isolated fixture file')
    console.log('  ✓ Touch-dragged coordinates confirmed in savedPins.fixture.json')

    // Reload mobile and confirm persistence
    await cdp.send('Page.navigate', { url: `http://localhost:${serverPort}/map?fixture=1` })
    await cdp.waitFor('document.readyState === "complete"')
    await cdp.waitFor('document.querySelectorAll(".custom-map-pin").length === 2', 8000)

    await cdp.eval(`document.querySelectorAll('[role="listbox"] button')[0]?.click()`)
    await new Promise((r) => setTimeout(r, 400))

    const reloadedTouchLat = parseFloat(await cdp.eval(`
      (() => {
        const text = document.querySelector('div.bg-field .font-mono')?.textContent || ''
        const match = text.match(/([0-9.]+)° N/)
        return match ? match[1] : '0'
      })()
    `))
    assert.ok(Math.abs(reloadedTouchLat - touchAfterLat) < 0.001, 'Reload preserved touch dragged latitude')
    console.log('  ✓ Touch-dragged coordinates persisted after mobile reload')

    // Verify Justin's mapPins.json remains 100% untouched
    assert.equal(readFileSync('src/data/mapPins.json', 'utf8'), initialRepoPins)
    console.log("  ✓ Repository integrity verified: Justin's src/data/mapPins.json remained 100% intact")

    // Clean up fixture draft from localStorage
    await cdp.eval(`localStorage.removeItem('jjm_map_pins_fixture')`)
    console.log('  ✓ Fixture cleanup complete')

    // -------------------------------------------------------------------------
    // SUITE 4: Public Production Build Exclusion
    // -------------------------------------------------------------------------
    console.log('\n--- Suite 4: Public Production Build Exclusion ---')
    const distDir = path.resolve('dist/assets')
    const jsFiles = readdirSync(distDir).filter((f) => f.endsWith('.js'))
    let fullBundle = ''
    for (const file of jsFiles) {
      fullBundle += readFileSync(path.join(distDir, file), 'utf8')
    }

    assert.equal(fullBundle.includes('Local Owner Mode'), false, 'Production bundle must not contain "Local Owner Mode"')
    assert.equal(fullBundle.includes('Map Pin Editor'), false, 'Production bundle must not contain "Map Pin Editor"')
    assert.equal(fullBundle.includes('/api/save-pins'), false, 'Production bundle must not contain "/api/save-pins"')
    console.log('  ✓ Public production build bundles strictly exclude editor code and dev endpoints')

    console.log('\n=== ALL BROWSER QA TESTS PASSED SUCCESSFULLY ===\n')
  } finally {
    if (cdp) await cdp.close().catch(() => {})
    browserProc.kill('SIGTERM')
    await viteServer.close()
    setTimeout(() => {
      if (existsSync(userDataDir)) {
        try {
          rmSync(userDataDir, { recursive: true, force: true })
        } catch {}
      }
    }, 1200)
  }
}

runLiveBrowserQA().catch((err) => {
  console.error('Browser QA Failed:', err)
  process.exit(1)
})
