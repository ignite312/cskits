import { describe, expect, it } from 'vitest'
import { dragBox, largestBox, reshape, turnBox, turnPoint, type Box, type Grip } from '@/lib/image/crop'
import { toPixels, fromPixels } from '@/lib/image/presets'

const image = { width: 1000, height: 600 }
const inside = (b: Box) => b.x >= -1e-6 && b.y >= -1e-6 && b.x + b.w <= image.width + 1e-6 && b.y + b.h <= image.height + 1e-6

describe('crop box', () => {
  it('stays inside the picture and keeps its shape however it is dragged', () => {
    const grips: Grip[] = ['move', 'n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw']
    for (const ratio of [null, 1, 300 / 80, 35 / 45]) {
      for (const grip of grips) {
        let box = largestBox(image, ratio)
        box = { x: box.x + box.w * 0.2, y: box.y + box.h * 0.2, w: box.w * 0.5, h: box.h * 0.5 }
        for (const [dx, dy] of [[40, 25], [-5000, 300], [5000, 5000], [-30, -5000], [7, -9]]) {
          const next = dragBox(box, grip, dx, dy, image, ratio)
          expect(inside(next), `${ratio} ${grip} ${dx},${dy} ${JSON.stringify(next)}`).toBe(true)
          expect(next.w).toBeGreaterThan(0)
          expect(next.h).toBeGreaterThan(0)
          if (ratio) expect(next.w / next.h).toBeCloseTo(ratio, 5)
        }
      }
    }
  })

  it('keeps the far corner still', () => {
    const box = { x: 100, y: 100, w: 200, h: 200 }
    const next = dragBox(box, 'nw', 50, 10, image, 1)
    expect(next.x + next.w).toBe(300)
    expect(next.y + next.h).toBe(300)
  })

  it('reshapes inside the picture', () => {
    expect(inside(reshape({ x: 0, y: 0, w: 1000, h: 600 }, image, 4))).toBe(true)
  })

  it('turning right then left comes back', () => {
    const box = { x: 10, y: 20, w: 300, h: 100 }
    const turned = turnBox(box, image, 'right')
    expect(turned).toEqual({ x: 480, y: 10, w: 100, h: 300 })
    expect(turnBox(turned, { width: 600, height: 1000 }, 'left')).toEqual(box)
    expect(turnPoint(turnPoint([0.2, 0.7], 'right'), 'left').map((v) => +v.toFixed(6))).toEqual([0.2, 0.7])
  })
})

describe('units', () => {
  it('turns print sizes into pixels', () => {
    expect([toPixels(35, 'mm', 300), toPixels(45, 'mm', 300)]).toEqual([413, 531])
    expect(toPixels(2, 'in', 300)).toBe(600)
    expect(fromPixels(600, 'cm', 300)).toBe(5.08)
  })
})
