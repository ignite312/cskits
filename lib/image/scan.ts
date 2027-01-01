import { canvasToBlob, context2d, drawScaled, makeCanvas, releaseCanvas, type AnyCanvas } from '@/lib/canvas'
import { WHOLE, type Corners, type Point } from './corners'
import { boxBlur } from './cutout'
import { decodeToCanvas } from './decode'
import { findPaper, spread } from './paper'

/** Turns a photo of a page into a flat, clean page. */

/** 'colour' makes the paper white and keeps the colours, 'black' is ink only, 'photo' changes no colours. */
export type Look = 'colour' | 'black' | 'photo'

const LOOK_EDGE = 1000
const INSET = 0.006

export function findCorners(photo: AnyCanvas): Corners | null {
  const scale = Math.min(1, LOOK_EDGE / Math.max(photo.width, photo.height))
  const small = drawScaled(photo, 0, 0, photo.width, photo.height, Math.max(1, Math.round(photo.width * scale)), Math.max(1, Math.round(photo.height * scale)))
  const { data } = context2d(small, true).getImageData(0, 0, small.width, small.height)
  const corners = findPaper(data, small.width, small.height)
  releaseCanvas(small)
  if (!corners) return null
  // A hair inside the sheet, so no line of the table shows along the edge.
  const middle = [0, 1].map((n) => corners.reduce((sum, p) => sum + p[n], 0) / 4)
  return corners.map(([x, y]) => [x + (middle[0] - x) * INSET, y + (middle[1] - y) * INSET]) as Corners
}

const PAPERS = [Math.SQRT2, 11 / 8.5]

/**
 * How wide the page is for its height. The sides in a photo taken at a slant mislead, so this works
 * out the slant first, the way a camera sees a flat rectangle (Zhang and He, 2006).
 */
export function pageShape(corners: Corners, width: number, height: number): number {
  const [tl, tr, br, bl] = corners.map(([x, y]) => [(x - 0.5) * width, (y - 0.5) * height, 1])
  const cross = (a: number[], b: number[]) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
  const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
  const k2 = dot(cross(tl, br), bl) / dot(cross(tr, br), bl)
  const k3 = dot(cross(tl, br), tr) / dot(cross(bl, br), tr)
  const across = tr.map((v, i) => k2 * v - tl[i])
  const down = bl.map((v, i) => k3 * v - tl[i])
  const long = Math.max(width, height)
  // Phone cameras see about this wide. The photo says so itself only when the slant is strong.
  let lens = long * 0.78
  const own = Math.sqrt(-(across[0] * down[0] + across[1] * down[1]) / (across[2] * down[2]))
  if (own > long * 0.6 && own < long * 1.6) lens = own
  const size = ([x, y, z]: number[]) => Math.hypot(x / lens, y / lens, z)
  const shape = size(across) / size(down)
  if (!Number.isFinite(shape) || shape < 0.08 || shape > 12) return width / height
  const tall = shape < 1 ? 1 / shape : shape
  // Nearly the shape of a common paper is that paper, seen with an unsteady hand.
  const paper = PAPERS.find((p) => Math.abs(tall / p - 1) < 0.045)
  return paper ? (shape < 1 ? 1 / paper : paper) : shape
}

/** What takes the finished page's points back to the photo. Both in pixels. */
function wayBack(to: Point[], w: number, h: number) {
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = to
  const dx1 = x1 - x2
  const dx2 = x3 - x2
  const dx3 = x0 - x1 + x2 - x3
  const dy1 = y1 - y2
  const dy2 = y3 - y2
  const dy3 = y0 - y1 + y2 - y3
  const det = dx1 * dy2 - dx2 * dy1
  const g = (dx3 * dy2 - dx2 * dy3) / det
  const k = (dx1 * dy3 - dx3 * dy1) / det
  return [(x1 - x0 + g * x1) / w, (x3 - x0 + k * x3) / h, x0, (y1 - y0 + g * y1) / w, (y3 - y0 + k * y3) / h, y0, g / w, k / h]
}

