import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { context2d, makeCanvas } from '@/lib/canvas'
import { inkAlpha, plainAlpha } from '@/lib/image/cutout'
import { halfToFloat, PERSON_SIZE, readWeights, runPersonNet } from '@/lib/image/person-net'
import graph from '@/lib/image/person-graph.json'
import { findPerson, makeMask, paintStrokes, renderPhoto } from '@/lib/image/studio'
import { scene } from './helpers'

const file = readFileSync('public/models/person.bin')
const weights = readWeights(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer)

/** A dark round shape on a light grey wall. */
function disc(size: number) {
  const canvas = makeCanvas(size, size)
  const ctx = context2d(canvas, true)
  ctx.fillStyle = '#dcdcdc'
  ctx.fillRect(0, 0, size, size)
  ctx.fillStyle = '#803020'
  ctx.beginPath()
  ctx.arc(size / 2, size / 2, size / 4, 0, Math.PI * 2)
  ctx.fill()
  return canvas
}
const pixels = (c: ReturnType<typeof makeCanvas>) => context2d(c, true).getImageData(0, 0, c.width, c.height).data
const at = (data: Uint8ClampedArray, width: number, x: number, y: number) => [...data.slice((y * width + x) * 4, (y * width + x) * 4 + 4)]

describe('the person finder', () => {
  it('does not take a ball or a shirt for a person, which would leave the picture blank', async () => {
    const things: [string, string, [number, number][]][] = [
      ['#d8cfc0', '#8a2f2f', Array.from({ length: 48 }, (_, i) => [600 + 250 * Math.cos((i * Math.PI) / 24), 450 + 250 * Math.sin((i * Math.PI) / 24)])],
      ['#d8cfc0', '#8a2f2f', [[420, 200], [780, 200], [980, 360], [880, 460], [790, 400], [790, 780], [410, 780], [410, 400], [320, 460], [220, 360]]],
    ]
    for (const [wall, paint, outline] of things) {
      const canvas = makeCanvas(1200, 900)
      const ctx = context2d(canvas, true)
      ctx.fillStyle = wall
      ctx.fillRect(0, 0, 1200, 900)
      ctx.fillStyle = paint
      ctx.beginPath()
      outline.forEach(([x, y]) => ctx.lineTo(x, y))
      ctx.fill()
      expect(findPerson(canvas, weights).found).toBe(false)
      const { mask, plain } = await makeMask(canvas, 'plain', null, null)
      expect(plain).toBe(true)
      expect(at(pixels(mask), 1200, 600, 450)[3]).toBe(255)
      expect(at(pixels(mask), 1200, 60, 60)[3]).toBe(0)
    }
  })

  it('reads 16-bit floats', () => {
    expect([0x3c00, 0xc000, 0x3800, 0, 0x0001].map(halfToFloat)).toEqual([1, -2, 0.5, 0, 2 ** -24])
  })

  it('has every weight its graph points at, and runs to a clean 0 to 1 map', () => {
    const ranges = (graph.ops as unknown[][]).flatMap((op) => [op[6], op[7]] as (number[] | undefined)[]).filter(Boolean) as number[][]
    expect(Math.max(...ranges.map(([start, count]) => start + count))).toBe(weights.length)
    const map = runPersonNet(pixels(disc(PERSON_SIZE)), weights)
    expect(map.length).toBe(PERSON_SIZE ** 2)
    expect(map.every((v) => v >= 0 && v <= 1)).toBe(true)
    // A disc is not a person.
    expect(map.reduce((a, b) => a + b, 0) / map.length).toBeLessThan(0.5)
  })
})

