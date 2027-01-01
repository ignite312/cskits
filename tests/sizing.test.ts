import { describe, expect, it } from 'vitest'
import { PRESETS } from '@/lib/image/presets'
import { exactPixels, lockedRatio, resultPixels, sizingFor, START_SIZE } from '@/lib/image/sizing'
import { suggest } from '@/lib/tools'

const crop = { w: 1200, h: 800 }

describe('photo sizes', () => {
  it('gives every preset its exact pixels', () => {
    const made = Object.fromEntries(PRESETS.map((p) => [p.id, exactPixels(sizingFor(p.id, START_SIZE))]))
    expect(made['bd-photo']).toEqual({ width: 300, height: 300 })
    expect(made['bd-sign']).toEqual({ width: 300, height: 80 })
    expect(made.passport).toEqual({ width: 413, height: 531 })
    expect(made['us-visa']).toEqual({ width: 600, height: 600 })
    expect(made['two-inch']).toEqual({ width: 600, height: 600 })
  })

  it('keeps the crop size until a side is typed, then the other side follows', () => {
    expect(resultPixels(START_SIZE, crop)).toEqual({ width: 1200, height: 800 })
    expect(resultPixels({ ...START_SIZE, side: 'width', width: '600' }, crop)).toEqual({ width: 600, height: 400 })
    expect(resultPixels({ ...sizingFor('1:1', START_SIZE), side: 'height', height: '250' }, crop)).toEqual({ width: 250, height: 250 })
  })

  it('refuses empty, zero and enormous sizes', () => {
    const own = sizingFor('own', START_SIZE)
    expect(resultPixels(own, crop)).toBeNull()
    expect(resultPixels({ ...own, width: '0', height: '20' }, crop)).toBeNull()
    expect(resultPixels({ ...own, width: '9000', height: '9000' }, crop)).toBeNull()
    expect(resultPixels({ ...START_SIZE, side: 'width', width: '' }, crop)).toBeNull()
    expect(lockedRatio(own)).toBeNull()
    expect(exactPixels({ ...own, width: '3,5', height: '4.5', unit: 'cm' })).toEqual({ width: 413, height: 531 })
  })
})

describe('suggestions', () => {
  const pdf = (size = 10) => new File([new Uint8Array(size)], 'a.pdf', { type: 'application/pdf' })
  const jpg = new File(['x'], 'a.jpg', { type: 'image/jpeg' })
  const first = (files: File[]) => suggest(files)[0]?.tool
  it('puts the likeliest tool first', () => {
    expect(first([pdf()])).toBe('extract')
    expect(first([pdf(6_000_000)])).toBe('compress')
    expect(first([jpg])).toBe('photo')
    expect(first([jpg, jpg])).toBe('merge')
    expect(first([pdf(), jpg])).toBe('merge')
    expect(suggest([new File(['x'], 'notes.txt')])).toEqual([])
  })
})
