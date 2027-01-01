'use client'

import { useState } from 'react'
import { Problem } from '@/components/ui/Feedback'
import { Act } from '@/components/ui/Icon'
import { Tabs, TabPanel } from '@/components/ui/Tabs'
import { Tiles } from '@/components/ui/Tiles'
import { fromPixels, PRESETS, toPixels, type Unit } from '@/lib/image/presets'
import { isExact, printDpi, readNumber, SHAPES, type Sizing } from '@/lib/image/sizing'

export type Way = 'resize' | 'ready' | 'shape'

type Props = {
  size: Sizing
  result: { width: number; height: number } | null
  /** How many real pixels are inside the crop box. */
  crop: { w: number; h: number }
  start: Way
  onChoose: (choice: string) => void
  onChange: (size: Sizing) => void
}

const SHARES = [100, 75, 50, 25]

export function SizePanel({ size, result, crop, start, onChoose, onChange }: Props) {
  const [way, setWay] = useState<Way>(start)
  const exact = isExact(size)
  const preset = PRESETS.find((p) => p.id === size.choice)
  const dpi = printDpi(size)

  const type = (side: 'width' | 'height', text: string) => {
    if (exact) onChange({ ...size, choice: 'own', [side]: text })
    else onChange({ ...size, [side]: text, side })
  }
  const shown = (side: 'width' | 'height') => (exact || size.side === side ? size[side] : result ? String(result[side]) : '')
  const changeUnit = (unit: Unit) => {
    const convert = (text: string) => (readNumber(text) ? String(fromPixels(toPixels(readNumber(text), size.unit, dpi), unit, dpi)) : text)
    onChange({ ...size, choice: 'own', unit, width: convert(shown('width')), height: convert(shown('height')) })
  }
  const swap = () => {
    if (exact) return onChange({ ...size, choice: 'own', width: size.height, height: size.width })
    const flipped = SHAPES.find((s) => s.id === size.choice.split(':').reverse().join(':'))
    if (flipped) onChoose(flipped.id)
  }
  const canSwap = exact || SHAPES.some((s) => s.ratio !== 1 && s.ratio !== null && s.id === size.choice.split(':').reverse().join(':'))
  const soft = result && (result.width > crop.w * 1.15 || result.height > crop.h * 1.15)
  const scaleTo = (share: number) => onChange({ ...size, choice: exact ? 'free' : size.choice, unit: 'px', side: 'width', width: String(Math.max(1, Math.round((crop.w * share) / 100))) })

  return (
    <div className="stack">
      <Tabs
        id="way"
        label="Ways to set the size"
        plain
        value={way}
        onChange={setWay}
        tabs={[
          { value: 'resize', label: 'My own size' },
          { value: 'ready', label: 'Ready sizes' },
          { value: 'shape', label: 'Shapes' },
        ]}
      />
      <TabPanel id="way" value="resize" open={way === 'resize'}>
        <div className="chips" role="group" aria-label="Quick resize">
          {SHARES.map((share) => (
            <button
              key={share}
              type="button"
              className="chip"
              aria-pressed={!exact && result?.width === Math.max(1, Math.round((crop.w * share) / 100))}
              onClick={() => scaleTo(share)}
            >
              {share}%
            </button>
          ))}
        </div>
      </TabPanel>
      <TabPanel id="way" value="ready" open={way === 'ready'}>
        <Tiles legend="What is it for?" value={preset?.id ?? null} onChange={onChoose} tiles={PRESETS.map((p) => ({ value: p.id, label: p.name, note: p.note, shape: p.width / p.height }))} />
        {preset && <p className="help after">Offices change their rules, so check your own form too.</p>}
      </TabPanel>
      <TabPanel id="way" value="shape" open={way === 'shape'}>
        <Tiles legend="Crop to a shape" many value={exact ? null : size.choice} onChange={onChoose} tiles={SHAPES.map((s) => ({ value: s.id, label: s.name, note: s.ratio ? s.id : undefined, shape: s.ratio }))} />
      </TabPanel>

      <div className="pair">
        <label className="field">
          <span>Width</span>
          <input className="input" inputMode="decimal" value={shown('width')} aria-invalid={!result} onChange={(e) => type('width', e.target.value)} />
        </label>
        <label className="field">
          <span>Height</span>
          <input className="input" inputMode="decimal" value={shown('height')} aria-invalid={!result} onChange={(e) => type('height', e.target.value)} />
        </label>
        <label className="field">
          <span>Unit</span>
          <select className="input" value={size.unit} onChange={(e) => changeUnit(e.target.value as Unit)}>
            <option value="px">px</option>
            <option value="mm">mm</option>
            <option value="cm">cm</option>
            <option value="in">inch</option>
          </select>
        </label>
      </div>
      {exact && size.unit !== 'px' && (
        <label className="field">
          <span>Dots per inch</span>
          <input className="input" inputMode="numeric" value={size.dpi} onChange={(e) => onChange({ ...size, choice: 'own', dpi: e.target.value })} />
        </label>
      )}
      <div className="acts">
        <Act
          icon={exact ? 'unlocked' : 'locked'}
          aria-pressed={!exact}
          onClick={() => (exact ? onChange({ ...size, choice: 'free', unit: 'px', side: null }) : onChoose('own'))}
        >
          {exact ? 'Sides set one by one' : 'Sides move together'}
        </Act>
        {canSwap && (
          <Act icon="swap" onClick={swap}>
            Swap sides
          </Act>
        )}
      </div>
      {!result && <Problem>{exact ? 'Type a width and a height that make at most 16 million pixels.' : 'That size is too small or too big to make.'}</Problem>}
      {result && exact && (
        <p className="help">
          {size.unit !== 'px' ? `That is ${result.width} × ${result.height} pixels. ` : ''}
          The photo is cropped to this shape, never stretched.
        </p>
      )}
      {soft && (
        <p className="notice">
          The crop holds only {Math.round(crop.w)} × {Math.round(crop.h)} pixels, so the result will look soft. A wider crop or a bigger photo helps.
        </p>
      )}
    </div>
  )
}
