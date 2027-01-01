import { describe, expect, it } from 'vitest'
import { moveBefore, shift } from '@/components/merge/order'
import { context2d, makeCanvas } from '@/lib/canvas'
import { isPage, turnCorners, WHOLE, type Corners } from '@/lib/image/corners'
import { clean, findCorners, flatten, pageShape, scanPhoto, type Look } from '@/lib/image/scan'
import { fileFrom, pixelsOf, scene, sheetOnTable } from './helpers'

const straight: Corners = [[0.15, 0.1], [0.85, 0.1], [0.85, 0.84], [0.15, 0.84]]
const slanted: Corners = [[0.24, 0.12], [0.8, 0.17], [0.9, 0.86], [0.1, 0.8]]
const turned: Corners = [[0.32, 0.08], [0.9, 0.3], [0.66, 0.9], [0.08, 0.68]]

const far = (found: Corners, real: Corners) => Math.max(...real.map(([x, y], i) => Math.hypot(found[i][0] - x, found[i][1] - y)))

/** The colour at a place on the page, from 0 to 1 each way. */
const at = ({ data, width, height }: { data: Uint8ClampedArray; width: number; height: number }, u: number, v: number) => {
  const i = (Math.floor(v * height) * width + Math.floor(u * width)) * 4
  return [data[i], data[i + 1], data[i + 2]]
}
const WORD = [0.165, 0.1235] as const
const RED = [0.165, 0.2915] as const
const BARE = [[0.06, 0.06], [0.5, 0.95], [0.94, 0.94], [0.94, 0.5]] as const

describe('finding the paper', () => {
  it.each([
    ['straight', straight],
    ['slanted', slanted],
    ['turned', turned],
  ])('puts the corners on a sheet that lies %s', (_, real) => {
    const found = findCorners(sheetOnTable(real))
    expect(found && far(found, real)).toBeLessThan(0.02)
  })

  it('follows a sheet that fills the photo, with a little table showing on two sides', () => {
    const real: Corners = [[0, 0], [0.93, 0], [0.93, 0.95], [0, 0.95]]
    const found = findCorners(sheetOnTable(real))
    expect(found && far(found, real)).toBeLessThan(0.02)
  })

  it('finds no paper in a picture of something else', async () => {
    expect(findCorners(scene(600, 800))).toBeNull()
    const blank = makeCanvas(600, 800)
    const ctx = context2d(blank)
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, 600, 800)
    expect(findCorners(blank)).toBeNull()
  })
})

it('does not take writing on a dark screen for a sheet', () => {
  const screen = makeCanvas(540, 900)
  const ctx = context2d(screen)
  ctx.fillStyle = '#18191a'
  ctx.fillRect(0, 0, 540, 900)
  ctx.fillStyle = '#e8e8e8'
  for (let line = 0; line < 14; line++) for (let word = 0; word < 7; word++) for (let letter = 0; letter < 5; letter++) ctx.fillRect(50 + word * 64 + letter * 11, 120 + line * 34, 4, 15)
  expect(findCorners(screen)).toBeNull()
})

describe('the corners', () => {
  it('turn all the way round and back', () => {
    expect(turnCorners(slanted, 'right')[1]).toEqual(slanted[0])
    expect(turnCorners(turnCorners(slanted, 'right'), 'left')).toEqual(slanted)
    expect(isPage(turnCorners(slanted, 'left'))).toBe(true)
  })

  it('never cross over', () => {
    expect(isPage(WHOLE)).toBe(true)
    expect(isPage([[0, 0], [1, 0], [0, 1], [1, 1]])).toBe(false)
    expect(isPage([[0.9, 0.9], [1, 0], [1, 1], [0, 1]])).toBe(false)
  })
})

