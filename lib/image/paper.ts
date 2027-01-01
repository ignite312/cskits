import type { Corners, Point } from './corners'
import { boxBlur } from './cutout'

/** Finding a sheet of paper in a photo. Plain arrays in, plain numbers out, so it runs anywhere. */

type Pixels = Uint8ClampedArray | Uint8Array
/** The points where nx * x + ny * y = d. */
type Line = { nx: number; ny: number; d: number }
/** `sums` and `signs` add up the edge found along the line, so any stretch of it can be looked up at once. */
type Traced = Line & { angle: number; frame: boolean; sums: Float32Array; signs: Float32Array }

const SMALL = 360
const ANGLES = 180
/** How much an edge of the photo itself counts as an edge of the paper, for paper that runs out of the picture. */
const FRAME = 0.3
const LINES = 14
/** Paper is lighter than what it lies on along nearly all of its sides (0.83 and up in test photos). Other things manage about half. */
const SURE = 0.75

const clamp = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v))
const cross = (a: Line, b: Line): Point | null => {
  const det = a.nx * b.ny - a.ny * b.nx
  return Math.abs(det) < 1e-6 ? null : [(a.d * b.ny - b.d * a.ny) / det, (a.nx * b.d - b.nx * a.d) / det]
}

/** The corners of the paper, or null when no clear sheet shows. Works best on a copy about 1000 pixels long. */
export function findPaper(rgba: Pixels, w: number, h: number): Corners | null {
  const step = Math.max(1, Math.ceil(Math.max(w, h) / SMALL))
  const sw = Math.floor(w / step)
  const sh = Math.floor(h / step)
  if (sw < 24 || sh < 24) return null
  const edges = findEdges(shrink(rgba, w, h, step, sw, sh), sw, sh)
  const sides = bestSheet(findLines(edges, sw, sh), sw, sh)
  if (!sides) return null
  // The small copy finds the sheet. The bigger one says exactly where each side runs.
  const light = channels(rgba, w * h)
  const exact = sides.map((side, i) => {
    if (side.frame) return { nx: side.nx, ny: side.ny, d: side.d * step }
    const from = cross(side, sides[(i + 3) % 4])!
    const to = cross(side, sides[(i + 1) % 4])!
    return settle(light, w, h, [from[0] * step, from[1] * step], [to[0] * step, to[1] * step], step * 2 + 1)
  })
  const corners = exact.map((side, i) => cross(exact[(i + 3) % 4], side))
  if (corners.some((c) => !c)) return null
  // Something as light as the paper can lie against one side, so the others are enough.
  const clear = exact.filter((side, i) => sides[i].frame || differs(light, w, h, side, corners[i]!, corners[(i + 1) % 4]!, corners[(i + 2) % 4]!))
  if (clear.length < 3) return null
  return upright((corners as Point[]).map(([x, y]) => [clamp(x / w, 0, 1), clamp(y / h, 0, 1)]) as Corners, w, h)
}

function shrink(rgba: Pixels, w: number, h: number, step: number, sw: number, sh: number): Float32Array[] {
  return [0, 1, 2].map((c) => {
    const out = new Float32Array(sw * sh)
    for (let y = 0; y < sh; y++) {
      for (let x = 0; x < sw; x++) {
        let sum = 0
        for (let j = 0; j < step; j++) for (let i = 0; i < step; i++) sum += rgba[((y * step + j) * w + x * step + i) * 4 + c]
        out[y * sw + x] = sum / (step * step * 255)
      }
    }
    return out
  })
}

const channels = (rgba: Pixels, count: number) =>
  [0, 1, 2].map((c) => {
    const out = new Float32Array(count)
    for (let i = 0; i < count; i++) out[i] = rgba[i * 4 + c] / 255
    return out
  })

/** The lightest (or darkest) value within r steps, along rows and then columns. */
export function spread(src: Float32Array, w: number, h: number, r: number, pick: (a: number, b: number) => number): Float32Array {
  const pass = (from: Float32Array, length: number, lines: number, step: number, jump: number) => {
    const out = new Float32Array(from.length)
    for (let line = 0; line < lines; line++) {
      for (let i = 0; i < length; i++) {
        let best = from[line * jump + i * step]
        for (let j = Math.max(0, i - r); j <= Math.min(length - 1, i + r); j++) best = pick(best, from[line * jump + j * step])
        out[line * jump + i * step] = best
      }
    }
    return out
  }
  return pass(pass(src, w, h, 1, w), h, w, w, 1)
}

type Edges = { strength: Float32Array; gx: Float32Array; gy: Float32Array }

