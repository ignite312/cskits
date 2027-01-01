import { loadFont, loadShaper, type FontKey } from './fonts'
import { languageOf } from './highlight'
import { layout, type Issue, type MakeFormula } from './layout'
import { printedOf, type Notebook } from './model'
import { hasBangla, makeType, type Type } from './text'
import { writePdf } from './write'

export type Made = { bytes: Uint8Array; pages: number; pageOf: Record<string, number>; issues: Record<string, Issue[]> }

const KEYS: FontKey[] = ['mono', 'monoBold', 'monoItalic', 'text', 'textBold']
const FORMULA = /\$|\\[([]|\\begin/
/** The smallest code that people can still read on paper. */
export const SMALLEST = 6

/** Loads only what this notebook needs: the shaping of Bangla and the formulas are left out of most. */
async function prepare(book: Notebook): Promise<{ type: Type; formula: MakeFormula | null }> {
  const entries = printedOf(book.items)
  const bangla = hasBangla(JSON.stringify([book.team, book.school, book.members, book.items]))
  const formulas = entries.some((entry) => languageOf(entry.ext)?.note && FORMULA.test(entry.text))
  const [fonts, shaper, math] = await Promise.all([Promise.all([...KEYS, ...(bangla ? (['bangla'] as const) : [])].map(async (key) => [key, await loadFont(key)] as const)), bangla ? loadShaper() : null, formulas ? import('./math') : null])
  return { type: makeType(Object.fromEntries(fonts), shaper), formula: math?.makeFormula ?? null }
}

export async function makeNotebook(book: Notebook): Promise<Made> {
  const { type, formula } = await prepare(book)
  const { sheets, used, bookmarks, pageOf, issues } = layout(book, type, formula, book.look.cover)
  const title = [book.team.trim(), book.school.trim()].filter(Boolean).join(', ') || 'Team notebook'
  const bytes = await writePdf(sheets, type, used, title, book.team.trim(), bookmarks)
  return { bytes, pages: sheets.length, pageOf, issues }
}

/** The biggest code size that keeps the notebook within a number of pages, or null when even the smallest doesn't. */
export async function fitSize(book: Notebook, limit: number): Promise<number | null> {
  const { type, formula } = await prepare(book)
  const fits = (size: number) => layout({ ...book, look: { ...book.look, size } }, type, formula, book.look.cover).sheets.length <= limit
  const steps = Math.floor((book.look.size - SMALLEST) / 0.25)
  if (steps < 0 || !fits(SMALLEST)) return null
  let [low, high] = [0, steps]
  while (low < high) {
    const middle = Math.ceil((low + high) / 2)
    if (fits(SMALLEST + middle * 0.25)) low = middle
    else high = middle - 1
  }
  return SMALLEST + low * 0.25
}
