import { deflate, inflate } from 'pako'
import { crc32 } from '@/lib/zip'
import { join } from '@/lib/image/jpeg'

const SIGNATURE = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

/** Chunks that change how the picture looks or prints. Everything else is notes and can go. */
const KEEP = new Set(['gAMA', 'cHRM', 'sRGB', 'iCCP', 'cICP', 'mDCV', 'cLLI', 'sBIT', 'pHYs', 'bKGD'])

type Chunk = { type: string; data: Uint8Array }

type Header = { width: number; height: number; depth: number; color: number; interlace: number }

function readChunks(bytes: Uint8Array): Chunk[] | null {
  for (let i = 0; i < 8; i++) if (bytes[i] !== SIGNATURE[i]) return null
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const chunks: Chunk[] = []
  let at = 8
  while (at + 12 <= bytes.length) {
    const length = view.getUint32(at)
    if (at + 12 + length > bytes.length) return null
    const type = String.fromCharCode(bytes[at + 4], bytes[at + 5], bytes[at + 6], bytes[at + 7])
    chunks.push({ type, data: bytes.subarray(at + 8, at + 8 + length) })
    at += 12 + length
    if (type === 'IEND') return chunks
  }
  return null
}

function writeChunks(chunks: Chunk[]): Uint8Array {
  const parts: Uint8Array[] = [SIGNATURE]
  for (const { type, data } of chunks) {
    const name = new Uint8Array([...type].map((c) => c.charCodeAt(0)))
    const head = new Uint8Array(4)
    new DataView(head.buffer).setUint32(0, data.length)
    const tail = new Uint8Array(4)
    new DataView(tail.buffer).setUint32(0, crc32(name, data))
    parts.push(head, name, data, tail)
  }
  return join(parts)
}

function headerChunk(h: Header): Chunk {
  const data = new Uint8Array(13)
  const view = new DataView(data.buffer)
  view.setUint32(0, h.width)
  view.setUint32(4, h.height)
  data.set([h.depth, h.color, 0, 0, h.interlace], 8)
  return { type: 'IHDR', data }
}

const CHANNELS: Record<number, number> = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }

function paeth(a: number, b: number, c: number): number {
  const p = a + b - c
  const pa = Math.abs(p - a)
  const pb = Math.abs(p - b)
  const pc = Math.abs(p - c)
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c
}

/** Undo PNG row filters. Also used for PDF images that store rows the same way. */
export function unfilter(data: Uint8Array, rowBytes: number, rows: number, bpp: number): Uint8Array {
  const out = new Uint8Array(rowBytes * rows)
  for (let y = 0; y < rows; y++) {
    const filter = data[y * (rowBytes + 1)]
    const from = y * (rowBytes + 1) + 1
    const row = y * rowBytes
    for (let x = 0; x < rowBytes; x++) {
      const left = x >= bpp ? out[row + x - bpp] : 0
      const up = y > 0 ? out[row + x - rowBytes] : 0
      const corner = y > 0 && x >= bpp ? out[row + x - rowBytes - bpp] : 0
      const add =
        filter === 0 ? 0 : filter === 1 ? left : filter === 2 ? up : filter === 3 ? (left + up) >> 1 : paeth(left, up, corner)
      out[row + x] = data[from + x] + add
    }
  }
  return out
}

/** Pick, row by row, the filter whose output has the smallest values. Those squeeze best. */
export function filterRows(raw: Uint8Array, rowBytes: number, rows: number, bpp: number, adaptive: boolean): Uint8Array {
  const out = new Uint8Array((rowBytes + 1) * rows)
  const trial = new Uint8Array(rowBytes)
  const best = new Uint8Array(rowBytes)
  for (let y = 0; y < rows; y++) {
    const row = y * rowBytes
    const to = y * (rowBytes + 1)
    if (!adaptive) {
      out.set(raw.subarray(row, row + rowBytes), to + 1)
      continue
    }
    let bestScore = Infinity
    let bestFilter = 0
    for (let filter = 0; filter < 5; filter++) {
      let score = 0
      for (let x = 0; x < rowBytes; x++) {
        const left = x >= bpp ? raw[row + x - bpp] : 0
        const up = y > 0 ? raw[row + x - rowBytes] : 0
        const corner = y > 0 && x >= bpp ? raw[row + x - rowBytes - bpp] : 0
        const sub =
          filter === 0 ? 0 : filter === 1 ? left : filter === 2 ? up : filter === 3 ? (left + up) >> 1 : paeth(left, up, corner)
        const value = (raw[row + x] - sub) & 0xff
        trial[x] = value
        score += value < 128 ? value : 256 - value
      }
      if (score < bestScore) {
        bestScore = score
        bestFilter = filter
        best.set(trial)
      }
    }
    out[to] = bestFilter
    out.set(best, to + 1)
  }
  return out
}

