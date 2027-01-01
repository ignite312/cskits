import { makeCanvas, context2d, canvasToBlob, type AnyCanvas } from '@/lib/canvas'

/** A made-up photo: soft colours, shapes and a little grain, so it compresses like a real one. */
export function scene(width: number, height: number, grain = 10): AnyCanvas {
  const canvas = makeCanvas(width, height)
  const ctx = context2d(canvas, true)
  const image = ctx.getImageData(0, 0, width, height)
  let seed = 7
  const noise = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff - 0.5) * grain
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4
      const wave = Math.sin((x / width) * 9) * Math.cos((y / height) * 7)
      const inside = (x - width / 2) ** 2 + (y - height / 2) ** 2 < (Math.min(width, height) / 4) ** 2
      const n = noise()
      image.data[i] = (inside ? 190 : 90 + wave * 60) + n
      image.data[i + 1] = (inside ? 120 : 130 + wave * 50) + n
      image.data[i + 2] = (inside ? 70 : 160 - wave * 40) + n
      image.data[i + 3] = 255
    }
  }
  ctx.putImageData(image, 0, 0)
  return canvas
}

export async function fileFrom(canvas: AnyCanvas, name: string, type: string, quality = 0.95): Promise<File> {
  return new File([await canvasToBlob(canvas, type, quality)], name, { type })
}

export async function bytesOf(blob: Blob): Promise<Uint8Array> {
  return new Uint8Array(await blob.arrayBuffer())
}

export async function pixelsOf(blob: Blob) {
  const bitmap = await createImageBitmap(blob)
  const canvas = makeCanvas(bitmap.width, bitmap.height)
  const ctx = context2d(canvas, true)
  ctx.drawImage(bitmap, 0, 0)
  return { width: bitmap.width, height: bitmap.height, data: ctx.getImageData(0, 0, bitmap.width, bitmap.height).data }
}
