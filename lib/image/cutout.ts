/** Finding the subject of a picture. Plain arrays in, plain arrays out, so it runs anywhere. */

export type Method = 'person' | 'plain' | 'ink'

type Pixels = Uint8ClampedArray | Uint8Array

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v)
const ramp = (v: number, low: number, high: number) => {
  const t = clamp01((v - low) / (high - low))
  return t * t * (3 - 2 * t)
}

/** Average over a square, in time that does not depend on the radius. */
export function boxBlur(src: Float32Array, w: number, h: number, r: number): Float32Array {
  const radius = Math.max(0, Math.round(r))
  if (!radius) return src.slice()
  const pass = (input: Float32Array, length: number, lines: number, step: number, jump: number) => {
    const out = new Float32Array(input.length)
    for (let line = 0; line < lines; line++) {
      const base = line * jump
      let sum = 0
      let count = 0
      for (let i = 0; i < Math.min(radius, length); i++) {
        sum += input[base + i * step]
        count++
      }
      for (let i = 0; i < length; i++) {
        if (i + radius < length) {
          sum += input[base + (i + radius) * step]
          count++
        }
        if (i - radius - 1 >= 0) {
          sum -= input[base + (i - radius - 1) * step]
          count--
        }
        out[base + i * step] = sum / count
      }
    }
    return out
  }
  return pass(pass(src, w, h, 1, w), h, w, w, 1)
}

export function resizeMap(src: Float32Array, w: number, h: number, toW: number, toH: number): Float32Array {
  if (w === toW && h === toH) return src
  const out = new Float32Array(toW * toH)
  for (let y = 0; y < toH; y++) {
    const fy = Math.min(h - 1, Math.max(0, ((y + 0.5) * h) / toH - 0.5))
    const y0 = Math.floor(fy)
    const y1 = Math.min(h - 1, y0 + 1)
    const ty = fy - y0
    for (let x = 0; x < toW; x++) {
      const fx = Math.min(w - 1, Math.max(0, ((x + 0.5) * w) / toW - 0.5))
      const x0 = Math.floor(fx)
      const x1 = Math.min(w - 1, x0 + 1)
      const tx = fx - x0
      const top = src[y0 * w + x0] * (1 - tx) + src[y0 * w + x1] * tx
      const low = src[y1 * w + x0] * (1 - tx) + src[y1 * w + x1] * tx
      out[y * toW + x] = top * (1 - ty) + low * ty
    }
  }
  return out
}

function luma(rgba: Pixels, count: number): Float32Array {
  const out = new Float32Array(count)
  for (let i = 0, p = 0; i < count; i++, p += 4) out[i] = (rgba[p] * 0.299 + rgba[p + 1] * 0.587 + rgba[p + 2] * 0.114) / 255
  return out
}

/**
 * Guided filter: pulls a rough outline onto the real edges in the picture, so hair and
 * shoulders follow the photo and not the model's coarse grid.
 */
export function followEdges(rough: Float32Array, rgba: Pixels, w: number, h: number, radius: number, smooth = 2e-4): Float32Array {
  const guide = luma(rgba, w * h)
  const times = (a: Float32Array, b: Float32Array) => a.map((v, i) => v * b[i])
  const meanI = boxBlur(guide, w, h, radius)
  const meanP = boxBlur(rough, w, h, radius)
  const meanIP = boxBlur(times(guide, rough), w, h, radius)
  const meanII = boxBlur(times(guide, guide), w, h, radius)
  const a = new Float32Array(w * h)
  const b = new Float32Array(w * h)
  for (let i = 0; i < a.length; i++) {
    a[i] = (meanIP[i] - meanI[i] * meanP[i]) / (meanII[i] - meanI[i] * meanI[i] + smooth)
    b[i] = meanP[i] - a[i] * meanI[i]
  }
  const meanA = boxBlur(a, w, h, radius)
  const meanB = boxBlur(b, w, h, radius)
  return guide.map((v, i) => clamp01(meanA[i] * v + meanB[i]))
}

