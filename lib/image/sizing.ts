import { PRESETS, toPixels, type Unit } from './presets'

/** What the size fields of the photo studio mean, kept apart from the screen so it can be tested. */

export const SHAPES: { id: string; name: string; ratio: number | null }[] = [
  { id: 'free', name: 'Any shape', ratio: null },
  { id: '1:1', name: 'Square, 1:1', ratio: 1 },
  { id: '4:5', name: 'Portrait, 4:5', ratio: 4 / 5 },
  { id: '3:4', name: 'Portrait, 3:4', ratio: 3 / 4 },
  { id: '9:16', name: 'Tall, 9:16', ratio: 9 / 16 },
  { id: '4:3', name: 'Landscape, 4:3', ratio: 4 / 3 },
  { id: '3:2', name: 'Landscape, 3:2', ratio: 3 / 2 },
  { id: '16:9', name: 'Wide, 16:9', ratio: 16 / 9 },
]

export type Sizing = {
  /** A preset id, 'own' for an exact size typed by hand, or a shape id. */
  choice: string
  width: string
  height: string
  unit: Unit
  dpi: string
  /** With a shape only: the one side that was typed. The other follows. */
  side: 'width' | 'height' | null
}

export const START_SIZE: Sizing = { choice: 'free', width: '', height: '', unit: 'px', dpi: '300', side: null }

export const MOST_PIXELS = 16_000_000

export const isExact = (size: Sizing) => !SHAPES.some((s) => s.id === size.choice)

export const readNumber = (text: string) => Number(text.trim().replace(',', '.')) || 0

export function sizingFor(choice: string, now: Sizing): Sizing {
  const preset = PRESETS.find((p) => p.id === choice)
  if (preset) return { choice, width: String(preset.width), height: String(preset.height), unit: preset.unit, dpi: String(preset.dpi), side: null }
  if (choice === 'own') return { ...now, choice, side: null }
  return { ...now, choice, unit: 'px', side: null }
}

const dpiOf = (size: Sizing) => Math.min(1200, Math.max(30, readNumber(size.dpi) || 300))

/** The exact pixels asked for, or null while the fields are empty or make no sense. */
export function exactPixels(size: Sizing): { width: number; height: number } | null {
  const [w, h] = [readNumber(size.width), readNumber(size.height)]
  if (!isExact(size) || w <= 0 || h <= 0) return null
  const width = toPixels(w, size.unit, dpiOf(size))
  const height = toPixels(h, size.unit, dpiOf(size))
  return width * height <= MOST_PIXELS ? { width, height } : null
}

/** The shape the crop box is held to. Null lets it take any shape. */
export function lockedRatio(size: Sizing): number | null {
  if (!isExact(size)) return SHAPES.find((s) => s.id === size.choice)!.ratio
  const pixels = exactPixels(size)
  return pixels && pixels.width / pixels.height
}

/** Pixels in the saved picture for this crop. Null when the typed size can't be made. */
export function resultPixels(size: Sizing, crop: { w: number; h: number }): { width: number; height: number } | null {
  if (isExact(size)) return exactPixels(size)
  const ratio = lockedRatio(size) ?? crop.w / crop.h
  const typed = size.side ? readNumber(size[size.side]) : 0
  let width = crop.w
  let height = crop.w / ratio
  if (size.side === 'width') [width, height] = [typed, typed / ratio]
  if (size.side === 'height') [width, height] = [typed * ratio, typed]
  if (size.side && typed < 1) return null
  const out = { width: Math.max(1, Math.round(width)), height: Math.max(1, Math.round(height)) }
  return out.width * out.height <= MOST_PIXELS ? out : null
}

export const printDpi = dpiOf