/** Cuts the page out of the photo and pulls it straight. Its longer side is at most `edge` pixels. */
export function flatten(photo: AnyCanvas, corners: Corners, edge = 1500): ImageData {
  const points = corners.map(([x, y]) => [x * photo.width, y * photo.height] as Point)
  const side = (a: number, b: number) => Math.hypot(points[a][0] - points[b][0], points[a][1] - points[b][1])
  const shape = pageShape(corners, photo.width, photo.height)
  // As big as the sharpest sides, so no detail is lost.
  const wide = Math.max(side(0, 1), side(3, 2), Math.max(side(0, 3), side(1, 2)) * shape)
  const fit = Math.min(1, edge / Math.max(wide, wide / shape))
  const w = Math.max(1, Math.round(wide * fit))
  const h = Math.max(1, Math.round((wide / shape) * fit))

  // A much smaller page is read from a smaller photo, or thin strokes would be skipped.
  const near = fit < 0.7 ? drawScaled(photo, 0, 0, photo.width, photo.height, Math.round(photo.width * fit), Math.round(photo.height * fit)) : photo
  const { width: pw, height: ph } = near
  const from = context2d(near, true).getImageData(0, 0, pw, ph).data
  if (near !== photo) releaseCanvas(near)
  const [a, b, c, d, e, f, g, k] = wayBack(corners.map(([x, y]) => [x * pw, y * ph]), w, h)

  const page = new ImageData(w, h)
  const out = page.data
  for (let y = 0, i = 0; y < h; y++) {
    for (let x = 0; x < w; x++, i += 4) {
      const u = x + 0.5
      const v = y + 0.5
      const z = g * u + k * v + 1
      const sx = Math.min(pw - 1, Math.max(0, (a * u + b * v + c) / z - 0.5))
      const sy = Math.min(ph - 1, Math.max(0, (d * u + e * v + f) / z - 0.5))
      const x0 = sx | 0
      const y0 = sy | 0
      const fx = sx - x0
      const fy = sy - y0
      const p = (y0 * pw + x0) * 4
      const right = x0 < pw - 1 ? 4 : 0
      const below = y0 < ph - 1 ? pw * 4 : 0
      for (let n = 0; n < 3; n++) {
        const top = from[p + n] * (1 - fx) + from[p + right + n] * fx
        const low = from[p + below + n] * (1 - fx) + from[p + below + right + n] * fx
        out[i + n] = top * (1 - fy) + low * fy + 0.5
      }
      out[i + 3] = 255
    }
  }
  return page
}

/** The colour of the bare paper all over the page, as a small map for each channel, 0 to 255. */
function paperLight({ data, width, height }: ImageData) {
  const cell = Math.max(4, Math.round(Math.max(width, height) / 72))
  const w = Math.ceil(width / cell)
  const h = Math.ceil(height / cell)
  const maps = [0, 1, 2].map(() => new Float32Array(w * h))
  const counts = new Uint16Array(256)
  for (let cy = 0; cy < h; cy++) {
    for (let cx = 0; cx < w; cx++) {
      const [x1, y1] = [Math.min(width, (cx + 1) * cell), Math.min(height, (cy + 1) * cell)]
      for (let c = 0; c < 3; c++) {
        counts.fill(0)
        let all = 0
        for (let y = cy * cell; y < y1; y += 2) for (let x = cx * cell; x < x1; x += 2, all++) counts[data[(y * width + x) * 4 + c]]++
        // Most of a written line is still bare paper, so the lighter part of each patch shows its colour.
        let left = all * 0.25
        let level = 255
        while (level > 0 && (left -= counts[level]) > 0) level--
        maps[c][cy * w + cx] = level
      }
    }
  }
  const smooth = maps.map((map) => {
    // Headings and dark boxes are narrower than this. The light of the paper around them passes over them.
    const over = spread(spread(map, w, h, 4, Math.max), w, h, 4, Math.min)
    const sorted = over.slice().sort()
    // A picture wider than that must not be taken for paper, or it would be washed out.
    const floor = sorted[Math.floor(sorted.length * 0.9)] * 0.45
    return boxBlur(over.map((v) => Math.max(v, floor, 8)), w, h, 1)
  })
  return { maps: smooth, w, h, cell }
}