describe('cut-outs without the person finder', () => {
  it('takes away a plain wall and keeps the object', () => {
    const alpha = plainAlpha(pixels(disc(200)), 200, 200, 0.5)
    expect(alpha[0]).toBe(0)
    expect(alpha[100 * 200 + 100]).toBe(1)
  })

  it('keeps ink and drops shaded paper', () => {
    const canvas = makeCanvas(200, 80)
    const ctx = context2d(canvas, true)
    const shade = ctx.createLinearGradient(0, 0, 200, 0)
    shade.addColorStop(0, '#ffffff')
    shade.addColorStop(1, '#b0b0a8')
    ctx.fillStyle = shade
    ctx.fillRect(0, 0, 200, 80)
    ctx.fillStyle = '#101840'
    ctx.fillRect(40, 38, 120, 4)
    const alpha = inkAlpha(pixels(canvas), 200, 80, 0.5)
    expect(alpha[40 * 200 + 100]).toBeGreaterThan(0.9)
    expect(alpha[10 * 200 + 10]).toBeLessThan(0.05)
    expect(alpha[10 * 200 + 190]).toBeLessThan(0.05)
  })

  it('puts a colour behind, at exactly the asked size, and obeys the brush', async () => {
    const source = disc(200)
    const { mask } = await makeMask(source, 'plain', 0.5, null)
    const all = { x: 0, y: 0, w: 200, h: 200 }
    const blue = renderPhoto(source, mask, all, 120, 120, { kind: 'colour', colour: '#0000ff' })
    expect([blue.width, blue.height]).toEqual([120, 120])
    expect(at(pixels(blue), 120, 2, 2)).toEqual([0, 0, 255, 255])
    expect(at(pixels(blue), 120, 60, 60)[0]).toBeGreaterThan(110)
    const erased = paintStrokes(mask, [{ keep: false, size: 0.2, points: [[0.5, 0.5]] }])
    const clear = renderPhoto(source, erased, all, 120, 120, { kind: 'clear' })
    expect(at(pixels(clear), 120, 60, 60)[3]).toBe(0)
    expect(at(pixels(clear), 120, 60, 35)[3]).toBe(255)
  })

  it('works out by itself how much wall to take from a big, grainy photo', async () => {
    const source = scene(1600, 1100)
    const { mask, plain } = await makeMask(source, 'plain', null, null)
    expect(plain).toBe(true)
    const all = { x: 0, y: 0, w: 1600, h: 1100 }
    const red = pixels(renderPhoto(source, mask, all, 400, 275, { kind: 'colour', colour: '#ff0000' }))
    for (const [x, y] of [[3, 3], [396, 3], [3, 270], [396, 270], [60, 137]]) expect(at(red, 400, x, y)).toEqual([255, 0, 0, 255])
    // The round thing in the middle is all still there, right up to its edge.
    for (const [x, y] of [[200, 137], [200, 75], [138, 137], [262, 137], [200, 200]]) expect(at(red, 400, x, y)[1]).toBeGreaterThan(90)
  })

  it('leaves a photo whole when the background is too busy to take away', async () => {
    const canvas = makeCanvas(600, 400)
    const ctx = context2d(canvas, true)
    for (let x = 0; x < 600; x += 40) {
      ctx.fillStyle = `hsl(${x}, 80%, ${30 + (x % 120) / 3}%)`
      ctx.fillRect(x, 0, 40, 400)
    }
    const { mask, plain } = await makeMask(canvas, 'plain', null, null)
    expect(plain).toBe(false)
    expect(at(pixels(mask), 600, 300, 200)[3]).toBe(255)
    expect(at(pixels(mask), 600, 2, 2)[3]).toBe(255)
  })

  it('blurs the background without a glow of the subject around it', async () => {
    const source = disc(400)
    const { mask } = await makeMask(source, 'plain', null, null)
    const out = pixels(renderPhoto(source, mask, { x: 0, y: 0, w: 400, h: 400 }, 400, 400, { kind: 'blur' }))
    const [r, g, b] = at(out, 400, 200, 94)
    expect(Math.max(r, g, b) - Math.min(r, g, b)).toBeLessThan(8)
    expect(r).toBeGreaterThan(205)
    expect(at(out, 400, 200, 200)[0]).toBe(128)
  })
})
