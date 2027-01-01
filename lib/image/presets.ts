import type { Words } from '@/lib/words'

export type Unit = 'px' | 'mm' | 'cm' | 'in'

export type Preset = {
  /** Its name and note are in lib/words, under this id. */
  id: keyof Words['presets']
  width: number
  height: number
  unit: Unit
  dpi: number
  maxKB?: number
  format?: 'jpg' | 'png'
  background?: string
}

/** Sizes people are asked for most. Forms change, so the screen always says to check the form itself. */
export const PRESETS: Preset[] = [
  { id: 'bd-photo', width: 300, height: 300, unit: 'px', dpi: 300, maxKB: 100, format: 'jpg' },
  { id: 'bd-sign', width: 300, height: 80, unit: 'px', dpi: 300, maxKB: 60, format: 'jpg' },
  { id: 'passport', width: 35, height: 45, unit: 'mm', dpi: 300, format: 'jpg' },
  { id: 'us-visa', width: 600, height: 600, unit: 'px', dpi: 300, maxKB: 240, format: 'jpg' },
  { id: 'two-inch', width: 2, height: 2, unit: 'in', dpi: 300, format: 'jpg' },
  { id: 'profile', width: 800, height: 800, unit: 'px', dpi: 72, format: 'jpg' },
  { id: 'wide', width: 1920, height: 1080, unit: 'px', dpi: 72, format: 'jpg' },
]

const PER_INCH: Record<Exclude<Unit, 'px'>, number> = { mm: 25.4, cm: 2.54, in: 1 }

export function toPixels(value: number, unit: Unit, dpi: number): number {
  return Math.max(1, Math.round(unit === 'px' ? value : (value / PER_INCH[unit]) * dpi))
}

export function fromPixels(pixels: number, unit: Unit, dpi: number): number {
  if (unit === 'px') return Math.round(pixels)
  return Number(((pixels / dpi) * PER_INCH[unit]).toFixed(unit === 'mm' ? 1 : 2))
}
