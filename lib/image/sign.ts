import { Told } from '@/lib/errors'
import { canvasToBlob, context2d, drawScaled, makeCanvas, releaseCanvas, type AnyCanvas, type AnyContext } from '@/lib/canvas'
import { subjectBounds } from './cutout'
import { decodeToCanvas, fitWithin } from './decode'
import { makeMask, renderPhoto } from './studio'

/** A signature as a picture with nothing behind it, cut close to the ink. */

/** One line of the pen. x and y are shares of the pad's width. */
export type Line = [number, number][]

/** The pad's width divided by its height. */
export const PAD_SHAPE = 2.5
const PEN = 0.0065
const WIDE = 1600

export function drawLines(ctx: AnyContext, lines: Line[], width: number, colour: string) {
  ctx.strokeStyle = colour
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.lineWidth = PEN * width
  for (const line of lines) {
    const at = line.map(([x, y]) => [x * width, y * width])
    ctx.beginPath()
    ctx.moveTo(at[0][0], at[0][1])
    // Curves through the middles of the steps, so a quick hand does not leave corners.
    for (let i = 1; i < at.length - 1; i++) ctx.quadraticCurveTo(at[i][0], at[i][1], (at[i][0] + at[i + 1][0]) / 2, (at[i][1] + at[i + 1][1]) / 2)
    const [x, y] = at[at.length - 1]
    // A dot is a line that goes nowhere.
    ctx.lineTo(at.length === 1 ? x + 0.01 : x, y)
    ctx.stroke()
  }
}

export function signByHand(lines: Line[], colour: string): Promise<File> {
  const canvas = makeCanvas(WIDE, WIDE / PAD_SHAPE)
  drawLines(context2d(canvas, true), lines, WIDE, colour)
  return cutClose(canvas)
}

export async function signByName(name: string, family: string, colour: string): Promise<File> {
  const size = 200
  const font = `${size}px ${family}`
  if (typeof document !== 'undefined') await document.fonts?.load(font, name)
  const ruler = context2d(makeCanvas(1, 1))
  ruler.font = font
  // Swashes reach outside the measured width, and long names have to stay under the limit for a canvas.
  const width = ruler.measureText(name).width + size * 2
  const scale = Math.min(1, 6000 / width)
  const canvas = makeCanvas(width * scale, size * 2.4 * scale)
  const ctx = context2d(canvas, true)
  ctx.scale(scale, scale)
  ctx.font = font
  ctx.fillStyle = colour
  ctx.fillText(name, size, size * 1.5)
  return cutClose(canvas)
}

/** A photo of a signature on paper, on white in case it is see-through already. */
export async function openPaper(file: File): Promise<AnyCanvas> {
  const photo = await decodeToCanvas(file, file.name)
  const { width, height } = fitWithin(photo.width, photo.height, undefined, WIDE)
  const paper = makeCanvas(width, height)
  const ctx = context2d(paper, true)
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, width, height)
  ctx.drawImage(drawScaled(photo, 0, 0, photo.width, photo.height, width, height) as CanvasImageSource, 0, 0)
  releaseCanvas(photo)
  return paper
}

/** Lifts the ink off the paper. `strength` goes from 0, only the darkest ink, to 1. */
export async function signFromPaper(paper: AnyCanvas, strength: number): Promise<File> {
  const { mask } = await makeMask(paper, 'ink', strength, null)
  const ink = renderPhoto(paper, mask, { x: 0, y: 0, w: paper.width, h: paper.height }, paper.width, paper.height, { kind: 'clear' })
  releaseCanvas(mask)
  return cutClose(ink)
}

async function cutClose(canvas: AnyCanvas): Promise<File> {
  const { width, height } = canvas
  const { data } = context2d(canvas, true).getImageData(0, 0, width, height)
  const alpha = new Float32Array(width * height)
  for (let i = 0; i < alpha.length; i++) alpha[i] = data[i * 4 + 3] / 255
  const bounds = subjectBounds(alpha, width, height)
  if (!bounds) throw new Told('noInk')
  const edge = 4
  const x = Math.max(0, Math.floor(bounds.x * width) - edge)
  const y = Math.max(0, Math.floor(bounds.y * height) - edge)
  const w = Math.min(width, Math.ceil((bounds.x + bounds.w) * width) + edge) - x
  const h = Math.min(height, Math.ceil((bounds.y + bounds.h) * height) + edge) - y
  const cut = makeCanvas(w, h)
  context2d(cut).drawImage(canvas as CanvasImageSource, x, y, w, h, 0, 0, w, h)
  releaseCanvas(canvas)
  return new File([await canvasToBlob(cut, 'image/png')], 'signature.png', { type: 'image/png' })
}
