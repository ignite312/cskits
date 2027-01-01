import { context2d, makeCanvas, type AnyContext } from '@/lib/canvas'

/** Which letters a browser shows, and how they will look in a PDF. Light, so a screen can use it before the PDF code is loaded. */

/** The fonts a browser shows for the one every PDF reader has built in. All have letters of the same width. */
export const PLAIN_FAMILY = 'Arial, Helvetica, "Liberation Sans", sans-serif'

/** The font the site itself uses. It covers Bangla and Latin. */
export function pageFont(): string {
  return typeof document === 'undefined' ? 'sans-serif' : getComputedStyle(document.body).fontFamily || 'sans-serif'
}

/** True for text that the built-in fonts can write. */
export const isPlain = (text: string) => /^[\n\x20-\x7e\xa1-\xff€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ]*$/.test(text)

/** The font for this text, on screen and in the file. */
export const familyFor = (text: string) => (isPlain(text) ? PLAIN_FAMILY : pageFont())

const rulers = new Map<string, AnyContext>()
const RULER = 100
function ruler(family: string) {
  if (!rulers.has(family)) {
    const ctx = context2d(makeCanvas(1, 1))
    ctx.font = `${RULER}px ${family}`
    rulers.set(family, ctx)
  }
  return rulers.get(family)!
}

/** How wide the browser writes this text. */
export const textWidth = (text: string, size: number) => (ruler(familyFor(text)).measureText(text).width * size) / RULER

/** Lines of text are this many times their size apart, on screen and in the file. */
export const LINE = 1.25

/** How far below the top of a line its letters stand, as a browser sets them, in parts of the letter size. */
export function letterBase(family: string): number {
  const { fontBoundingBoxAscent: up, fontBoundingBoxDescent: down } = ruler(family).measureText('x')
  return up > 0 ? (LINE - (up + down) / RULER) / 2 + up / RULER : 0.95
}

/** Whole letters, so a Bangla letter keeps its vowel sign. */
export const lettersOf = (text: string): string[] =>
  typeof Intl !== 'undefined' && 'Segmenter' in Intl ? [...new Intl.Segmenter('bn', { granularity: 'grapheme' }).segment(text)].map((s) => s.segment) : [...text]

/* ---------- Text in the box of a form ---------- */

export const PAD = 2
const START = 12
const SMALLEST = 4

type Room = { width: number; height: number; /** 0 when the form leaves it open. */ size: number; lines: boolean; cells: boolean }

/** The letter size that makes the text fit its box, and the lines it takes. */
export function fitText(text: string, box: Room): { size: number; lines: string[] } {
  const room = Math.max(1, box.width - PAD * 2)
  let size = box.size || Math.max(SMALLEST, Math.min(START, (box.height - PAD) / 1.15))
  if (!box.lines) {
    const line = text.replace(/\s*\n\s*/g, ' ')
    if (!box.cells) size = Math.max(SMALLEST, Math.min(size, (size * room) / Math.max(1, textWidth(line, size))))
    return { size, lines: [line] }
  }
  for (;;) {
    const lines = text.split('\n').flatMap((line) => wrap(line, room, size))
    if (size <= SMALLEST || lines.length * size * LINE <= box.height - PAD) return { size, lines }
    size = Math.max(SMALLEST, size - 0.5)
  }
}

function wrap(line: string, room: number, size: number): string[] {
  const out: string[] = []
  let now = ''
  for (const word of line.split(' ')) {
    const next = now ? `${now} ${word}` : word
    if (now && textWidth(next, size) > room) {
      out.push(now)
      now = word
    } else {
      now = next
    }
  }
  return [...out, now]
}