describe('the shape of the page', () => {
  it('sees A4 and Letter as what they are, standing or lying', () => {
    expect(pageShape([[0.1, 0.1], [0.9, 0.1], [0.9, 0.96], [0.1, 0.96]], 1000, 1000 * 0.8 * 1.43 / 0.86)).toBeCloseTo(1 / Math.SQRT2, 5)
    expect(pageShape(WHOLE, 1100, 851)).toBeCloseTo(11 / 8.5, 5)
  })

  it('keeps other shapes, such as a long receipt', () => {
    expect(pageShape(WHOLE, 400, 1200)).toBeCloseTo(1 / 3, 3)
  })

  it('sees through a slant', () => {
    // A sheet of A4 leaning back, seen by a camera with a usual lens.
    const lens = 1000 * 0.78
    const lean = 0.6
    const seen = ([x, y]: number[]) => {
      const z = 2.2 + y * Math.sin(lean)
      return [0.5 + (lens * x) / z / 750, 0.5 + (lens * y * Math.cos(lean)) / z / 1000] as [number, number]
    }
    const half = Math.SQRT1_2
    const corners = [[-0.5, -half], [0.5, -half], [0.5, half], [-0.5, half]].map(seen) as Corners
    expect(pageShape(corners, 750, 1000)).toBeCloseTo(1 / Math.SQRT2, 5)
  })
})

describe('a finished page', () => {
  const finish = (look: Look, options?: Parameters<typeof sheetOnTable>[3]) => {
    const page = flatten(sheetOnTable(straight, 900, 1200, options), straight)
    clean(page, look)
    return page
  }

  it('has white paper from edge to edge, dark ink and its colours', () => {
    const page = finish('colour')
    for (const [u, v] of BARE) expect(Math.min(...at(page, u, v))).toBeGreaterThan(245)
    expect(Math.max(...at(page, ...WORD))).toBeLessThan(90)
    const [r, g, b] = at(page, ...RED)
    expect(r - Math.max(g, b)).toBeGreaterThan(90)
  })

  it('makes faint pencil dark enough to read', () => {
    const faint = { ink: '#cfcbc0' }
    const plain = at(finish('photo', faint), ...WORD)[1] / at(finish('photo', faint), 0.06, 0.13)[1]
    const page = finish('black', faint)
    expect(plain).toBeGreaterThan(0.8)
    expect(at(page, ...WORD)[1]).toBeLessThan(150)
    expect(at(page, 0.06, 0.13)[1]).toBeGreaterThan(240)
  })

  it('has no colour in black and white, and changes nothing when asked to leave it', () => {
    const [r, g, b] = at(finish('black'), ...RED)
    expect(r === g && g === b).toBe(true)
    expect(at(finish('photo'), 0.94, 0.94)[0]).toBeLessThan(200)
  })

  it('comes out as a JPEG no bigger than asked', async () => {
    const file = await fileFrom(sheetOnTable(slanted), 'notes.jpg', 'image/jpeg')
    const { blob, corners, found } = await scanPhoto(file, null, 'colour', 800)
    expect(found).toBe(true)
    expect(far(corners, slanted)).toBeLessThan(0.02)
    expect(blob.type).toBe('image/jpeg')
    const { width, height } = await pixelsOf(blob)
    expect(Math.max(width, height)).toBe(800)
    // Turned on its side, the same page lies down.
    const lying = await pixelsOf((await scanPhoto(file, turnCorners(corners, 'right'), 'colour', 800)).blob)
    expect(lying.width).toBeGreaterThan(lying.height)
  })

  it('is the whole photo when there is no paper in it', async () => {
    const { corners, found } = await scanPhoto(await fileFrom(scene(600, 800), 'cat.jpg', 'image/jpeg'), null, 'photo', 800)
    expect([corners, found]).toEqual([WHOLE, false])
  })
})

it('pages of any kind can change places', () => {
  const pages = ['a', 'b', 'c'].map((id) => ({ id, corners: WHOLE }))
  expect(moveBefore(pages, new Set(['a']), null).map((p) => p.id)).toEqual(['b', 'c', 'a'])
  expect(shift(pages, new Set(['c']), -1).map((p) => p.id)).toEqual(['a', 'c', 'b'])
})
