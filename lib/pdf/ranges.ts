/** Turn "1-3, 5, 8-" into page numbers and back. */

const BANGLA_ZERO = '০'.charCodeAt(0)

/** People typing in Bangla can use ০-৯ as well. */
function toLatinDigits(text: string): string {
  return text.replace(/[০-৯]/g, (d) => String(d.charCodeAt(0) - BANGLA_ZERO))
}

export type RangeResult = { pages: number[]; error: string | null }

export function parseRanges(input: string, pageCount: number): RangeResult {
  const text = toLatinDigits(input)
    .replace(/\s*(?:–|—|\bto\b)\s*/gi, '-')
    .replace(/\s*-\s*/g, '-')
    .trim()
  if (!text) return { pages: [], error: null }
  const seen = new Set<number>()
  for (const part of text.split(/[\s,;]+/).filter(Boolean)) {
    const match = /^(\d+)?(-)?(\d+)?$/.exec(part)
    if (!match || (!match[1] && !match[3])) {
      return { pages: [], error: `"${part}" isn't a page number. Try something like 1-3, 5.` }
    }
    const from = match[1] ? Number(match[1]) : 1
    const to = match[2] ? (match[3] ? Number(match[3]) : pageCount) : from
    const highest = Math.max(from, to)
    if (Math.min(from, to) < 1 || highest > pageCount) {
      return { pages: [], error: `This PDF has pages 1 to ${pageCount}.` }
    }
    const step = from <= to ? 1 : -1
    for (let n = from; n !== to + step; n += step) seen.add(n)
  }
  return { pages: [...seen].sort((a, b) => a - b), error: null }
}

/** [1,2,3,5] becomes "1-3, 5". */
export function formatRanges(pages: Iterable<number>): string {
  const sorted = [...new Set(pages)].sort((a, b) => a - b)
  const parts: string[] = []
  for (let i = 0; i < sorted.length; ) {
    let j = i
    while (sorted[j + 1] === sorted[j] + 1) j++
    parts.push(j === i ? `${sorted[i]}` : j === i + 1 ? `${sorted[i]}, ${sorted[j]}` : `${sorted[i]}-${sorted[j]}`)
    i = j + 1
  }
  return parts.join(', ')
}