/** Where light changes quickly, in whichever colour shows it best, and which way it gets lighter. */
function findEdges(colours: Float32Array[], w: number, h: number): Edges {
  const count = w * h
  const strength = new Float32Array(count)
  const gx = new Float32Array(count)
  const gy = new Float32Array(count)
  for (const colour of colours) {
    // Writing is thin and dark. Spreading the light and taking it back again wipes it off the paper.
    const plain = boxBlur(spread(spread(colour, w, h, 3, Math.max), w, h, 3, Math.min), w, h, 1)
    for (let y = 2; y < h - 2; y++) {
      for (let x = 2; x < w - 2; x++) {
        const i = y * w + x
        const dx = (plain[i + 1] - plain[i - 1]) * 2 + plain[i - w + 1] - plain[i - w - 1] + plain[i + w + 1] - plain[i + w - 1]
        const dy = (plain[i + w] - plain[i - w]) * 2 + plain[i + w - 1] - plain[i - w - 1] + plain[i + w + 1] - plain[i - w + 1]
        const size = Math.hypot(dx, dy)
        if (size <= strength[i]) continue
        strength[i] = size
        gx[i] = dx / size
        gy[i] = dy / size
      }
    }
  }
  // What counts as strong depends on the photo: white paper on a pale table has only faint edges.
  const sorted = strength.slice().sort()
  const full = clamp(sorted[Math.floor(count * 0.95)], 0.06, 0.5)
  for (let i = 0; i < count; i++) strength[i] = Math.min(1, strength[i] / full)
  return { strength, gx, gy }
}

/** The straight lines with the most edge along them. */
function findLines(edges: Edges, w: number, h: number): Traced[] {
  const reach = Math.ceil(Math.hypot(w, h))
  const width = reach * 2 + 1
  const votes = new Float32Array(ANGLES * width)
  const cos = Array.from({ length: ANGLES }, (_, a) => Math.cos((a * Math.PI) / ANGLES))
  const sin = Array.from({ length: ANGLES }, (_, a) => Math.sin((a * Math.PI) / ANGLES))
  for (let y = 2; y < h - 2; y++) {
    for (let x = 2; x < w - 2; x++) {
      const i = y * w + x
      if (edges.strength[i] < 0.2) continue
      const middle = Math.round((Math.atan2(edges.gy[i], edges.gx[i]) * ANGLES) / Math.PI)
      for (let a = middle - 5; a <= middle + 5; a++) {
        const k = (a + ANGLES * 2) % ANGLES
        votes[k * width + Math.round(x * cos[k] + y * sin[k]) + reach] += edges.strength[i]
      }
    }
  }
  const found: Traced[] = []
  const take = (level: boolean) => {
    for (let n = 0; n < LINES; n++) {
      let best = 0
      let at = -1
      for (let a = 0; a < ANGLES; a++) {
        if (a > ANGLES / 4 && a < (ANGLES * 3) / 4 !== level) continue
        for (let r = 0; r < width; r++) {
          if (votes[a * width + r] > best) [best, at] = [votes[a * width + r], a * width + r]
        }
      }
      if (best < Math.min(w, h) * 0.12) break
      const a = Math.floor(at / width)
      const d = (at % width) - reach
      found.push(trace({ nx: cos[a], ny: sin[a], d }, edges, w, h, false))
      // Clear its neighbours, so the next one is another line and not the same one again.
      for (let da = -6; da <= 6; da++) {
        const k = (a + da + ANGLES) % ANGLES
        const sign = a + da < 0 || a + da >= ANGLES ? -1 : 1
        // Lines that differ a little in angle meet at the middle of the photo, not at its corner.
        const near = Math.round(sign * (d - (cos[a] * w + sin[a] * h) / 2) + (cos[k] * w + sin[k] * h) / 2)
        for (let r = near - 5; r <= near + 5; r++) if (r + reach >= 0 && r + reach < width) votes[k * width + r + reach] = 0
      }
    }
  }
  take(true)
  take(false)
  const frame = (nx: number, ny: number, d: number) => trace({ nx, ny, d }, edges, w, h, true)
  return [...found, frame(1, 0, 0), frame(1, 0, w), frame(0, 1, 0), frame(0, 1, h)]
}

const span = (w: number, h: number) => Math.ceil(Math.hypot(w, h))

function trace(line: Line, { strength, gx, gy }: Edges, w: number, h: number, frame: boolean): Traced {
  const reach = span(w, h)
  const sums = new Float32Array(reach * 2 + 2)
  const signs = new Float32Array(reach * 2 + 2)
  for (let t = -reach; t <= reach; t++) {
    let best = 0
    let sign = 0
    for (let off = -2; off <= 2 && !frame; off++) {
      const x = Math.round(line.nx * (line.d + off) - line.ny * t)
      const y = Math.round(line.ny * (line.d + off) + line.nx * t)
      if (x < 0 || y < 0 || x >= w || y >= h) continue
      const i = y * w + x
      const along = gx[i] * line.nx + gy[i] * line.ny
      if (Math.abs(along) > 0.85 && strength[i] > best) [best, sign] = [strength[i], Math.sign(along) * strength[i]]
    }
    sums[t + reach + 1] = sums[t + reach] + (frame ? FRAME : best)
    signs[t + reach + 1] = signs[t + reach] + sign
  }
  const angle = (Math.atan2(line.ny, line.nx) * 180) / Math.PI
  return { ...line, angle, frame, sums, signs }
}

