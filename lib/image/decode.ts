import { Told } from '@/lib/errors'
import { MAX_CANVAS_PIXELS, context2d, makeCanvas, type AnyCanvas } from '@/lib/canvas'

export class UnreadableImageError extends Told {
  constructor(name: string) {
    super(
      /\.hei[cf]$/i.test(name)
        ? `This browser can't open HEIC photos. Save ${name} as JPG first, or open this page in Safari.`
        : `${name} could not be opened as a picture.`
    )
    this.name = 'UnreadableImageError'
  }
}

/** Decode a picture the right way up, following the camera's rotation note. */
export async function decodeImage(file: Blob, name = 'This file'): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(file, { imageOrientation: 'from-image' })
  } catch {
    throw new UnreadableImageError(name)
  }
}

export function fitWithin(width: number, height: number, maxPixels = MAX_CANVAS_PIXELS, maxEdge = Infinity) {
  const scale = Math.min(1, Math.sqrt(maxPixels / (width * height)), maxEdge / Math.max(width, height))
  return { width: Math.max(1, Math.floor(width * scale)), height: Math.max(1, Math.floor(height * scale)), scale }
}

export async function decodeToCanvas(file: Blob, name?: string): Promise<AnyCanvas> {
  const bitmap = await decodeImage(file, name)
  const size = fitWithin(bitmap.width, bitmap.height)
  const canvas = makeCanvas(size.width, size.height)
  context2d(canvas, true).drawImage(bitmap, 0, 0, size.width, size.height)
  bitmap.close()
  return canvas
}
