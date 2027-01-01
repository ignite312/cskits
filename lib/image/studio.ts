import { Told } from '@/lib/errors'
import { context2d, drawScaled, makeCanvas, releaseCanvas, type AnyCanvas } from '@/lib/canvas'
import type { Box, Turn } from './crop'
import { boxBlur, cleanRim, inkAlpha, plainAlpha, plainAmount, refineAlpha, resizeMap, subjectBounds, type Method } from './cutout'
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
/** Walls are followed on a smaller copy. In a big one every edge is a soft slope, and the wall leaks into the subject. */
const WALL_EDGE = 640
const START_AMOUNT = 0.5

export type CutOut = {
  mask: AnyCanvas
  /** Where the slider stands. Differs from what was asked for only when that was left to us. */
  amount: number
  /** False when the background is too busy to take away, so the whole photo stays. */
  plain: boolean
}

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

/** The share of a map that is more subject than background. */
const covered = (map: Float32Array) => map.reduce((sum, v) => sum + (v >= 0.5 ? 1 : 0), 0) / map.length

/**
 * Look once at the whole picture, then again at just the person, for a finer outline.
 * A mug or a shirt can look a little like a person in places, so a few scattered specks are nobody,
 * and so is a person whom the closer look no longer sees.
 */
export function findPerson(source: AnyCanvas, net: Float32Array): { map: Float32Array; found: boolean } {
  const S = PERSON_SIZE
  const { width, height } = source
  const whole = runPersonNet(readPixels(source, 0, 0, width, height, S, S), net)
  const nobody = { map: whole, found: false }
  const bounds = subjectBounds(whole, S, S)
  const share = covered(whole)
  if (!bounds || share < 0.002 || share < bounds.w * bounds.h * 0.12) return nobody
  const pad = 0.12
  const x = Math.max(0, bounds.x - bounds.w * pad)
  const y = Math.max(0, bounds.y - bounds.h * pad)
  const w = Math.min(1, bounds.x + bounds.w * (1 + pad)) - x
  const h = Math.min(1, bounds.y + bounds.h * (1 + pad)) - y
  if (w * h > 0.8) return { map: whole, found: true }

  const close = runPersonNet(readPixels(source, x * width, y * height, w * width, h * height, S, S), net)
  if (covered(close) * w * h < share * 0.4) return nobody
  const size = S * 2
  const map = resizeMap(whole, S, S, size, size)
  const [px, py] = [Math.round(x * size), Math.round(y * size)]
  const [pw, ph] = [Math.min(size - px, Math.round(w * size)), Math.min(size - py, Math.round(h * size))]
  const detail = resizeMap(close, S, S, pw, ph)
  for (let j = 0; j < ph; j++) for (let i = 0; i < pw; i++) map[(py + j) * size + px + i] = detail[j * pw + i]
  return { map, found: true }
}

/** Make the cut-out as a canvas whose transparency says what stays. `asked` is the slider, 0 to 1, or null to work it out. */
export async function makeMask(source: AnyCanvas, method: Method, asked: number | null, person: Float32Array | null): Promise<CutOut> {
  const fit = (edge: number) => {
    const scale = Math.min(1, edge / Math.max(source.width, source.height))
    const w = Math.max(1, Math.round(source.width * scale))
    const h = Math.max(1, Math.round(source.height * scale))
    return { w, h, pixels: readPixels(source, 0, 0, source.width, source.height, w, h) }
  }
  const { w, h, pixels } = fit(MASK_EDGE)
  let amount = asked ?? START_AMOUNT
  let plain = true
  let alpha: Float32Array
  if (method === 'person') {
    const size = Math.sqrt(person!.length)
    alpha = refineAlpha(person!, size, size, pixels, w, h, amount * 2 - 1)
  } else if (method === 'plain') {
    const small = fit(WALL_EDGE)
    const found = asked ?? plainAmount(small.pixels, small.w, small.h)
    amount = found ?? 0
    plain = found !== null
    alpha = plain ? refineAlpha(plainAlpha(small.pixels, small.w, small.h, amount), small.w, small.h, pixels, w, h, 0) : new Float32Array(w * h).fill(1)
  } else {
    alpha = inkAlpha(pixels, w, h, amount)
  }
  const image = new ImageData(w, h)
  for (let i = 0; i < alpha.length; i++) image.data[i * 4 + 3] = Math.round(alpha[i] * 255)
  const mask = makeCanvas(w, h)
  context2d(mask, true).putImageData(image, 0, 0)
  return { mask, amount, plain }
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

/**
 * The background, blurred, with the subject left out of it. Blurring the whole photo would put a
 * glow of the subject's own colours around it.
 */
function blurBehind(photo: ImageData, alpha: Float32Array, width: number, height: number): AnyCanvas {
  const behind = new ImageData(new Uint8ClampedArray(photo.data), width, height)
  for (let i = 0; i < alpha.length; i++) behind.data[i * 4 + 3] = Math.round(behind.data[i * 4 + 3] * (1 - alpha[i]))
  const canvas = makeCanvas(width, height)
  context2d(canvas, true).putImageData(behind, 0, 0)
  // Shrinking and growing again blurs in every browser. Safari has no canvas blur filter.
  const edge = Math.max(width, height)
  const w = Math.max(1, Math.round((width * 24) / edge))
  const h = Math.max(1, Math.round((height * 24) / edge))
  const tiny = drawScaled(canvas, 0, 0, width, height, w, h)
  releaseCanvas(canvas)
  const ctx = context2d(tiny, true)
  const image = ctx.getImageData(0, 0, w, h)

  // Fill the hole the subject leaves from the background nearest to it.
  const weight = new Float32Array(w * h)
  for (let i = 0; i < weight.length; i++) weight[i] = image.data[i * 4 + 3] / 255
  const colours = [0, 1, 2].map((c) => weight.map((v, i) => v * image.data[i * 4 + c]))
  const left = new Set(weight.keys())
  for (let radius = 0; left.size && radius <= 24; radius = radius * 2 || 1) {
    const near = boxBlur(weight, w, h, radius)
    const spread = colours.map((colour) => boxBlur(colour, w, h, radius))
    for (const i of left) {
      if (near[i] < 0.1) continue
      for (let c = 0; c < 3; c++) image.data[i * 4 + c] = spread[c][i] / near[i]
      image.data[i * 4 + 3] = 255
      left.delete(i)
    }
  }
  ctx.putImageData(image, 0, 0)
  return tiny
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
  const blurred = background.kind === 'blur' ? blurBehind(image, alpha, width, height) : null
  cleanRim(image.data, alpha, width, height)
  for (let i = 0; i < alpha.length; i++) image.data[i * 4 + 3] = Math.round(image.data[i * 4 + 3] * alpha[i])

  const out = makeCanvas(width, height)
  const to = context2d(out, true)
  if (background.kind === 'colour') {
    to.fillStyle = background.colour
    to.fillRect(0, 0, width, height)
  } else if (background.kind === 'picture') {
    drawCover(to, background.picture, width, height)
  } else if (blurred) {
    to.drawImage(blurred as CanvasImageSource, 0, 0, width, height)
    releaseCanvas(blurred)
  }
  ctx.putImageData(image, 0, 0)
  to.drawImage(photo as CanvasImageSource, 0, 0)
  releaseCanvas(photo)
  return out
}
