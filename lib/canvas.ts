/** Canvas helpers that work in a page and in a worker. */

import { Told } from '@/lib/errors'

export type AnyCanvas = HTMLCanvasElement | OffscreenCanvas
export type AnyContext = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D

/** iOS refuses canvases above about 16.7 million pixels, so nothing here goes past that. */
export const MAX_CANVAS_PIXELS = 16_000_000

export function makeCanvas(width: number, height: number): AnyCanvas {
  const w = Math.max(1, Math.round(width))
  const h = Math.max(1, Math.round(height))
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    return canvas
  }
  return new OffscreenCanvas(w, h)
}

export function context2d(canvas: AnyCanvas, readBack = false): AnyContext {
  const ctx = canvas.getContext('2d', { willReadFrequently: readBack }) as AnyContext | null
  if (!ctx) throw new Told('This browser could not open a drawing surface.')
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  return ctx
}

/** Free the pixels now instead of waiting for garbage collection. Phones run out quickly. */
export function releaseCanvas(canvas: AnyCanvas) {
  canvas.width = 0
  canvas.height = 0
}

export async function canvasToBlob(canvas: AnyCanvas, type: string, quality?: number): Promise<Blob> {
  const blob =
    'convertToBlob' in canvas
      ? await canvas.convertToBlob({ type, quality })
      : await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality))
  if (!blob) throw new Told('This browser could not save the picture.')
  // A browser that cannot write the asked type quietly returns PNG instead.
  if (blob.type !== type) throw new Told(`This browser cannot save ${type.replace('image/', '').toUpperCase()} files.`)
  return blob
}

/** Shrink in halves first. One big jump skips pixels in some browsers and looks jagged. */
export function drawScaled(
  source: AnyCanvas | ImageBitmap,
  sx: number,
  sy: number,
  sw: number,
  sh: number,
  width: number,
  height: number
): AnyCanvas {
  let current: AnyCanvas | ImageBitmap = source
  let [x, y, w, h] = [sx, sy, sw, sh]
  while (w / width > 2 && h / height > 2) {
    const nextW = Math.max(width, Math.ceil(w / 2))
    const nextH = Math.max(height, Math.ceil(h / 2))
    const step = makeCanvas(nextW, nextH)
    context2d(step).drawImage(current as CanvasImageSource, x, y, w, h, 0, 0, nextW, nextH)
    if (current !== source) releaseCanvas(current as AnyCanvas)
    current = step
    ;[x, y, w, h] = [0, 0, nextW, nextH]
  }
  const out = makeCanvas(width, height)
  context2d(out).drawImage(current as CanvasImageSource, x, y, w, h, 0, 0, out.width, out.height)
  if (current !== source) releaseCanvas(current as AnyCanvas)
  return out
}
