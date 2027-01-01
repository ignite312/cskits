import { canvasToBlob, context2d, makeCanvas, releaseCanvas, type AnyCanvas } from '@/lib/canvas'
import { baseName, bytesToBlob } from '@/lib/files'
import { decodeToCanvas } from './decode'
import { MIME, searchQuality, shrinkTo, type PhotoFormat } from './encode'
import { stripJpeg } from './jpeg'
import { encodePalettePng, optimizePng } from './png'
import { onWhite } from './reencode'

export type ImageLevel = 'exact' | 'clear' | 'small' | { target: number }

export type ImageResult = {
  blob: Blob
  name: string
  /** Only set when a size limit was asked for. */
  reached: boolean | null
  /** New width and height, when the picture had to be made smaller. */
  resized: { width: number; height: number } | null
  /** This PNG would be far smaller as a JPG, with no see-through parts lost. */
  betterAsJpg: boolean
}

const SMALL_EDGE = 1920

function formatOf(bytes: Uint8Array): PhotoFormat | null {
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return 'jpg'
  if (bytes[0] === 0x89 && bytes[1] === 0x50) return 'png'
  const tag = String.fromCharCode(...bytes.subarray(0, 4), ...bytes.subarray(8, 12))
  return tag === 'RIFFWEBP' ? 'webp' : null
}

/** An animated picture would lose its movement if it were saved again. */
function isAnimated(bytes: Uint8Array): boolean {
  const head = String.fromCharCode(...bytes.subarray(0, Math.min(bytes.length, 4096)))
  if (head.startsWith('GIF8')) return true
  return (head.startsWith('RIFF') && head.includes('ANIM')) || (head.startsWith('\x89PNG') && head.includes('acTL'))
}

function hasClearParts(canvas: AnyCanvas): boolean {
  const { data } = context2d(canvas, true).getImageData(0, 0, canvas.width, canvas.height)
  for (let i = 3; i < data.length; i += 4) if (data[i] < 255) return true
  return false
}

/** Safari can open WebP but not save it. */
function canSaveWebp(): Promise<boolean> {
  return canvasToBlob(makeCanvas(1, 1), MIME.webp).then(
    () => true,
    () => false
  )
}

/** Make a picture file smaller. Never returns a bigger file of the same kind than it was given. */
export async function compressImage(file: File, level: ImageLevel, asJpg = false): Promise<ImageResult> {
  const bytes = new Uint8Array(await file.arrayBuffer())
  const original = formatOf(bytes)
  const target = typeof level === 'object' ? level.target : null
  const keep = (reached: boolean | null = target === null ? null : file.size <= target): ImageResult => ({
    blob: file,
    name: file.name,
    reached,
    resized: null,
    betterAsJpg: false,
  })
  if (isAnimated(bytes)) return keep()
  const convert = asJpg && original !== 'jpg'
  if (target !== null && file.size <= target && !convert) return keep()

  const stem = baseName(file.name)
  const lossless = original === 'jpg' ? stripJpeg(bytes) : original === 'png' ? optimizePng(bytes) : bytes
  const packed = lossless.length < bytes.length ? bytesToBlob(lossless, file.type || MIME[original ?? 'jpg']) : file
  if (level === 'exact' && !convert && original) return { ...keep(), blob: packed }
  if (target !== null && packed.size <= target && !convert && original) return { ...keep(true), blob: packed }

  const canvas = await decodeToCanvas(file, file.name)
  const clear = original !== 'jpg' && hasClearParts(canvas)
  // Formats most sites refuse (HEIC, BMP, AVIF) come out as JPG, or PNG when they have see-through parts.
  const usable = original === 'webp' && !(await canSaveWebp()) ? null : original
  const format: PhotoFormat = convert ? 'jpg' : usable ?? (clear || level === 'exact' ? 'png' : 'jpg')
  const source = format === 'jpg' ? onWhite(canvas) : canvas
  if (source !== canvas) releaseCanvas(canvas)

  const save = async (from: AnyCanvas, quality: number): Promise<Blob> => {
    if (format !== 'png') return canvasToBlob(from, MIME[format], quality)
    const { data } = context2d(from, true).getImageData(0, 0, from.width, from.height)
    return bytesToBlob(encodePalettePng(data, from.width, from.height, Math.max(8, Math.round(quality * 256))), MIME.png)
  }

  let blob: Blob = packed
  let reached: boolean | null = null
  let final: AnyCanvas = source
  if (level === 'exact') {
    blob = format === 'png' ? bytesToBlob(optimizePng(new Uint8Array(await (await canvasToBlob(source, MIME.png)).arrayBuffer())), MIME.png) : await save(source, 0.95)
  } else if (level === 'clear') {
    blob = await save(source, format === 'png' ? 1 : 0.82)
  } else if (level === 'small') {
    final = shrinkTo(source, SMALL_EDGE)
    blob = await save(final, format === 'png' ? 0.5 : 0.6)
  } else {
    // Give up a little sharpness first. Give up width and height only when that is not enough.
    const edge = Math.max(source.width, source.height)
    for (let scale = 1; ; scale *= 0.8) {
      if (final !== source) releaseCanvas(final)
      final = scale === 1 ? source : shrinkTo(source, Math.max(64, Math.round(edge * scale)))
      const floor = scale > 0.35 ? 0.45 : 0.2
      const found = await searchQuality((q) => save(final, q), target!, format === 'png' ? 1 : 0.92, format === 'png' ? 0.12 : floor)
      blob = found.blob
      reached = found.fits
      if (found.fits || edge * scale <= 120) break
    }
  }

  const unusable = original === null && !/^image\/(jpeg|png|webp)$/.test(file.type)
  const smallest = convert || unusable ? blob : blob.size < packed.size ? blob : packed
  const width = final.width
  const height = final.height
  const resized = smallest === blob && final !== source ? { width, height } : null
  const type = smallest.type || MIME[format]
  const extension = type === 'image/jpeg' ? 'jpg' : type === 'image/png' ? 'png' : type === 'image/webp' ? 'webp' : null
  const result: ImageResult = {
    blob: smallest,
    name: smallest === packed || original === format || !extension ? file.name : `${stem}.${extension}`,
    reached: target === null ? null : smallest.size <= target || (reached ?? false),
    resized,
    betterAsJpg: false,
  }
  if (format === 'png' && original === 'png' && !clear) {
    const jpg = await canvasToBlob(onWhite(final), MIME.jpg, 0.82)
    result.betterAsJpg = jpg.size < smallest.size * 0.6
  }
  releaseCanvas(final)
  if (final !== source) releaseCanvas(source)
  return result
}
