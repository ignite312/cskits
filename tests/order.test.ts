import { describe, expect, it } from 'vitest'
import { letter, moveBefore, moveFile, moveToPlace, shift, type Item } from '@/components/merge/order'

const a = new File([], 'a.pdf')
const b = new File([], 'b.pdf')
const c = new File([], 'c.pdf')
const make = (ids: string, file = a): Item[] => [...ids].map((id, i) => ({ id, file, page: i + 1, turn: 0 }))
const ids = (items: Item[]) => items.map((i) => i.id).join('')
const set = (s: string) => new Set([...s])

describe('page order', () => {
  it('drops pages before another page, or at the end', () => {
    expect(ids(moveBefore(make('abcde'), set('e'), 'b'))).toBe('aebcd')
    expect(ids(moveBefore(make('abcde'), set('ac'), null))).toBe('bdeac')
    expect(ids(moveBefore(make('abcde'), set('bd'), 'd'))).toBe('acbde')
    expect(ids(moveBefore(make('abc'), set('abc'), 'b'))).toBe('abc')
  })

  it('moves chosen pages one step without jumping over each other', () => {
    expect(ids(shift(make('abcde'), set('bc'), -1))).toBe('bcade')
    expect(ids(shift(make('abcde'), set('bc'), 1))).toBe('adbce')
    expect(ids(shift(make('abc'), set('ab'), -1))).toBe('abc')
    expect(ids(shift(make('abcd'), set('ad'), 1))).toBe('bacd')
  })

  it('moves to a typed place and survives silly numbers', () => {
    expect(ids(moveToPlace(make('abcde'), set('d'), 2))).toBe('adbce')
    expect(ids(moveToPlace(make('abcde'), set('ab'), 99))).toBe('cdeab')
    expect(ids(moveToPlace(make('abc'), set('c'), -4))).toBe('cab')
  })

  it('moves a whole file past its neighbour', () => {
    const items = [...make('ab', a), ...make('cd', b), ...make('ef', c)]
    expect(ids(moveFile(items, c, -1))).toBe('abefcd')
    expect(ids(moveFile(items, a, 1))).toBe('cdabef')
    expect(moveFile(items, a, -1)).toBe(items)
    const mixed = [make('a', a)[0], make('b', b)[0], make('c', a)[0]]
    expect(ids(moveFile(mixed, b, -1))).toBe('bac')
  })

  it('names files with letters', () => {
    expect([0, 25, 26, 27, 52].map(letter)).toEqual(['A', 'Z', 'AA', 'AB', 'BA'])
  })
})
