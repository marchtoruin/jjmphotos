// Removes camera and lens serial numbers from photos without re-encoding them.
// Values are overwritten in place, so the image data and file size do not change.
import { Buffer } from 'node:buffer'
import { readdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'

const SERIAL_TAGS = new Set([0xa431, 0xa435, 0xc62f]) // body, lens, DNG camera serial
const MAKER_NOTE = 0x927c // camera-specific block that can repeat the serial
const SUB_IFDS = new Set([0x8769, 0x014a])
const TYPE_SIZES = [0, 1, 1, 2, 4, 8, 1, 1, 2, 4, 8, 4, 8, 4]
const XMP_SERIAL = /([\w-]+:\w*SerialNumber)(\s*=\s*"|\s*=\s*'|[^<>]*>)([^"'<>]*)/g
const IMAGE_FILE = /\.(jpe?g|png|webp|tiff?|avif)$/i

function isBlank(bytes) {
  return bytes.every((byte) => byte === 0 || byte === 0x20)
}

function scrubExif(tiff, found) {
  const order = tiff.toString('latin1', 0, 2)
  if (order !== 'II' && order !== 'MM') return
  const u16 = (at) => (order === 'II' ? tiff.readUInt16LE(at) : tiff.readUInt16BE(at))
  const u32 = (at) => (order === 'II' ? tiff.readUInt32LE(at) : tiff.readUInt32BE(at))
  const seen = new Set()
  const pending = [u32(4)]

  while (pending.length > 0) {
    const ifd = pending.pop()
    if (!ifd || seen.has(ifd) || ifd + 2 > tiff.length) continue
    seen.add(ifd)
    const count = u16(ifd)
    for (let i = 0; i < count; i += 1) {
      const entry = ifd + 2 + i * 12
      if (entry + 12 > tiff.length) break
      const tag = u16(entry)
      const items = u32(entry + 4)
      const size = (TYPE_SIZES[u16(entry + 2)] ?? 1) * items
      const start = size <= 4 ? entry + 8 : u32(entry + 8)
      if (SUB_IFDS.has(tag)) {
        for (let n = 0; n < Math.min(items, 16); n += 1) {
          if (start + n * 4 + 4 <= tiff.length) pending.push(u32(start + n * 4))
        }
      } else if (SERIAL_TAGS.has(tag) || tag === MAKER_NOTE) {
        const value = tiff.subarray(start, Math.min(start + size, tiff.length))
        if (isBlank(value)) continue
        found.push(tag === MAKER_NOTE ? '' : value.toString('latin1').replace(/\0/g, '').trim())
        value.fill(0)
      }
    }
    const next = ifd + 2 + count * 12
    if (next + 4 <= tiff.length) pending.push(u32(next))
  }
}

function scrubXmp(segment, found) {
  const text = segment.toString('latin1')
  const cleaned = text.replace(XMP_SERIAL, (match, name, separator, value) => {
    if (!value.trim()) return match
    found.push(value.trim())
    return name + separator + ' '.repeat(value.length)
  })
  if (cleaned !== text) segment.write(cleaned, 'latin1')
}

/**
 * Returns the photo with serial numbers blanked. Throws for other image formats
 * that carry metadata, because this cannot confirm that they are clean.
 * @param {Uint8Array} input
 * @returns {{ data: Buffer, changed: boolean }}
 */
export function scrubSerials(input) {
  const data = Buffer.from(input)
  if (data[0] !== 0xff || data[1] !== 0xd8) {
    const start = data.toString('latin1', 0, 4)
    if (start === 'II*\0' || start === 'MM\0*' || /Exif|eXIf|EXIF|iTXt|zTXt|SerialNumber|ns\.adobe\.com/.test(data.toString('latin1'))) {
      throw new Error('This photo has embedded details that cannot be checked for a camera serial number. Export it as a JPEG and try again.')
    }
    return { data, changed: false }
  }

  const found = []
  let at = 2
  while (at + 4 <= data.length && data[at] === 0xff) {
    const marker = data[at + 1]
    if (marker === 0xff) { at += 1; continue }
    if (marker === 0xda || marker === 0xd9) break
    const end = at + 2 + data.readUInt16BE(at + 2)
    if (marker === 0xe1) {
      const segment = data.subarray(at + 4, end)
      if (segment.toString('latin1', 0, 6) === 'Exif\0\0') scrubExif(segment.subarray(6), found)
      else scrubXmp(segment, found)
    }
    at = end
  }

  // Embedded previews can repeat the same value outside the main metadata.
  // Skip placeholders such as 0000000000, which also occur in unrelated data.
  for (const serial of new Set(found.filter((value) => value.length >= 8 && new Set(value).size > 1))) {
    const bytes = Buffer.from(serial, 'latin1')
    for (let hit = data.indexOf(bytes); hit !== -1; hit = data.indexOf(bytes, hit)) {
      data.fill(0x20, hit, hit + bytes.length)
    }
  }
  return { data, changed: found.length > 0 }
}

/** @param {string} file */
export function isImageFile(file) {
  return IMAGE_FILE.test(file)
}

const UPLOAD_PATH = /^photos\/(?:originals|hero)\/(?:[^/\\:]+\/)*[^/\\:]+$/

/**
 * Checks that uploads only go to the photo folders, then removes serial numbers.
 * @param {unknown} files
 * @returns {{ path: string, data: Buffer }[]}
 */
export function preparePhotoUploads(files = []) {
  if (!Array.isArray(files)) throw new Error('Invalid photo upload.')
  return files.map((file) => {
    if (
      typeof file?.path !== 'string' || !UPLOAD_PATH.test(file.path) || !isImageFile(file.path) ||
      file.path.split('/').some((segment) => segment === '.' || segment === '..') ||
      typeof file.contentBase64 !== 'string'
    ) {
      throw new Error('Invalid photo upload.')
    }
    return { path: file.path, data: scrubSerials(Buffer.from(file.contentBase64, 'base64')).data }
  })
}

/** Cleans every photo under a folder and returns the files that changed. */
export async function scrubPhotoFolder(root) {
  const entries = await readdir(root, { withFileTypes: true, recursive: true })
  const changed = []
  for (const entry of entries) {
    if (!entry.isFile() || !isImageFile(entry.name)) continue
    const file = path.join(entry.parentPath, entry.name)
    let result
    try {
      result = scrubSerials(await readFile(file))
    } catch (error) {
      throw new Error(`${path.relative(root, file)}: ${error.message}`)
    }
    if (result.changed) {
      await writeFile(file, result.data)
      changed.push(path.relative(root, file))
    }
  }
  return changed
}
