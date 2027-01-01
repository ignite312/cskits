import { makeCanvas, context2d, canvasToBlob, type AnyCanvas } from '@/lib/canvas'
import type { Corners } from '@/lib/image/corners'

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

/** A made-up photo of a written sheet on a wooden table, in uneven light. The corners are where the sheet really is. */
export function sheetOnTable(corners: Corners, width = 900, height = 1200, { ink = '#1c2440', shade = 0.5 } = {}): AnyCanvas {
  const canvas = makeCanvas(width, height)
  const ctx = context2d(canvas, true)
  ctx.fillStyle = '#6b4a33'
  ctx.fillRect(0, 0, width, height)
  for (let i = 0; i < 40; i++) {
    ctx.fillStyle = i % 2 ? 'rgba(255, 220, 170, 0.08)' : 'rgba(0, 0, 0, 0.1)'
    ctx.fillRect(0, (i * height) / 40, width, 5 + (i % 7) * 3)
  }
  const [a, b, c, d] = corners.map(([x, y]) => [x * width, y * height])
  /** Close enough to how a flat sheet looks in a photo: u across, v down. */
  const on = (u: number, v: number) => [0, 1].map((n) => (a[n] * (1 - u) + b[n] * u) * (1 - v) + (d[n] * (1 - u) + c[n] * u) * v) as [number, number]
  const shape = (...points: [number, number][]) => {
    ctx.beginPath()
    points.forEach(([u, v], i) => (i ? ctx.lineTo(...on(u, v)) : ctx.moveTo(...on(u, v))))
    ctx.closePath()
    ctx.fill()
  }
  ctx.fillStyle = '#f3efe4'
  shape([0, 0], [1, 0], [1, 1], [0, 1])
  for (let row = 0; row < 18; row++) {
    for (let word = 0; word < 6; word++) {
      ctx.fillStyle = row === 4 ? '#c22a2a' : ink
      const [u, v] = [0.12 + word * 0.13, 0.12 + row * 0.042]
      shape([u, v], [u + 0.09, v], [u + 0.09, v + 0.007], [u, v + 0.007])
    }
  }
  const light = ctx.createLinearGradient(0, 0, width, height)
  light.addColorStop(0, 'rgba(0, 0, 0, 0)')
  light.addColorStop(1, `rgba(0, 0, 0, ${shade})`)
  ctx.fillStyle = light
  ctx.fillRect(0, 0, width, height)
  return canvas
}