function packRows(raw: Uint8Array, rowBytes: number, rows: number, bpp: number): Uint8Array {
  const plain = deflate(filterRows(raw, rowBytes, rows, bpp, false), { level: 9 })
  const adaptive = deflate(filterRows(raw, rowBytes, rows, bpp, true), { level: 9 })
  return plain.length <= adaptive.length ? plain : adaptive
}

/**
 * Rewrite a PNG so it takes less room with every pixel identical.
 * Returns the input unchanged when the file uses something this does not handle.
 */
export function optimizePng(bytes: Uint8Array): Uint8Array {
  const chunks = readChunks(bytes)
  if (!chunks || chunks[0]?.type !== 'IHDR') return bytes
  if (chunks.some((c) => c.type === 'acTL')) return bytes // animated
  const ihdr = chunks[0].data
  const view = new DataView(ihdr.buffer, ihdr.byteOffset, ihdr.byteLength)
  const header: Header = {
    width: view.getUint32(0),
    height: view.getUint32(4),
    depth: ihdr[8],
    color: ihdr[9],
    interlace: ihdr[12],
  }
  const channels = CHANNELS[header.color]
  if (header.interlace !== 0 || !channels) return bytes

  const bitsPerPixel = header.depth * channels
  const rowBytes = Math.ceil((header.width * bitsPerPixel) / 8)
  const bpp = Math.max(1, bitsPerPixel >> 3)
  const filtered = inflate(join(chunks.filter((c) => c.type === 'IDAT').map((c) => c.data)))
  if (!filtered || filtered.length < (rowBytes + 1) * header.height) return bytes
  const raw = unfilter(filtered, rowBytes, header.height, bpp)

  const extras = chunks.filter((c) => KEEP.has(c.type))
  const palette = chunks.filter((c) => c.type === 'PLTE' || c.type === 'tRNS')
  const before = extras.filter((c) => c.type !== 'pHYs' && c.type !== 'bKGD')
  const after = extras.filter((c) => c.type === 'pHYs')

  const results: Uint8Array[] = []
  const build = (h: Header, tables: Chunk[], rows: Uint8Array, stride: number, pixelBytes: number, colourNotes: Chunk[]) =>
    results.push(
      writeChunks([
        headerChunk(h),
        ...colourNotes,
        ...tables,
        ...after,
        { type: 'IDAT', data: packRows(rows, stride, h.height, pixelBytes) },
        { type: 'IEND', data: new Uint8Array(0) },
      ])
    )

  const simple = header.depth === 8 && (header.color === 2 || header.color === 6) && palette.length === 0
  // sBIT describes each channel, so it no longer fits once the channel layout changes.
  const portable = before.filter((c) => c.type !== 'sBIT')
  const indexed = simple ? toPalette(raw, channels) : null
  if (indexed) {
    const packed = packIndices(indexed.indices, header.width, header.height, indexed.colors.length / 4)
    build(
      { ...header, depth: packed.depth, color: 3 },
      paletteChunks(indexed.colors),
      packed.rows,
      packed.rowBytes,
      1,
      portable
    )
  } else if (simple && header.color === 6 && isOpaque(raw)) {
    const rgb = new Uint8Array(header.width * header.height * 3)
    for (let i = 0, j = 0; i < raw.length; i += 4) {
      rgb[j++] = raw[i]
      rgb[j++] = raw[i + 1]
      rgb[j++] = raw[i + 2]
    }
    build({ ...header, color: 2 }, [], rgb, header.width * 3, 3, portable)
  } else {
    build(header, palette, raw, rowBytes, bpp, before)
  }
  const best = results.reduce((a, b) => (b.length < a.length ? b : a))
  return best.length < bytes.length ? best : bytes
}

function isOpaque(rgba: Uint8Array): boolean {
  for (let i = 3; i < rgba.length; i += 4) if (rgba[i] !== 255) return false
  return true
}

