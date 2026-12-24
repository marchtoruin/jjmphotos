import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import sharp from 'sharp'
import { preparePhotoUploads, scrubPhotoFolder, scrubSerials } from './photo-privacy.mjs'

const BODY = 'TESTBODY1234'
const LENS = 'TESTLENS5678'
const XMP = `<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description xmlns:aux="http://ns.adobe.com/exif/1.0/aux/" aux:SerialNumber="${BODY}" aux:Lens="RF 28-70mm"><aux:LensSerialNumber>${LENS}</aux:LensSerialNumber></rdf:Description></rdf:RDF></x:xmpmeta>`

const photo = (format = 'jpeg') => sharp({ create: { width: 32, height: 24, channels: 3, background: '#3a5a7a' } })
  .withExif({ IFD0: { Model: 'Test Camera' }, IFD2: { BodySerialNumber: BODY, LensSerialNumber: LENS, LensModel: 'RF 28-70mm' } })
  .withXmp(XMP)
  .toFormat(format)
  .toBuffer()

test('Serial numbers are removed without changing the image or other details', async () => {
  const original = await photo()
  assert.ok(original.includes(BODY) && original.includes(LENS))
  const { data, changed } = scrubSerials(original)

  assert.equal(changed, true)
  assert.ok(!data.includes(BODY) && !data.includes(LENS))
  assert.ok(data.includes('Test Camera') && data.includes('RF 28-70mm'))
  assert.equal(data.length, original.length)
  assert.deepEqual(await sharp(data).raw().toBuffer(), await sharp(original).raw().toBuffer())
  assert.equal(scrubSerials(data).changed, false)
})

test('Uploads are cleaned, and formats that cannot be checked are refused', async () => {
  const [upload] = preparePhotoUploads([
    { path: 'photos/originals/Photo Drop/a.jpg', contentBase64: (await photo()).toString('base64') },
  ])
  assert.ok(!upload.data.includes(BODY) && !upload.data.includes(LENS))
  for (const format of ['png', 'webp', 'tiff', 'avif']) {
    const bytes = await photo(format)
    assert.throws(() => scrubSerials(bytes), /Export it as a JPEG/, format)
  }
})

test('Folder cleaning rewrites only photos that need it', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'photo-privacy-'))
  try {
    await writeFile(path.join(root, 'a.jpg'), await photo())
    assert.deepEqual(await scrubPhotoFolder(root), ['a.jpg'])
    assert.ok(!(await readFile(path.join(root, 'a.jpg'))).includes(BODY))
    assert.deepEqual(await scrubPhotoFolder(root), [])
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
