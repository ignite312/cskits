import type { FontKey, Shaper } from './fonts'
import type { Font } from './ttf'

/** One thing on a line: a letter, or a whole Bangla word. Widths are in thousandths of the text size. */
export type Atom = { text: string; font: FontKey; glyphs: { id: number; x: number; y: number; codes: number[] }[]; width: number; /** Has to be copied as its text, not glyph by glyph. */ whole?: boolean; /** Narrower than the column it stands in. */ loose?: boolean }

export type Type = {
  fonts: Partial<Record<FontKey, Font>>
  /** Turns text into atoms. Letters that no font here has become a box and go to `missing`. */
  set: (text: string, font: FontKey, missing?: Set<string>) => Atom[]
}

const BANGLA = /[\u0980-\u09ff\u0964\u0965]/
export const hasBangla = (text: string) => BANGLA.test(text)

/** Bangla words with their joiners, or any single character. */
const SPLIT = /[\u0980-\u09ff\u0964\u0965](?:[\u200c\u200d]*[\u0980-\u09ff\u0964\u0965])*[\u200c\u200d]?|[^]/gu
/** Marks that print nothing in any font. */
const UNSEEN = /^[\u00ad\u200b-\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufe00-\ufe0f\ufeff]$/
const SPACES = /^[\u00a0\u2000-\u200a\u202f\u205f\u3000]$/

export const MONO = 602.05

export function makeType(fonts: Type['fonts'], shape: Shaper | null): Type {
  const known = new Map<string, Atom>()

  const find = (text: string, font: FontKey): Atom => {
    const cells = font.startsWith('mono')
    if (shape && hasBangla(text)) {
      const { glyphs, width } = shape(text)
      return { text, font: 'bangla', glyphs, width: cells ? Math.ceil(width / MONO) * MONO : width, whole: true }
    }
    // A tab is kept as itself, and whoever sets the line decides how wide it is.
    const code = text === '\t' ? 32 : text.codePointAt(0)!
    for (const key of [font, 'text', 'mono'] as FontKey[]) {
      const id = fonts[key]?.glyph(code)
      if (!id) continue
      const width = fonts[key]!.width(id)
      // Code stays in its columns even when a letter comes from a wider font.
      return { text, font: key, glyphs: [{ id, x: 0, y: 0, codes: [code] }], width: cells ? Math.max(1, Math.ceil(width / MONO - 0.01)) * MONO : width, loose: cells && !key.startsWith('mono') }
    }
    return { text, font: 'mono', glyphs: [{ id: 0, x: 0, y: 0, codes: [0x25a1] }], width: MONO, whole: true }
  }

  return {
    fonts,
    set(text, font, missing) {
      const atoms: Atom[] = []
      for (const [raw] of text.normalize('NFC').matchAll(SPLIT)) {
        if (UNSEEN.test(raw)) continue
        const part = SPACES.test(raw) ? ' ' : raw
        const key = font + part
        let atom = known.get(key)
        if (!atom) known.set(key, (atom = find(part, font)))
        if (atom.glyphs[0]?.id === 0) missing?.add(part)
        atoms.push(atom)
      }
      return atoms
    },
  }
}

export const widthOf = (atoms: Atom[]): number => atoms.reduce((sum, atom) => sum + atom.width, 0)
