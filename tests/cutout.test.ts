import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { context2d, makeCanvas } from '@/lib/canvas'
import { inkAlpha, plainAlpha } from '@/lib/image/cutout'
import { halfToFloat, PERSON_SIZE, readWeights, runPersonNet } from '@/lib/image/person-net'
import graph from '@/lib/image/person-graph.json'
import { makeMask, paintStrokes, renderPhoto } from '@/lib/image/studio'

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
    const mask = await makeMask(source, 'plain', 0.5, null)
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
})
