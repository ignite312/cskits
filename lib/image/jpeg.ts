/** Lossless JPEG edits. None of these touch the picture data itself. */

type Segment = { marker: number; start: number; end: number }

type Parsed = { segments: Segment[]; end: number }

/** List the segments up to the end of the main picture. Returns null when the file is not a JPEG we understand. */
function parse(bytes: Uint8Array): Parsed | null {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return null
  const segments: Segment[] = []
  let at = 2
  while (at + 1 < bytes.length) {
    if (bytes[at] !== 0xff) return null
    while (bytes[at + 1] === 0xff) at++
    const marker = bytes[at + 1]
    if (marker === 0xd9) return { segments, end: at + 2 }
    if (at + 3 >= bytes.length) return null
    const length = (bytes[at + 2] << 8) | bytes[at + 3]
    let end = at + 2 + length
    if (marker === 0xda) {
      // Picture data follows with no length. It runs until a real marker.
      while (end + 1 < bytes.length) {
        if (bytes[end] === 0xff) {
          const next = bytes[end + 1]
          if (next !== 0x00 && next !== 0xff && !(next >= 0xd0 && next <= 0xd7)) break
        }
        end++
      }
    }
    if (length < 2 || end > bytes.length) return null
    segments.push({ marker, start: at, end })
    at = end
  }
  return null
}

function startsWith(bytes: Uint8Array, at: number, text: string): boolean {
  for (let i = 0; i < text.length; i++) if (bytes[at + i] !== text.charCodeAt(i)) return false
  return true
}

/** The camera's rotation note, 1 to 8. 1 means the picture is stored upright. */
export function readOrientation(bytes: Uint8Array): number {
  const parsed = parse(bytes)
  const exif = parsed?.segments.find((s) => s.marker === 0xe1 && startsWith(bytes, s.start + 4, 'Exif\0\0'))
  if (!exif) return 1
  const base = exif.start + 10
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const limit = exif.end
  if (base + 8 > limit) return 1
  const little = view.getUint16(base) === 0x4949
  const ifd = base + view.getUint32(base + 4, little)
  if (ifd + 2 > limit) return 1
  const count = view.getUint16(ifd, little)
  for (let i = 0; i < count; i++) {
    const entry = ifd + 2 + i * 12
    if (entry + 12 > limit) break
    if (view.getUint16(entry, little) === 0x0112) {
      const value = view.getUint16(entry + 8, little)
      return value >= 1 && value <= 8 ? value : 1
    }
  }
  return 1
}

/** Number of colour channels: 1 grey, 3 colour, 4 print colours (CMYK). */
export function readChannels(bytes: Uint8Array): number | null {
  const frame = parse(bytes)?.segments.find(
    (s) => s.marker >= 0xc0 && s.marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(s.marker)
  )
  return frame ? bytes[frame.start + 9] : null
}

function orientationSegment(orientation: number): Uint8Array {
  // The smallest valid EXIF block: one tag, the rotation.
  // prettier-ignore
  return new Uint8Array([
    0xff, 0xe1, 0x00, 0x22, 0x45, 0x78, 0x69, 0x66, 0, 0,
    0x4d, 0x4d, 0x00, 0x2a, 0, 0, 0, 8,
    0x00, 0x01, 0x01, 0x12, 0x00, 0x03, 0, 0, 0, 1, 0x00, orientation, 0, 0,
    0, 0, 0, 0,
  ])
}

/**
 * Drop hidden extras: camera details, location, embedded thumbnails and comments.
 * Every pixel, the colour profile and the rotation stay exactly as they were.
 * `inPdf` also drops the rotation note and extra pictures, because PDF readers ignore both.
 */
export function stripJpeg(bytes: Uint8Array, inPdf = false): Uint8Array {
  const parsed = parse(bytes)
  if (!parsed) return bytes
  // Some phones store an HDR layer after the picture. Removing it would change how the photo looks.
  const hasExtraPictures = parsed.segments.some((s) => s.marker === 0xe2 && startsWith(bytes, s.start + 4, 'MPF\0'))
  if (hasExtraPictures && !inPdf) return bytes

  const orientation = inPdf ? 1 : readOrientation(bytes)
  const parts: Uint8Array[] = [bytes.subarray(0, 2)]
  let wroteOrientation = orientation === 1
  for (const s of parsed.segments) {
    const isApp = s.marker >= 0xe0 && s.marker <= 0xef
    const keepApp =
      s.marker === 0xe0 ||
      s.marker === 0xee ||
      (s.marker === 0xe2 && startsWith(bytes, s.start + 4, 'ICC_PROFILE\0'))
    if (s.marker !== 0xe0 && !wroteOrientation) {
      parts.push(orientationSegment(orientation))
      wroteOrientation = true
    }
    if ((isApp && !keepApp) || s.marker === 0xfe) continue
    parts.push(bytes.subarray(s.start, s.end))
  }
  parts.push(new Uint8Array([0xff, 0xd9]))
  return join(parts)
}

/** Record the print size (dots per inch) in the file. Pixels are untouched. */
export function setJpegDpi(bytes: Uint8Array, dpi: number): Uint8Array {
  const parsed = parse(bytes)
  if (!parsed) return bytes
  const value = Math.round(dpi)
  // prettier-ignore
  const jfif = new Uint8Array([
    0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01,
    0x01, value >> 8, value & 0xff, value >> 8, value & 0xff, 0, 0,
  ])
  const rest = parsed.segments.filter((s) => s.marker !== 0xe0)
  return join([
    bytes.subarray(0, 2),
    jfif,
    ...rest.map((s) => bytes.subarray(s.start, s.end)),
    new Uint8Array([0xff, 0xd9]),
  ])
}

export function join(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((sum, p) => sum + p.length, 0))
  let at = 0
  for (const part of parts) {
    out.set(part, at)
    at += part.length
  }
  return out
}
