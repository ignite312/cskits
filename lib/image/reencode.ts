import { canvasToBlob, context2d, drawScaled, makeCanvas, releaseCanvas, type AnyCanvas } from '@/lib/canvas'
import { bytesToBlob } from '@/lib/files'
import type { PictureEncoder } from '@/lib/pdf/compress'

/** Saves one picture from a PDF as a smaller JPEG, using the browser's own encoder. */
export const encodePicture: PictureEncoder = async (picture, width, height, edge, quality) => {
  const scale = Math.min(1, edge / Math.max(width, height), Math.sqrt(16_000_000 / (width * height)))
  const w = Math.max(1, Math.round(width * scale))
  const h = Math.max(1, Math.round(height * scale))

  let source: AnyCanvas | ImageBitmap
  if ('jpeg' in picture) {
    // The PDF holds the colour profile itself, so the numbers must pass through unconverted.
    source = await createImageBitmap(bytesToBlob(picture.jpeg, 'image/jpeg'), { colorSpaceConversion: 'none' })
    if (source.width !== width || source.height !== height) {
      source.close()
      return null
    }
  } else {
    const { data, channels } = picture.raw
    const pixels = new Uint8ClampedArray(width * height * 4)
    for (let i = 0, o = 0; o < pixels.length; i += channels, o += 4) {
      pixels[o] = data[i]
      pixels[o + 1] = channels === 3 ? data[i + 1] : data[i]
      pixels[o + 2] = channels === 3 ? data[i + 2] : data[i]
      pixels[o + 3] = 255
    }
    source = await createImageBitmap(new ImageData(pixels, width, height), { colorSpaceConversion: 'none' })
  }
  const canvas = drawScaled(source, 0, 0, width, height, w, h)
  source.close()
  const blob = await canvasToBlob(canvas, 'image/jpeg', quality)
  releaseCanvas(canvas)
  return { jpeg: new Uint8Array(await blob.arrayBuffer()), width: w, height: h }
}

/** White behind see-through parts, because JPG has no transparency and would turn them black. */
export function onWhite(source: AnyCanvas): AnyCanvas {
  const canvas = makeCanvas(source.width, source.height)
  const ctx = context2d(canvas)
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(source as CanvasImageSource, 0, 0)
  return canvas
}
