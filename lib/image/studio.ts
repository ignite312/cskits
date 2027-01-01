import { Told } from '@/lib/errors'
import { context2d, drawScaled, makeCanvas, releaseCanvas, type AnyCanvas } from '@/lib/canvas'
import type { Box, Turn } from './crop'
import { cleanRim, inkAlpha, personAlpha, plainAlpha, resizeMap, subjectBounds, type Method } from './cutout'
import { PERSON_SIZE, readWeights, runPersonNet } from './person-net'

/** Canvas work for the photo studio. */

export type Background =
  | { kind: 'keep' }
  | { kind: 'clear' }
  | { kind: 'colour'; colour: string }
  | { kind: 'blur' }
  | { kind: 'picture'; picture: AnyCanvas }

/** x and y are shares of the picture's width and height, size is a share of its long side. */
export type Stroke = { keep: boolean; size: number; points: [number, number][] }

const MASK_EDGE = 1600

export function turnCanvas(source: AnyCanvas, turn: Turn): AnyCanvas {
  const { width, height } = source
  const canvas = turn === 'mirror' ? makeCanvas(width, height) : makeCanvas(height, width)
  const ctx = context2d(canvas)
  if (turn === 'mirror') ctx.setTransform(-1, 0, 0, 1, width, 0)
  else if (turn === 'right') ctx.setTransform(0, 1, -1, 0, height, 0)
  else ctx.setTransform(0, -1, 1, 0, 0, width)
  ctx.drawImage(source as CanvasImageSource, 0, 0)
  return canvas
}

let weights: Promise<Float32Array> | null = null

export function loadPersonWeights(): Promise<Float32Array> {
  weights ??= fetch('/models/person.bin').then(async (response) => {
    if (!response.ok) throw new Told('The cut-out helper could not be loaded. Check your connection and try again.')
    return readWeights(await response.arrayBuffer())
  })
  weights.catch(() => (weights = null))
  return weights
}

function readPixels(source: AnyCanvas, x: number, y: number, w: number, h: number, toW: number, toH: number) {
  const small = drawScaled(source, x, y, w, h, toW, toH)
  const { data } = context2d(small, true).getImageData(0, 0, toW, toH)
  releaseCanvas(small)
  return data
}

/** Look once at the whole picture, then again at just the person, for a finer outline. */
export function findPerson(source: AnyCanvas, net: Float32Array): { map: Float32Array; found: boolean } {
  const S = PERSON_SIZE
  const { width, height } = source
  const whole = runPersonNet(readPixels(source, 0, 0, width, height, S, S), net)
  const bounds = subjectBounds(whole, S, S)
  if (!bounds || bounds.w * bounds.h < 0.004) return { map: whole, found: false }
  const pad = 0.12
  const x = Math.max(0, bounds.x - bounds.w * pad)
  const y = Math.max(0, bounds.y - bounds.h * pad)
  const w = Math.min(1, bounds.x + bounds.w * (1 + pad)) - x
  const h = Math.min(1, bounds.y + bounds.h * (1 + pad)) - y
  if (w * h > 0.8) return { map: whole, found: true }

  const close = runPersonNet(readPixels(source, x * width, y * height, w * width, h * height, S, S), net)
  const size = S * 2
  const map = resizeMap(whole, S, S, size, size)
  const [px, py] = [Math.round(x * size), Math.round(y * size)]
  const [pw, ph] = [Math.min(size - px, Math.round(w * size)), Math.min(size - py, Math.round(h * size))]
  const detail = resizeMap(close, S, S, pw, ph)
  for (let j = 0; j < ph; j++) for (let i = 0; i < pw; i++) map[(py + j) * size + px + i] = detail[j * pw + i]
  return { map, found: true }
}