/** Exact palette when the picture has 256 colours or fewer, otherwise null. */
function toPalette(raw: Uint8Array, channels: number): { colors: Uint8Array; indices: Uint8Array } | null {
  const count = raw.length / channels
  const seen = new Map<number, number>()
  const indices = new Uint8Array(count)
  const colors: number[] = []
  let lastKey = -1
  let lastIndex = 0
  for (let i = 0, at = 0; i < count; i++, at += channels) {
    const alpha = channels === 4 ? raw[at + 3] : 255
    const key = raw[at] * 16777216 + raw[at + 1] * 65536 + raw[at + 2] * 256 + alpha
    if (key !== lastKey) {
      let index = seen.get(key)
      if (index === undefined) {
        if (seen.size === 256) return null
        index = seen.size
        seen.set(key, index)
        colors.push(raw[at], raw[at + 1], raw[at + 2], alpha)
      }
      lastKey = key
      lastIndex = index
    }
    indices[i] = lastIndex
  }
  return { colors: new Uint8Array(colors), indices }
}

function paletteChunks(colors: Uint8Array): Chunk[] {
  const n = colors.length / 4
  const plte = new Uint8Array(n * 3)
  const trns = new Uint8Array(n)
  let lastClear = -1
  for (let i = 0; i < n; i++) {
    plte.set(colors.subarray(i * 4, i * 4 + 3), i * 3)
    trns[i] = colors[i * 4 + 3]
    if (trns[i] !== 255) lastClear = i
  }
  const chunks: Chunk[] = [{ type: 'PLTE', data: plte }]
  if (lastClear >= 0) chunks.push({ type: 'tRNS', data: trns.subarray(0, lastClear + 1) })
  return chunks
}

function packIndices(indices: Uint8Array, width: number, height: number, colors: number) {
  const depth = colors <= 2 ? 1 : colors <= 4 ? 2 : colors <= 16 ? 4 : 8
  const rowBytes = Math.ceil((width * depth) / 8)
  if (depth === 8) return { depth, rowBytes, rows: indices }
  const rows = new Uint8Array(rowBytes * height)
  const perByte = 8 / depth
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const shift = 8 - depth * ((x % perByte) + 1)
      rows[y * rowBytes + Math.floor(x / perByte)] |= indices[y * width + x] << shift
    }
  }
  return { depth, rowBytes, rows }
}

function dpiChunk(dpi?: number): Chunk[] {
  if (!dpi) return []
  const data = new Uint8Array(9)
  const view = new DataView(data.buffer)
  const perMetre = Math.round(dpi / 0.0254)
  view.setUint32(0, perMetre)
  view.setUint32(4, perMetre)
  data[8] = 1
  return [{ type: 'pHYs', data }]
}

/** Record the print size in a PNG. Pixels are untouched. */
export function setPngDpi(bytes: Uint8Array, dpi: number): Uint8Array {
  const chunks = readChunks(bytes)
  if (!chunks) return bytes
  const rest = chunks.filter((c) => c.type !== 'pHYs')
  return writeChunks([rest[0], ...dpiChunk(dpi), ...rest.slice(1)])
}

/** Save pixels as a PNG with at most `maxColors` colours. Far smaller; gentle dithering hides the steps. */
export function encodePalettePng(
  rgba: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
  maxColors = 256,
  dpi?: number
): Uint8Array {
  const { colors, indices } = quantize(rgba, width, height, maxColors)
  const packed = packIndices(indices, width, height, colors.length / 4)
  return writeChunks([
    headerChunk({ width, height, depth: packed.depth, color: 3, interlace: 0 }),
    ...paletteChunks(colors),
    ...dpiChunk(dpi),
    { type: 'IDAT', data: packRows(packed.rows, packed.rowBytes, height, 1) },
    { type: 'IEND', data: new Uint8Array(0) },
  ])
}

type Box = { entries: number[]; weight: number; range: number; channel: number }

