'use client'

import { useId } from 'react'

export type Tile<T extends string> = { value: T; label: string; note?: string; /** Width divided by height, drawn as a small outline. */ shape?: number | null }

/** Choices laid out side by side, all in view, so nobody has to open a list to see what there is. */
export function Tiles<T extends string>({ legend, tiles, value, onChange, many }: { legend: string; tiles: Tile<T>[]; value: T | null; onChange: (value: T) => void; many?: boolean }) {
  const name = useId()
  return (
    <fieldset className={many ? 'tiles many' : 'tiles'}>
      <legend>{legend}</legend>
      <div>
        {tiles.map((tile) => (
          <label key={tile.value} className="tile">
            <input type="radio" name={name} value={tile.value} checked={tile.value === value} onChange={() => onChange(tile.value)} />
            {tile.shape !== undefined && <Outline shape={tile.shape} />}
            <span>
              <strong>{tile.label}</strong>
              {tile.note && <small>{tile.note}</small>}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}

function Outline({ shape }: { shape: number | null }) {
  const ratio = Math.min(3, Math.max(0.33, shape ?? 1.2))
  const w = ratio >= 1 ? 22 : 22 * ratio
  const h = ratio >= 1 ? 22 / ratio : 22
  return (
    <svg width="26" height="26" viewBox="0 0 26 26" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7" strokeDasharray={shape === null ? '3 3' : undefined}>
      <rect x={13 - w / 2} y={13 - h / 2} width={w} height={h} />
    </svg>
  )
}
