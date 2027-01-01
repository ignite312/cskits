'use client'

import { useState } from 'react'
import { useWords } from '@/components/shell/Language'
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
  const w = useWords()
  const [way, setWay] = useState<Way>(start)
  const exact = isExact(size)
  const preset = PRESETS.find((p) => p.id === size.choice)
  const dpi = printDpi(size)

  const type = (side: 'width' | 'height', text: string) => {
    if (exact) onChange({ ...size, choice: 'own', [side]: text })
    else onChange({ ...size, [side]: text, side })
  }
  const shown = (side: 'width' | 'height') => (exact || size.side === side ? size[side] : result ? w.digits(result[side]) : '')
  const changeUnit = (unit: Unit) => {
    const convert = (text: string) => (readNumber(text) ? w.digits(fromPixels(toPixels(readNumber(text), size.unit, dpi), unit, dpi)) : text)
    onChange({ ...size, choice: 'own', unit, width: convert(shown('width')), height: convert(shown('height')) })
  }
  const swap = () => {
    if (exact) return onChange({ ...size, choice: 'own', width: size.height, height: size.width })
    const flipped = SHAPES.find((s) => s.id === size.choice.split(':').reverse().join(':'))
    if (flipped) onChoose(flipped.id)
  }
  const canSwap = exact || SHAPES.some((s) => s.ratio !== 1 && s.ratio !== null && s.id === size.choice.split(':').reverse().join(':'))
  const soft = result && (result.width > crop.w * 1.15 || result.height > crop.h * 1.15)
  const scaleTo = (share: number) => onChange({ ...size, choice: exact ? 'free' : size.choice, unit: 'px', side: 'width', width: w.digits(Math.max(1, Math.round((crop.w * share) / 100))) })

  return (
    <div className="stack">
      <Tabs
        id="way"
        label={w.size.ways}
        plain
        value={way}
        onChange={setWay}
        tabs={[
          { value: 'resize', label: w.size.own },
          { value: 'ready', label: w.size.ready },
          { value: 'shape', label: w.size.shapes },
        ]}
      />
      <TabPanel id="way" value="resize" open={way === 'resize'}>
        <div className="chips" role="group" aria-label={w.size.quick}>
          {SHARES.map((share) => (
            <button
              key={share}
              type="button"
              className="chip"
              aria-pressed={!exact && result?.width === Math.max(1, Math.round((crop.w * share) / 100))}
              onClick={() => scaleTo(share)}
            >
              {w.digits(share)}%
            </button>
          ))}
        </div>
      </TabPanel>
      <TabPanel id="way" value="ready" open={way === 'ready'}>
        <Tiles legend={w.size.what} value={preset?.id ?? null} onChange={onChoose} tiles={PRESETS.map((p) => ({ value: p.id, label: w.presets[p.id].name, note: w.presets[p.id].note, shape: p.width / p.height }))} />
        {preset && <p className="help after">{w.size.check}</p>}
      </TabPanel>
      <TabPanel id="way" value="shape" open={way === 'shape'}>
        <Tiles legend={w.size.cropTo} many value={exact ? null : size.choice} onChange={onChoose} tiles={SHAPES.map((s) => ({ value: s.id, label: w.shapes[s.id], note: s.ratio ? w.digits(s.id) : undefined, shape: s.ratio }))} />
      </TabPanel>

      <div className="pair">
        <label className="field">
          <span>{w.size.width}</span>
          <input className="input" inputMode="decimal" value={shown('width')} aria-invalid={!result} onChange={(e) => type('width', e.target.value)} />
        </label>
        <label className="field">
          <span>{w.size.height}</span>
          <input className="input" inputMode="decimal" value={shown('height')} aria-invalid={!result} onChange={(e) => type('height', e.target.value)} />
        </label>
        <label className="field">
          <span>{w.ui.unit}</span>
          <select className="input" value={size.unit} onChange={(e) => changeUnit(e.target.value as Unit)}>
            <option value="px">{w.size.units.px}</option>
            <option value="mm">{w.size.units.mm}</option>
            <option value="cm">{w.size.units.cm}</option>
            <option value="in">{w.size.units.in}</option>
          </select>
        </label>
      </div>
      {exact && size.unit !== 'px' && (
        <label className="field">
          <span>{w.size.dpi}</span>
          <input className="input" inputMode="numeric" value={size.dpi} onChange={(e) => onChange({ ...size, choice: 'own', dpi: e.target.value })} />
        </label>
      )}
      <div className="acts">
        <Act
          icon={exact ? 'unlocked' : 'locked'}
          aria-pressed={!exact}
          onClick={() => (exact ? onChange({ ...size, choice: 'free', unit: 'px', side: null }) : onChoose('own'))}
        >
          {exact ? w.size.apart : w.size.together}
        </Act>
        {canSwap && (
          <Act icon="swap" onClick={swap}>
            {w.size.swap}
          </Act>
        )}
      </div>
      {!result && <Problem>{exact ? w.size.tooMany : w.size.cannotMake}</Problem>}
      {result && exact && (
        <p className="help">
          {size.unit !== 'px' ? `${w.size.thatIs(result.width, result.height)} ` : ''}
          {w.size.cropped}
        </p>
      )}
      {soft && (
        <p className="notice">
          {w.size.soft(Math.round(crop.w), Math.round(crop.h))}
        </p>
      )}
    </div>
  )
}
