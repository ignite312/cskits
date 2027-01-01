import { PDFFont, StandardFonts, rgb, type PDFDocument, type PDFPage } from 'pdf-lib'
import { canvasToBlob, context2d, makeCanvas, releaseCanvas } from '@/lib/canvas'

/** Words or a picture, ready to be drawn in a box from 0, 0 to width, height. */
export type Mark = { width: number; height: number; draw: (page: PDFPage, opacity: number) => void }

export type Ink = { colour: string; bold?: boolean }

export function toRgb(colour: string) {
  const value = parseInt(colour.slice(1), 16)
  return rgb(((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255)
}

/**
 * Makes marks for one document and remembers them, so the same words are stored once.
 *
 * Plain Latin text is written as real text. The fonts every PDF reader has hold no Bangla, and Bangla
 * letters change shape next to each other, so any other text is drawn by the browser and put in as a
 * sharp picture with a clear background.
 */
export function markMaker(doc: PDFDocument, family = pageFont()) {
  const fonts = new Map<string, Promise<PDFFont>>()
  const made = new Map<string, Promise<Mark>>()

  const font = (name: StandardFonts) => {
    if (!fonts.has(name)) fonts.set(name, doc.embedFont(name))
    return fonts.get(name)!
  }

  const make = async (text: string, size: number, ink: Ink): Promise<Mark> => {
    const plain = await font(ink.bold ? StandardFonts.HelveticaBold : StandardFonts.Helvetica)
    const width = plainWidth(plain, text, size)
    if (width === null) return drawn(doc, text, size, ink, family)
    const height = plain.heightAtSize(size)
    const base = height - plain.heightAtSize(size, { descender: false })
    return { width, height, draw: (page, opacity) => page.drawText(text, { x: 0, y: base, size, font: plain, color: toRgb(ink.colour), opacity }) }
  }

  return (text: string, size: number, ink: Ink): Promise<Mark> => {
    const key = `${size}|${ink.colour}|${ink.bold ? 1 : 0}|${text}`
    if (!made.has(key)) made.set(key, make(text, size, ink))
    return made.get(key)!
  }
}

/** Null when the built-in fonts cannot write this text. */
function plainWidth(font: PDFFont, text: string, size: number): number | null {
  try {
    font.encodeText(text)
    return font.widthOfTextAtSize(text, size)
  } catch {
    return null
  }
}

/** The font the site itself uses. It covers Bangla and Latin. */
export function pageFont(): string {
  return typeof document === 'undefined' ? 'sans-serif' : getComputedStyle(document.body).fontFamily || 'sans-serif'
}

/** Words drawn by the browser on a clear background, trimmed to the letters' own line height. */
export async function drawWords(text: string, pixels: number, { colour, bold }: Ink, family: string) {
  const style = `${bold ? 700 : 400} ${pixels}px ${family}`
  // The Bangla letters are only fetched when something needs them.
  if (typeof document !== 'undefined') await document.fonts?.load(style, text).catch(() => {})
  const probe = makeCanvas(1, 1)
  const ruler = context2d(probe)
  ruler.font = style
  const size = ruler.measureText(text)
  const pad = Math.ceil(pixels * 0.08)
  const left = Math.ceil(Math.max(0, size.actualBoundingBoxLeft)) + pad
  const width = left + Math.ceil(Math.max(size.width, size.actualBoundingBoxRight)) + pad
  // Fixed for a given size, so numbers of different shapes still share one line.
  const above = Math.ceil(Math.max(pixels * 1.0, size.actualBoundingBoxAscent + pad))
  const below = Math.ceil(Math.max(pixels * 0.45, size.actualBoundingBoxDescent + pad))
  const canvas = makeCanvas(width, above + below)
  const ctx = context2d(canvas)
  ctx.font = style
  ctx.fillStyle = colour
  ctx.fillText(text, left, above)
  releaseCanvas(probe)
  return canvas
}

async function drawn(doc: PDFDocument, text: string, size: number, ink: Ink, family: string): Promise<Mark> {
  // 300 dots per inch for big words and more for small ones, without a picture wider than phones can draw.
  const pixels = Math.min(Math.max(48, Math.round(size * (300 / 72))), Math.max(24, Math.floor(6000 / text.length)), 600)
  const canvas = await drawWords(text, pixels, ink, family)
  const scale = size / pixels
  const width = canvas.width * scale
  const height = canvas.height * scale
  const image = await doc.embedPng(await (await canvasToBlob(canvas, 'image/png')).arrayBuffer())
  releaseCanvas(canvas)
  return { width, height, draw: (page, opacity) => page.drawImage(image, { x: 0, y: 0, width, height, opacity }) }
}
