import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import test from 'node:test'

test('Map seed locations data integrity', async () => {
  const content = await readFile('src/data/mapPins.json', 'utf8')
  const pins = JSON.parse(content)

  assert.equal(new Set(pins.map((pin) => pin.id)).size, pins.length, 'Pin IDs must be unique')

  const expectedSeeds = [
    { id: 'narbeck-wetland', lat: 47.93515, lng: -122.26048, hasLens: true },
    { id: 'mukilteo-lighthouse', lat: 47.94578, lng: -122.30772 },
    { id: 'edmonds-waterfront', lat: 47.81304, lng: -122.38231 },
    { id: 'edmonds-kingston-ferry', lat: 47.795, lng: -122.495, isFerry: true },
    { id: 'carpenter-lake', lat: 47.80099, lng: -122.51201 },
    { id: 'washington-park-arboretum', lat: 47.63992, lng: -122.29447 },
    { id: 'deception-pass', lat: 48.40525, lng: -122.64469 },
    { id: 'columbia-river-gorge', lat: 45.69436, lng: -120.80604 },
    { id: 'akihabara', lat: 35.69836, lng: 139.77313, hasLens: true },
    { id: 'pin-mwqzembd', lat: 47.81306, lng: -122.38444, isFerry: true },
  ]

  for (const exp of expectedSeeds) {
    const found = pins.find((p) => p.id === exp.id)
    assert.ok(found, `Pin "${exp.id}" must exist`)
    assert.ok(Math.abs(found.lat - exp.lat) < 0.001, `Pin "${exp.id}" latitude matches approximate seed`)
    assert.ok(Math.abs(found.lng - exp.lng) < 0.001, `Pin "${exp.id}" longitude matches approximate seed`)
    assert.ok(found.title, `Pin "${exp.id}" must have a title`)
    assert.ok(found.date, `Pin "${exp.id}" must have original precision date`)
    if (exp.isFerry) {
      assert.equal(found.isFerry, true, 'Ferry pin must be flagged as ferry waypoint')
    }
  }

  // Check no home or girlfriend references
  const fullText = JSON.stringify(pins).toLowerCase()
  assert.equal(fullText.includes('home'), false, 'Pins must not contain home address')
  assert.equal(fullText.includes('girlfriend'), false, 'Pins must not contain girlfriend references')

  // Check attached frames resolve
  const tsContent = await readFile('src/data/photos.generated.ts', 'utf8')
  for (const pin of pins) {
    if (pin.photoId) {
      assert.ok(tsContent.includes(`"id": "${pin.photoId}"`), `Photo ${pin.photoId} must exist in generated photos`)
    }
  }
})

test('Metadata and frame attachment verification', async () => {
  const content = await readFile('src/data/mapPins.json', 'utf8')
  const pins = JSON.parse(content)

  const narbeck = pins.find((p) => p.id === 'narbeck-wetland')
  assert.ok(narbeck, 'Narbeck Wetland pin exists')
  assert.equal(narbeck.photoId, 'tl-23', 'Narbeck Wetland attached frame is tl-23')
  assert.equal(narbeck.date, 'Oct 11, 2026', 'Narbeck date matches original shoot date')
  assert.equal(narbeck.lens, '70mm f/2.8', 'Narbeck lens is 70mm f/2.8')

  const edmonds = pins.find((pin) => pin.id === 'edmonds-waterfront')
  assert.equal(edmonds.photoId, 'tl-15', 'Edmonds uses the selected portfolio frame')
  assert.equal(edmonds.date, 'Oct 2, 2026', 'Edmonds date matches the photo metadata')
  assert.equal(edmonds.lens, 'Canon RF 28-70mm F2.8 IS STM', 'Edmonds lens matches the photo metadata')
  const edmondsFerry = pins.find((pin) => pin.id === 'pin-mwqzembd')
  assert.equal(edmondsFerry.note, 'Beach and Birds')
  assert.equal(edmondsFerry.photoId, 'map-edmonds-ferry')
})

test('Lightbox hides carousel controls when single photo', async () => {
  const content = await readFile('src/components/Lightbox.tsx', 'utf8')
  assert.ok(
    content.includes('photos.length > 1'),
    'Lightbox must conditionally render navigation buttons when photos.length > 1',
  )
})

test('Production build bundle excludes local editor code', async () => {
  const distDir = path.resolve('dist/assets')
  const files = await readdir(distDir)
  const jsFiles = files.filter((f) => f.endsWith('.js'))
  assert.ok(jsFiles.length > 0, 'Production JS bundles exist in dist/assets')

  let bundleText = ''
  for (const file of jsFiles) {
    bundleText += await readFile(path.join(distDir, file), 'utf8')
  }

  assert.equal(bundleText.includes('Local Owner Mode'), false, 'Production bundle must not contain editor header')
  assert.equal(bundleText.includes('Map Pin Editor'), false, 'Production bundle must not contain editor title')
  assert.equal(bundleText.includes('/api/save-pins'), false, 'Production bundle must not contain dev save endpoint')
})
