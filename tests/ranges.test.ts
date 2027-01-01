import { describe, expect, it } from 'vitest'
import { formatRanges, parseRanges } from '@/lib/pdf/ranges'

describe('page ranges', () => {
  it.each([
    ['1-3, 5', [1, 2, 3, 5]],
    ['8-', [8, 9, 10]],
    ['-2', [1, 2]],
    ['5-3', [3, 4, 5]],
    ['১-৩', [1, 2, 3]],
    ['2 to 4; 9', [2, 3, 4, 9]],
    ['1 – 2', [1, 2]],
    ['', []],
  ])('reads %s', (text, pages) => expect(parseRanges(text, 10)).toEqual({ pages, error: null }))

  it.each(['0', '11', '3-99', 'abc', '-', '1-2-3'])('refuses %s', (text) => {
    expect(parseRanges(text, 10).error).toBeTruthy()
  })

  it('writes pages back as ranges', () => {
    expect(formatRanges([5, 1, 2, 3, 9, 10])).toBe('1-3, 5, 9, 10')
  })
})