/** Make the cut-out as a canvas whose transparency says what stays. `amount` is the slider, 0 to 1. */
export async function makeMask(source: AnyCanvas, method: Method, amount: number, person: Float32Array | null): Promise<AnyCanvas> {
  const scale = Math.min(1, MASK_EDGE / Math.max(source.width, source.height))
  const w = Math.max(1, Math.round(source.width * scale))
  const h = Math.max(1, Math.round(source.height * scale))
  const pixels = readPixels(source, 0, 0, source.width, source.height, w, h)
  let alpha: Float32Array
  if (method === 'person') alpha = personAlpha(person!, Math.sqrt(person!.length), pixels, w, h, amount * 2 - 1)
  else if (method === 'plain') alpha = plainAlpha(pixels, w, h, amount)
  else alpha = inkAlpha(pixels, w, h, amount)
  const image = new ImageData(w, h)
  for (let i = 0; i < alpha.length; i++) image.data[i * 4 + 3] = Math.round(alpha[i] * 255)
  const mask = makeCanvas(w, h)
  context2d(mask, true).putImageData(image, 0, 0)
  return mask
}

/** Paint the person's own corrections on top of the automatic cut-out. */
export function paintStrokes(mask: AnyCanvas, strokes: Stroke[]): AnyCanvas {
  const canvas = makeCanvas(mask.width, mask.height)
  const ctx = context2d(canvas, true)
  ctx.drawImage(mask as CanvasImageSource, 0, 0)
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  for (const stroke of strokes) {
    ctx.globalCompositeOperation = stroke.keep ? 'source-over' : 'destination-out'
    ctx.lineWidth = Math.max(1, stroke.size * Math.max(canvas.width, canvas.height))
    ctx.beginPath()
    stroke.points.forEach(([x, y], i) => {
      if (i) ctx.lineTo(x * canvas.width, y * canvas.height)
      else ctx.moveTo(x * canvas.width, y * canvas.height)
    })
    const [x, y] = stroke.points[0]
    if (stroke.points.length === 1) ctx.lineTo(x * canvas.width + 0.01, y * canvas.height)
    ctx.stroke()
  }
  return canvas
}

function drawCover(ctx: ReturnType<typeof context2d>, picture: AnyCanvas, w: number, h: number) {
  const scale = Math.max(w / picture.width, h / picture.height)
  const sw = w / scale
  const sh = h / scale
  const fitted = drawScaled(picture, (picture.width - sw) / 2, (picture.height - sh) / 2, sw, sh, w, h)
  ctx.drawImage(fitted as CanvasImageSource, 0, 0)
  releaseCanvas(fitted)
}

/** Draw the finished picture at exactly this many pixels. */
export function renderPhoto(source: AnyCanvas, mask: AnyCanvas | null, crop: Box, width: number, height: number, background: Background): AnyCanvas {
  const photo = drawScaled(source, crop.x, crop.y, crop.w, crop.h, width, height)
  if (!mask || background.kind === 'keep') return photo

  const kx = mask.width / source.width
  const ky = mask.height / source.height
  const shape = drawScaled(mask, crop.x * kx, crop.y * ky, crop.w * kx, crop.h * ky, width, height)
  const maskPixels = context2d(shape, true).getImageData(0, 0, width, height).data
  releaseCanvas(shape)
  const alpha = new Float32Array(width * height)
  for (let i = 0; i < alpha.length; i++) alpha[i] = maskPixels[i * 4 + 3] / 255

  const ctx = context2d(photo, true)
  const image = ctx.getImageData(0, 0, width, height)
  cleanRim(image.data, alpha, width, height)
  for (let i = 0; i < alpha.length; i++) image.data[i * 4 + 3] = Math.round(image.data[i * 4 + 3] * alpha[i])

  const out = makeCanvas(width, height)
  const to = context2d(out, true)
  if (background.kind === 'colour') {
    to.fillStyle = background.colour
    to.fillRect(0, 0, width, height)
  } else if (background.kind === 'picture') {
    drawCover(to, background.picture, width, height)
  } else if (background.kind === 'blur') {
    // Shrinking and growing again blurs in every browser. Safari has no canvas blur filter.
    const edge = Math.max(width, height)
    const tiny = drawScaled(photo, 0, 0, width, height, Math.max(1, Math.round((width * 24) / edge)), Math.max(1, Math.round((height * 24) / edge)))
    to.drawImage(tiny as CanvasImageSource, 0, 0, width, height)
    releaseCanvas(tiny)
  }
  ctx.putImageData(image, 0, 0)
  to.drawImage(photo as CanvasImageSource, 0, 0)
  releaseCanvas(photo)
  return out
}
