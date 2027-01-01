import { describe, expect, it } from 'vitest'
import { friendly, Told } from '@/lib/errors'
import { SECTIONS, suggest, TOOLS } from '@/lib/tools'
import { tell, WORDS } from '@/lib/words'

describe('friendly', () => {
  const english = (error: unknown) => tell(WORDS.en, friendly(error))

  it('keeps words written for people and hides the rest', () => {
    expect(friendly(new Told('lockedPdf', 'a.pdf'))).toEqual(['lockedPdf', 'a.pdf'])
    expect(new Told('lockedPdf', 'a.pdf').message).toBe(english(new Told('lockedPdf', 'a.pdf')))
    expect(english(new TypeError('Failed to fetch dynamically imported module: /x.js'))).toContain('Reload the page')
    expect(english(new Error('ChunkLoadError: Loading chunk 12 failed'))).toContain('Reload the page')
    expect(english(new TypeError("Cannot read properties of undefined (reading 'x')"))).not.toContain('undefined')
    expect(english(undefined)).toContain('Something went wrong')
  })
})

describe('the tool list', () => {
  it('holds every tool once, each at its own address', () => {
    const listed = SECTIONS.flatMap((s) => s.tools)
    expect(listed.length).toBe(Object.keys(TOOLS).length)
    expect(new Set(listed.map((t) => t.href)).size).toBe(listed.length)
  })

  it('suggests what fits the files', () => {
    const pdf = new File(['x'], 'a.pdf', { type: 'application/pdf' })
    const photo = new File(['x'], 'a.jpg', { type: 'image/jpeg' })
    expect(suggest([pdf])[0].tool).toBe('extract')
    expect(suggest([photo])[0].tool).toBe('photo')
    expect(suggest([photo]).map((s) => s.tool)).toContain('read')
    expect(suggest([photo, photo]).map((s) => s.tool)).toEqual(['merge', 'scan', 'shrink'])
    expect(suggest([pdf, photo]).map((s) => s.tool)).toEqual(['merge', 'compress'])
    expect(suggest([])).toEqual([])
  })
})
