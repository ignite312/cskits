import { canvasToBlob, context2d, drawScaled, releaseCanvas, type AnyCanvas } from '@/lib/canvas'
import { bytesToBlob } from '@/lib/files'
import { setJpegDpi } from './jpeg'
import { encodePalettePng, optimizePng, setPngDpi } from './png'
import { onWhite } from './reencode'

export type PhotoFormat = 'jpg' | 'png' | 'webp'

export const MIME: Record<PhotoFormat, string> = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' }

export type Encoded = {
  blob: Blob
  /** 0 to 1, or null when no detail was given up. */
  quality: number | null
  /** False when the file could not be made small enough. */
  fits: boolean
}

const bytesOf = async (blob: Blob) => new Uint8Array(await blob.arrayBuffer())

async function lossy(canvas: AnyCanvas, format: 'jpg' | 'webp', quality: number, dpi?: number): Promise<Blob> {
  const blob = await canvasToBlob(canvas, MIME[format], quality)
  if (format !== 'jpg' || !dpi) return blob
  return bytesToBlob(setJpegDpi(await bytesOf(blob), dpi), MIME.jpg)
}

/** Best quality whose file is no bigger than `limit`. Tries about seven saves. */
export async function searchQuality(save: (quality: number) => Promise<Blob>, limit: number, top: number, bottom: number) {
  const best = await save(top)
  if (best.size <= limit) return { blob: best, quality: top, fits: true }
  const worst = await save(bottom)
  if (worst.size > limit) return { blob: worst, quality: bottom, fits: false }
  let good = { blob: worst, quality: bottom, fits: true }
  let low = bottom
  let high = top
  for (let i = 0; i < 6; i++) {
    const middle = (low + high) / 2
    const blob = await save(middle)
    if (blob.size <= limit) {
      good = { blob, quality: middle, fits: true }
      low = middle
    } else high = middle
  }
  return good
}

/** Save the canvas without changing its width or height. */
export async function encodePhoto(canvas: AnyCanvas, format: PhotoFormat, maxBytes: number | null, dpi?: number): Promise<Encoded> {
  if (format === 'png') {
    const full = optimizePng(await bytesOf(await canvasToBlob(canvas, MIME.png)))
    const png = bytesToBlob(dpi ? setPngDpi(full, dpi) : full, MIME.png)
    if (!maxBytes || png.size <= maxBytes) return { blob: png, quality: null, fits: true }
    const { width, height } = canvas
    const { data } = context2d(canvas, true).getImageData(0, 0, width, height)
    let blob = png
    for (const colors of [256, 128, 64, 32, 16]) {
      const next = bytesToBlob(encodePalettePng(data, width, height, colors, dpi), MIME.png)
      if (next.size < blob.size) blob = next
      if (blob.size <= maxBytes) return { blob, quality: colors / 256, fits: true }
    }
    return { blob, quality: 16 / 256, fits: false }
  }
  const flat = format === 'jpg' ? onWhite(canvas) : canvas
  try {
    if (!maxBytes) return { blob: await lossy(flat, format, 0.92, dpi), quality: 0.92, fits: true }
    return await searchQuality((q) => lossy(flat, format, q, dpi), maxBytes, 0.95, 0.1)
  } finally {
    if (flat !== canvas) releaseCanvas(flat)
  }
}

/** Shrink a canvas so its long side is at most `edge`. Returns the same canvas when it already fits. */
export function shrinkTo(canvas: AnyCanvas, edge: number): AnyCanvas {
  const scale = edge / Math.max(canvas.width, canvas.height)
  if (scale >= 1) return canvas
  const w = Math.max(1, Math.round(canvas.width * scale))
  const h = Math.max(1, Math.round(canvas.height * scale))
  return drawScaled(canvas, 0, 0, canvas.width, canvas.height, w, h)
}
