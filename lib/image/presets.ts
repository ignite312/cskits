export type Unit = 'px' | 'mm' | 'cm' | 'in'

export type Preset = {
  id: string
  name: string
  note: string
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
  { id: 'bd-photo', name: 'BD job form photo', note: '300 × 300 px, up to 100 KB', width: 300, height: 300, unit: 'px', dpi: 300, maxKB: 100, format: 'jpg' },
  { id: 'bd-sign', name: 'BD job form signature', note: '300 × 80 px, up to 60 KB', width: 300, height: 80, unit: 'px', dpi: 300, maxKB: 60, format: 'jpg' },
  { id: 'passport', name: 'Passport photo', note: '35 × 45 mm, 300 dots per inch', width: 35, height: 45, unit: 'mm', dpi: 300, format: 'jpg' },
  { id: 'us-visa', name: 'US visa photo', note: '600 × 600 px, up to 240 KB', width: 600, height: 600, unit: 'px', dpi: 300, maxKB: 240, format: 'jpg' },
  { id: 'two-inch', name: '2 × 2 inch photo', note: '600 × 600 px at 300 dots per inch', width: 2, height: 2, unit: 'in', dpi: 300, format: 'jpg' },
  { id: 'profile', name: 'Profile picture', note: '800 × 800 px square', width: 800, height: 800, unit: 'px', dpi: 72, format: 'jpg' },
  { id: 'wide', name: 'Wide cover', note: '1920 × 1080 px', width: 1920, height: 1080, unit: 'px', dpi: 72, format: 'jpg' },
]

const PER_INCH: Record<Exclude<Unit, 'px'>, number> = { mm: 25.4, cm: 2.54, in: 1 }

export function toPixels(value: number, unit: Unit, dpi: number): number {
  return Math.max(1, Math.round(unit === 'px' ? value : (value / PER_INCH[unit]) * dpi))
}

export function fromPixels(pixels: number, unit: Unit, dpi: number): number {
  if (unit === 'px') return Math.round(pixels)
  return Number(((pixels / dpi) * PER_INCH[unit]).toFixed(unit === 'mm' ? 1 : 2))
}