/** How much of the side between two corners really shows an edge, and how far it agrees on which side is lighter. */
function support(line: Traced, a: Point, b: Point, reach: number) {
  const at = (p: Point) => clamp(Math.round(p[1] * line.nx - p[0] * line.ny) + reach, 0, reach * 2 + 1)
  const [from, to] = [at(a), at(b)].sort((x, y) => x - y)
  const length = Math.max(1, to - from)
  return { edge: (line.sums[to] - line.sums[from]) / length, sign: (line.signs[to] - line.signs[from]) / length }
}

const apart = (a: Traced, b: Traced) => {
  const gap = Math.abs(a.angle - b.angle) % 180
  return Math.min(gap, 180 - gap)
}

function bestSheet(lines: Traced[], w: number, h: number): Traced[] | null {
  const reach = span(w, h)
  let best: Traced[] | null = null
  let top = 0
  const pairs: [Traced, Traced][] = []
  for (let i = 0; i < lines.length; i++) {
    for (let j = i + 1; j < lines.length; j++) if (apart(lines[i], lines[j]) < 35) pairs.push([lines[i], lines[j]])
  }
  for (let p = 0; p < pairs.length; p++) {
    const [a, b] = pairs[p]
    for (let q = p + 1; q < pairs.length; q++) {
      const [c, d] = pairs[q]
      if (apart(a, c) < 50 || apart(b, d) < 50 || apart(a, d) < 50 || apart(b, c) < 50) continue
      const cut = [a, b, c, d].filter((side) => side.frame).length
      if (cut > 2) continue
      // Sides in order around the sheet.
      const sides = [a, c, b, d]
      const corners = sides.map((side, i) => cross(sides[(i + 3) % 4], side)!)
      if (corners.some(([x, y]) => x < -w * 0.04 || y < -h * 0.04 || x > w * 1.04 || y > h * 1.04)) continue
      const size = area(corners) / (w * h)
      if (size < 0.1) continue
      const lengths = corners.map((p, i) => Math.hypot(p[0] - corners[(i + 1) % 4][0], p[1] - corners[(i + 1) % 4][1]))
      if (Math.min(...lengths) < Math.min(w, h) * 0.15) continue
      if (lengths[0] / lengths[2] > 2.5 || lengths[2] / lengths[0] > 2.5 || lengths[1] / lengths[3] > 2.5 || lengths[3] / lengths[1] > 2.5) continue
      const middle: Point = [corners.reduce((s, p) => s + p[0], 0) / 4, corners.reduce((s, p) => s + p[1], 0) / 4]
      let least = 1
      let sum = 0
      let lighter = 0
      for (let i = 0; i < 4; i++) {
        const { edge, sign } = support(sides[i], corners[i], corners[(i + 1) % 4], reach)
        const inward = Math.sign(middle[0] * sides[i].nx + middle[1] * sides[i].ny - sides[i].d)
        least = Math.min(least, edge)
        sum += edge
        lighter += sign * inward
      }
      // A big sheet beats a table printed on it.
      const score = (least * 0.5 + (sum / 4) * 0.5) * (0.85 + (lighter / 4) * 0.25) * size ** 0.22
      if (score <= top || lighter / (4 - cut) < SURE) continue
      top = score
      best = sides
    }
  }
  return best
}

const area = (p: Point[]) => Math.abs(p.reduce((sum, [x, y], i) => sum + x * p[(i + 1) % p.length][1] - p[(i + 1) % p.length][0] * y, 0)) / 2