/**
 * How dark the writing is next to bare paper, all over the page: near 0.2 for print, near 0.8 for a
 * hard pencil. And how dark the grain of the paper itself gets, which should turn white.
 */
function inkLevels({ data, width, height }: ImageData, { maps, w, h, cell }: ReturnType<typeof paperLight>) {
  const counts = Array.from({ length: w * h }, () => new Uint16Array(221))
  const all = new Uint32Array(221)
  for (let y = 1; y < height; y += 2) {
    for (let x = 1; x < width; x += 2) {
      const at = Math.floor(y / cell) * w + Math.floor(x / cell)
      const level = Math.min(220, Math.round((data[(y * width + x) * 4 + 1] / maps[1][at]) * 200))
      counts[at][level]++
      all[level]++
    }
  }
  const at = (of: Uint16Array | Uint32Array, share: number) => {
    let left = 0
    for (const count of of) left += count * share
    let level = 0
    while (level < 220 && (left -= of[level]) > 0) level++
    return level / 200
  }
  const darkest = Float32Array.from(counts, (of) => at(of, 0.03))
  // A patch between two words takes its level from the words around it.
  const ink = boxBlur(spread(darkest, w, h, 3, Math.min), w, h, 3)
  const middle = at(all, 0.5)
  const grain = at(all, 0.84) - middle
  return { ink, paper: Math.min(0.94, Math.max(0.84, middle - 2 * grain)) }
}

/** Evens out the light, so shadows and yellow lamps disappear, and makes the paper white. */
export function clean(page: ImageData, look: Look) {
  if (look === 'photo') return
  const { data, width, height } = page
  const light = paperLight(page)
  const { w, h, cell } = light
  const { ink, paper } = inkLevels(page, light)
  // Faint writing gets more contrast. Print already has enough.
  const lowest = ink.map((v) => (look === 'black' ? Math.min(paper - 0.16, Math.max(0.5, v + 0.03)) : Math.min(paper - 0.28, Math.max(0.1, v - 0.1))))
  const grid = [...light.maps, lowest]
  const row = grid.map(() => new Float32Array(w))
  for (let y = 0; y < height; y++) {
    const fy = Math.min(h - 1, Math.max(0, (y + 0.5) / cell - 0.5))
    const y0 = Math.floor(fy)
    const y1 = Math.min(h - 1, y0 + 1)
    grid.forEach((map, c) => {
      for (let x = 0; x < w; x++) row[c][x] = map[y0 * w + x] * (1 - (fy - y0)) + map[y1 * w + x] * (fy - y0)
    })
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4
      const fx = Math.min(w - 1, Math.max(0, (x + 0.5) / cell - 0.5))
      const x0 = fx | 0
      const x1 = Math.min(w - 1, x0 + 1)
      const tx = fx - x0
      const here = (c: number) => row[c][x0] * (1 - tx) + row[c][x1] * tx
      const low = here(3)
      const scale = 255 / (paper - low)
      const [r, g, b] = [data[i] / here(0), data[i + 1] / here(1), data[i + 2] / here(2)]
      if (look === 'black') {
        data[i] = data[i + 1] = data[i + 2] = (r * 0.299 + g * 0.587 + b * 0.114 - low) * scale
      } else {
        data[i] = (r - low) * scale
        data[i + 1] = (g - low) * scale
        data[i + 2] = (b - low) * scale
      }
    }
  }
}

/** `found` is false when no paper was seen, and the whole photo is used. */
export type Scan = { blob: Blob; corners: Corners; found: boolean }

/** One photo to one finished page, as a JPEG. Without corners, it looks for the paper first. */
export async function scanPhoto(file: File, given: Corners | null, look: Look, edge: number): Promise<Scan> {
  const photo = await decodeToCanvas(file, file.name)
  const own = given ?? findCorners(photo)
  const corners = own ?? WHOLE
  const page = flatten(photo, corners, edge)
  releaseCanvas(photo)
  clean(page, look)
  const canvas = makeCanvas(page.width, page.height)
  context2d(canvas, true).putImageData(page, 0, 0)
  const blob = await canvasToBlob(canvas, 'image/jpeg', 0.85)
  releaseCanvas(canvas)
  return { blob, corners, found: Boolean(own) }
}