/** Median-cut colour reduction over red, green, blue and transparency. */
export function quantize(rgba: Uint8ClampedArray | Uint8Array, width: number, height: number, maxColors: number) {
  const exact = toPalette(rgba as Uint8Array, 4)
  if (exact && exact.colors.length / 4 <= maxColors) return exact

  // Group near-identical colours first so large photos stay quick. 5 bits a colour, 3 for transparency.
  const SIZE = 1 << 18
  const count = new Uint32Array(SIZE)
  const sums = [new Float64Array(SIZE), new Float64Array(SIZE), new Float64Array(SIZE), new Float64Array(SIZE)]
  const bucket = (r: number, g: number, b: number, a: number) =>
    ((r >> 3) << 13) | ((g >> 3) << 8) | ((b >> 3) << 3) | (a >> 5)
  for (let i = 0; i < rgba.length; i += 4) {
    const a = rgba[i + 3]
    const k = a === 0 ? 0 : bucket(rgba[i], rgba[i + 1], rgba[i + 2], a)
    count[k]++
    if (a === 0) continue
    for (let c = 0; c < 4; c++) sums[c][k] += rgba[i + c]
  }
  const used: number[] = []
  for (let k = 0; k < SIZE; k++) if (count[k]) used.push(k)
  const mean = used.map((k) => sums.map((s) => s[k] / count[k]))

  const measure = (entries: number[]): Box => {
    let weight = 0
    let range = -1
    let channel = 0
    for (let c = 0; c < 4; c++) {
      let low = Infinity
      let high = -Infinity
      for (const e of entries) {
        if (mean[e][c] < low) low = mean[e][c]
        if (mean[e][c] > high) high = mean[e][c]
      }
      const span = (high - low) * (c === 1 ? 1.2 : c === 3 ? 1.5 : 1)
      if (span > range) {
        range = span
        channel = c
      }
    }
    for (const e of entries) weight += count[used[e]]
    return { entries, weight, range, channel }
  }

  const boxes: Box[] = [measure(used.map((_, i) => i))]
  while (boxes.length < maxColors) {
    let pick = -1
    let score = 0
    boxes.forEach((box, i) => {
      const s = box.entries.length > 1 ? box.range * Math.sqrt(box.weight) : 0
      if (s > score) {
        score = s
        pick = i
      }
    })
    if (pick < 0) break
    const box = boxes[pick]
    const sorted = box.entries.sort((a, b) => mean[a][box.channel] - mean[b][box.channel])
    let half = box.weight / 2
    let cut = 0
    while (cut < sorted.length - 1 && half > 0) half -= count[used[sorted[cut++]]]
    cut = Math.min(Math.max(cut, 1), sorted.length - 1)
    boxes[pick] = measure(sorted.slice(0, cut))
    boxes.push(measure(sorted.slice(cut)))
  }

  const colors = new Uint8Array(boxes.length * 4)
  boxes.forEach((box, i) => {
    for (let c = 0; c < 4; c++) {
      let sum = 0
      for (const e of box.entries) sum += mean[e][c] * count[used[e]]
      colors[i * 4 + c] = Math.round(sum / box.weight)
    }
  })

  const nearestCache = new Int16Array(SIZE).fill(-1)
  const nearest = (r: number, g: number, b: number, a: number) => {
    const k = bucket(r, g, b, a)
    if (nearestCache[k] >= 0) return nearestCache[k]
    let best = 0
    let bestDistance = Infinity
    for (let i = 0; i < colors.length; i += 4) {
      const dr = r - colors[i]
      const dg = g - colors[i + 1]
      const db = b - colors[i + 2]
      const da = a - colors[i + 3]
      const d = dr * dr * 0.9 + dg * dg * 1.4 + db * db * 0.7 + da * da * 2
      if (d < bestDistance) {
        bestDistance = d
        best = i / 4
      }
    }
    nearestCache[k] = best
    return best
  }

  // Floyd-Steinberg at three quarters strength: smooth skies, little visible grain.
  const indices = new Uint8Array(width * height)
  let here = new Float32Array((width + 2) * 3)
  let below = new Float32Array((width + 2) * 3)
  const clamp = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : v)
  for (let y = 0; y < height; y++) {
    below.fill(0)
    for (let x = 0; x < width; x++) {
      const at = (y * width + x) * 4
      const a = rgba[at + 3]
      const e = (x + 1) * 3
      if (a === 0) {
        indices[y * width + x] = nearest(0, 0, 0, 0)
        continue
      }
      const r = clamp(rgba[at] + here[e])
      const g = clamp(rgba[at + 1] + here[e + 1])
      const b = clamp(rgba[at + 2] + here[e + 2])
      const index = nearest(Math.round(r), Math.round(g), Math.round(b), a)
      indices[y * width + x] = index
      const errors = [r - colors[index * 4], g - colors[index * 4 + 1], b - colors[index * 4 + 2]]
      for (let c = 0; c < 3; c++) {
        const err = errors[c] * 0.75
        here[e + 3 + c] += (err * 7) / 16
        below[e - 3 + c] += (err * 3) / 16
        below[e + c] += (err * 5) / 16
        below[e + 3 + c] += err / 16
      }
    }
    ;[here, below] = [below, here]
  }
  return { colors, indices }
}