/** Follow one side on the bigger copy: find the sharpest change near it at many places, then draw the line through those. */
function settle(colours: Float32Array[], w: number, h: number, from: Point, to: Point, reach: number): Line {
  const length = Math.hypot(to[0] - from[0], to[1] - from[1])
  const [tx, ty] = [(to[0] - from[0]) / length, (to[1] - from[1]) / length]
  const [nx, ny] = [-ty, tx]
  const places = 64
  const tall = reach * 2 + 1
  const steps = colours.map((colour) => {
    const read = (x: number, y: number) => colour[clamp(Math.round(y), 0, h - 1) * w + clamp(Math.round(x), 0, w - 1)]
    const out = new Float32Array(places * tall)
    for (let p = 0; p < places; p++) {
      const t = length * (0.04 + (0.92 * (p + 0.5)) / places)
      for (let o = -reach; o <= reach; o++) {
        const x = from[0] + tx * t + nx * o
        const y = from[1] + ty * t + ny * o
        let sum = 0
        // A little along the side too, so grain in the table does not count.
        for (let s = -2; s <= 2; s++) sum += read(x + nx * 1.5 + tx * s, y + ny * 1.5 + ty * s) - read(x - nx * 1.5 + tx * s, y - ny * 1.5 + ty * s)
        out[p * tall + o + reach] = sum / 5
      }
    }
    return out
  })
  // The colour and direction that change most on the whole are the paper's edge.
  let used = steps[0]
  let sign = 1
  let most = -1
  for (const step of steps) {
    for (const way of [1, -1]) {
      let sum = 0
      for (let p = 0; p < places; p++) {
        let best = 0
        for (let o = 0; o < tall; o++) best = Math.max(best, step[p * tall + o] * way)
        sum += best
      }
      if (sum > most) [most, used, sign] = [sum, step, way]
    }
  }
  const points: [number, number, number][] = []
  for (let p = 0; p < places; p++) {
    let at = reach
    let best = 0
    for (let o = 0; o < tall; o++) if (used[p * tall + o] * sign > best) [best, at] = [used[p * tall + o] * sign, o]
    if (best > 0.015) points.push([length * (0.04 + (0.92 * (p + 0.5)) / places), at - reach, best])
  }
  let [slope, lift] = [0, 0]
  let kept = points
  for (let round = 0; round < 6 && kept.length >= 8; round++) {
    ;[slope, lift] = straight(kept)
    const limit = Math.max(1.2, reach * 0.6 ** (round + 1))
    kept = points.filter(([t, o]) => Math.abs(slope * t + lift - o) <= limit)
  }
  if (kept.length < places * 0.25) [slope, lift] = [0, 0]
  const a: Point = [from[0] + nx * lift, from[1] + ny * lift]
  const b: Point = [to[0] + nx * (lift + slope * length), to[1] + ny * (lift + slope * length)]
  const size = Math.hypot(b[0] - a[0], b[1] - a[1])
  const line = { nx: -(b[1] - a[1]) / size, ny: (b[0] - a[0]) / size }
  return { ...line, d: line.nx * a[0] + line.ny * a[1] }
}

function straight(points: [number, number, number][]): [number, number] {
  let [n, x, y, xx, xy] = [0, 0, 0, 0, 0]
  for (const [t, o, weight] of points) {
    n += weight
    x += t * weight
    y += o * weight
    xx += t * t * weight
    xy += t * o * weight
  }
  const slope = (n * xy - x * y) / (n * xx - x * x || 1)
  return [slope, (y - slope * x) / n]
}

/**
 * Whether the colour just inside one side of the sheet is another than just outside it. Light writing
 * on a dark screen makes an even, lighter block too, but between its letters it is the same as around it.
 */
function differs(colours: Float32Array[], w: number, h: number, side: Line, from: Point, to: Point, within: Point): boolean {
  const inward = Math.sign(within[0] * side.nx + within[1] * side.ny - side.d)
  return colours.some((colour) => {
    const change: number[] = []
    for (let p = 0; p < 320; p++) {
      const t = 0.05 + (0.9 * p) / 319
      const x = from[0] + (to[0] - from[0]) * t
      const y = from[1] + (to[1] - from[1]) * t
      // From 1% to 5% of the photo away, so lines of writing and the gaps between them both count.
      const off = Math.max(w, h) * (0.01 + (p % 9) * 0.005)
      const read = (o: number) => {
        const [px, py] = [Math.round(x + side.nx * o * inward), Math.round(y + side.ny * o * inward)]
        return px < 0 || py < 0 || px >= w || py >= h ? null : colour[py * w + px]
      }
      const [inside, outside] = [read(off), read(-off)]
      if (inside !== null && outside !== null) change.push(inside - outside)
    }
    // Nothing of the table shows past this side, so there is nothing to compare.
    if (change.length < 40) return true
    return Math.abs(change.sort((a, b) => a - b)[change.length >> 1]) > 0.02
  })
}

/** Puts the corners in reading order, starting with the one nearest the top left. */
function upright(corners: Corners, w: number, h: number): Corners {
  let list = corners.map(([x, y]) => [x * w, y * h] as Point)
  const turn = list.reduce((sum, [x, y], i) => sum + x * list[(i + 1) % 4][1] - list[(i + 1) % 4][0] * y, 0)
  if (turn < 0) list = list.reverse()
  let first = 0
  list.forEach(([x, y], i) => {
    if (x + y < list[first][0] + list[first][1]) first = i
  })
  return [0, 1, 2, 3].map((i) => {
    const [x, y] = list[(first + i) % 4]
    return [x / w, y / h]
  }) as Corners
}