/** Turn a small, rough outline into a clean cut-out at full size. `reach` from -1 (tighter) to 1 (wider). */
export function refineAlpha(small: Float32Array, smallW: number, smallH: number, rgba: Pixels, w: number, h: number, reach: number): Float32Array {
  const rough = resizeMap(small, smallW, smallH, w, h)
  const radius = Math.max(2, Math.round(Math.max(w, h) / 110))
  const refined = followEdges(rough, rgba, w, h, radius)
  const middle = 0.5 - reach * 0.35
  const soft = 0.22
  const out = new Float32Array(w * h)
  for (let i = 0; i < out.length; i++) {
    // Far from the outline the rough answer is right. Near it, trust the picture's own edges.
    const sure = Math.abs(rough[i] - 0.5) > 0.47
    out[i] = ramp(sure ? rough[i] : refined[i], middle - soft, middle + soft)
  }
  return out
}

/** Distance between two colours, a little closer to how eyes see it than plain RGB. 0 to about 1. */
function distance(rgba: Pixels, p: number, r: number, g: number, b: number): number {
  const dr = rgba[p] - r
  const dg = rgba[p + 1] - g
  const db = rgba[p + 2] - b
  const mean = (rgba[p] + r) / 2
  return Math.sqrt((2 + mean / 256) * dr * dr + 4 * dg * dg + (2 + (255 - mean) / 256) * db * db) / 765
}

/**
 * Removes a plain wall or studio backdrop. Starts at the edges and spreads through similar
 * colours, so a white shirt in the middle is safe from a white wall behind it.
 */
export function plainAlpha(rgba: Pixels, w: number, h: number, tolerance: number): Float32Array {
  const limit = 0.03 + tolerance * 0.25
  const state = new Uint8Array(w * h) // 1 = background
  const queue = new Int32Array(w * h)
  let tail = 0
  // Lighting drifts across a wall, so each point compares with the average colour it spread from.
  const avg = new Float32Array(w * h * 3)
  const borderColour = median(rgba, w, h)
  const start = (i: number) => {
    const p = i * 4
    if (state[i] || distance(rgba, p, borderColour[0], borderColour[1], borderColour[2]) > limit * 1.6) return
    state[i] = 1
    avg.set([rgba[p], rgba[p + 1], rgba[p + 2]], i * 3)
    queue[tail++] = i
  }
  // Not from the bottom edge: a white shirt often runs off it, and would be taken for wall.
  for (let x = 0; x < w; x++) start(x)
  for (let y = 0; y < h; y++) {
    start(y * w)
    start(y * w + w - 1)
  }
  for (let head = 0; head < tail; head++) {
    const i = queue[head]
    const x = i % w
    const a = i * 3
    const near = [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]
    for (const n of near) {
      if (n < 0 || n >= state.length || state[n]) continue
      const p = n * 4
      if (rgba[p + 3] > 8) {
        if (distance(rgba, p, avg[a], avg[a + 1], avg[a + 2]) > limit) continue
        if (distance(rgba, p, borderColour[0], borderColour[1], borderColour[2]) > limit * 2.2) continue
      }
      state[n] = 1
      for (let c = 0; c < 3; c++) avg[n * 3 + c] = avg[a + c] * 0.97 + rgba[p + c] * 0.03
      queue[tail++] = n
    }
  }
  const hard = Float32Array.from(state, (s) => (s ? 0 : 1))
  // One pixel of softness, pulled slightly inward so no rim of the old wall is left.
  const soft = boxBlur(hard, w, h, 1)
  return soft.map((v) => ramp(v, 0.35, 0.95))
}

/**
 * How much plainAlpha should take away from this picture, or null when the background is not plain.
 * Turning it up first clears the wall, then nothing more goes for a while, then it eats the subject.
 * That quiet stretch is the right place.
 */
