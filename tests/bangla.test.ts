import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { toBanglaDigits, toLatinDigits } from '@/lib/digits'
import { readNumber } from '@/lib/image/sizing'
import { parseRanges } from '@/lib/pdf/ranges'
import { TOOLS } from '@/lib/tools'
import { tell, WORDS } from '@/lib/words'
import { hasLatinDigits, leftInEnglish } from './english'

/** Every line of a list of words, with something put into the ones that take a count or a name. */
function lines(list: unknown, path = '', filling: unknown = 12): [string, string][] {
  if (typeof list === 'string') return [[path, list]]
  if (typeof list === 'function') return [[path, String(list(...Array(list.length).fill(filling)))]]
  return Object.entries(list as object).flatMap(([key, value]) => lines(value, `${path}.${key}`, filling))
}
const bangla = lines(WORDS.bn)

describe('the Bangla words', () => {
  it('cover the same lines as English', () => {
    expect(bangla.map(([path]) => path)).toEqual(lines(WORDS.en).map(([path]) => path))
  })

  it('leave no English words, apart from names everyone uses', () => {
    expect(bangla.filter(([, text]) => leftInEnglish(text).length)).toEqual([])
  })

  it('say something in every line', () => {
    const same = ['.bytes', '.stop', '.sections.pdf.name', '.size.units.px']
    expect(bangla.filter(([path, text]) => !/[\u0980-\u09ff]/.test(text) && !same.includes(path))).toEqual([])
  })

  it('write numbers in Bengali digits', () => {
    const marked = lines(WORDS.bn, '', '#')
    expect(marked.filter(([, text]) => hasLatinDigits(text))).toEqual([])
  })

  it('cover errors, with the file name as it is', () => {
    expect(tell(WORDS.bn, ['lockedPdf', 'form 12.pdf'])).toContain('form 12.pdf')
  })
})

describe('Bengali digits', () => {
  it('turn into the others and back', () => {
    expect(toBanglaDigits('1-3, 50%')).toBe('১-৩, ৫০%')
    expect(toLatinDigits('০১২৩৪৫৬৭৮৯')).toBe('0123456789')
  })

  it('work in page lists and sizes', () => {
    expect([...parseRanges('১-৩, ৫', 6).pages]).toEqual([1, 2, 3, 5])
    expect([...parseRanges('1-৩, 5', 6).pages]).toEqual([1, 2, 3, 5])
    expect(readNumber('৩৫.৫')).toBe(35.5)
    expect(readNumber('২০০')).toBe(200)
  })
})

describe('the Bangla pages', () => {
  it('has one for every tool', () => {
    for (const { href, id } of Object.values(TOOLS)) {
      const file = `app/bn${href}/page.tsx`
      expect(existsSync(file), file).toBe(true)
      expect(readFileSync(file, 'utf8')).toContain(`WORDS.bn.tools.${id}.about`)
    }
  })
})