export function plainAmount(rgba: Pixels, w: number, h: number): number | null {
  const look = (amount: number) => {
    const alpha = plainAlpha(rgba, w, h, amount)
    let kept = 0
    for (const a of alpha) kept += a
    let gone = 0
    let border = 0
    const at = (i: number) => {
      gone += 1 - alpha[i]
      border++
    }
    for (let x = 0; x < w; x++) at(x)
    for (let y = 0; y < h * 0.7; y++) {
      at(y * w)
      at(y * w + w - 1)
    }
    return { amount, kept: kept / alpha.length, clear: gone / border }
  }
  let now = look(0)
  for (let step = 1; step <= 14 && now.kept > 0.01; step++) {
    const next = look(step * 0.05)
    const quiet = now.kept - next.kept < Math.max(0.004, now.kept * 0.04)
    if (now.clear > 0.9 && now.kept < 0.95 && quiet) return next.amount
    now = next
  }
  return null
}

function median(rgba: Pixels, w: number, h: number): [number, number, number] {
  const channel: number[][] = [[], [], []]
  const add = (i: number) => {
    for (let c = 0; c < 3; c++) channel[c].push(rgba[i * 4 + c])
  }
  const step = Math.max(1, Math.floor((w + h) / 400))
  // The bottom edge is often shoulders or a desk, so it has no say here.
  for (let x = 0; x < w; x += step) add(x)
  for (let y = 0; y < h * 0.7; y += step) {
    add(y * w)
    add(y * w + w - 1)
  }
  const pick = (list: number[]) => list.sort((a, b) => a - b)[list.length >> 1]
  return [pick(channel[0]), pick(channel[1]), pick(channel[2])]
}

/**
 * Lifts pen ink off paper. Compares each point with the paper around it, so shadows and
 * yellow paper disappear and only the strokes stay.
 */
export function inkAlpha(rgba: Pixels, w: number, h: number, strength: number): Float32Array {
  const light = luma(rgba, w * h)
  const r = Math.max(4, Math.round(Math.max(w, h) / 24))
  // Average the paper twice, the second time leaving the ink out.
  const first = boxBlur(light, w, h, r)
  const paperOnly = light.map((v, i) => (v > first[i] * 0.92 ? 1 : 0))
  const sum = boxBlur(light.map((v, i) => v * paperOnly[i]), w, h, r)
  const weight = boxBlur(paperOnly, w, h, r)
  const low = 0.22 - strength * 0.18
  return light.map((v, i) => {
    const paper = weight[i] > 0.02 ? sum[i] / weight[i] : first[i]
    return ramp((paper - v) / Math.max(0.05, paper), low, low + 0.22)
  })
}

/**
 * Edge pixels still carry some of the old background, which shows as a coloured rim.
 * Replace their colour with the nearest solid colour of the subject.
 */
export function cleanRim(rgba: Uint8ClampedArray, alpha: Float32Array, w: number, h: number) {
  let any = false
  for (let i = 0; i < alpha.length && !any; i++) any = alpha[i] > 0.02 && alpha[i] < 0.96
  if (!any) return
  const radius = Math.max(2, Math.round(Math.max(w, h) / 160))
  const solid = Float32Array.from(alpha, (a) => (a >= 0.96 ? 1 : 0))
  const weight = boxBlur(solid, w, h, radius)
  for (let c = 0; c < 3; c++) {
    const colour = new Float32Array(alpha.length)
    for (let i = 0; i < colour.length; i++) colour[i] = solid[i] ? rgba[i * 4 + c] : 0
    const spread = boxBlur(colour, w, h, radius)
    for (let i = 0; i < colour.length; i++) {
      if (solid[i] || weight[i] < 0.004 || alpha[i] <= 0.02) continue
      const mix = (1 - alpha[i]) * 0.9
      rgba[i * 4 + c] = rgba[i * 4 + c] * (1 - mix) + (spread[i] / weight[i]) * mix
    }
  }
}

/** The part of the picture the subject fills, as shares of its width and height. */
export function subjectBounds(alpha: Float32Array, w: number, h: number) {
  let [left, top, right, bottom] = [w, h, -1, -1]
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (alpha[y * w + x] < 0.5) continue
      if (x < left) left = x
      if (x > right) right = x
      if (y < top) top = y
      if (y > bottom) bottom = y
    }
  }
  if (right < left) return null
  return { x: left / w, y: top / h, w: (right - left + 1) / w, h: (bottom - top + 1) / h }
}
