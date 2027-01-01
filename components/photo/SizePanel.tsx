import { Problem } from '@/components/ui/Feedback'
import { fromPixels, PRESETS, toPixels, type Unit } from '@/lib/image/presets'
import { isExact, printDpi, readNumber, SHAPES, type Sizing } from '@/lib/image/sizing'

type Props = {
  size: Sizing
  result: { width: number; height: number } | null
  /** How many real pixels are inside the crop box. */
  crop: { w: number; h: number }
  onChoose: (choice: string) => void
  onChange: (size: Sizing) => void
}

export function SizePanel({ size, result, crop, onChoose, onChange }: Props) {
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
    onChange({ ...size, choice: 'own', unit, width: convert(size.width), height: convert(size.height) })
  }
  const swap = () => {
    if (exact) return onChange({ ...size, choice: 'own', width: size.height, height: size.width })
    const flipped = SHAPES.find((s) => s.id === size.choice.split(':').reverse().join(':'))
    if (flipped) onChoose(flipped.id)
  }
  const canSwap = exact || SHAPES.some((s) => s.ratio !== 1 && s.ratio !== null && s.id === size.choice.split(':').reverse().join(':'))
  const soft = result && (result.width > crop.w * 1.15 || result.height > crop.h * 1.15)

  return (
    <section className="stack">
      <h2>Size</h2>
      <label className="field">
        <span>What is it for?</span>
        <select className="input" value={size.choice} onChange={(e) => onChoose(e.target.value)}>
          <optgroup label="Exact size">
            <option value="own">A size I type</option>
            {PRESETS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </optgroup>
          <optgroup label="Crop to a shape">
            {SHAPES.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </optgroup>
        </select>
      </label>
      {preset && <p className="help">{preset.note}. Offices change their rules, so check your own form too.</p>}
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
          <select className="input" value={size.unit} disabled={!exact} onChange={(e) => changeUnit(e.target.value as Unit)}>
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
      {!result && <Problem>{exact ? 'Type a width and a height that make at most 16 million pixels.' : 'That size is too small or too big to make.'}</Problem>}
      {result && (
        <p className="help">
          {exact && size.unit !== 'px' ? `That is ${result.width} × ${result.height} pixels. ` : ''}
          {exact ? 'The crop box keeps this shape, so nothing is stretched.' : 'Type one side and the other follows.'}
        </p>
      )}
      {soft && (
        <p className="notice">
          The crop holds only {Math.round(crop.w)} × {Math.round(crop.h)} pixels, so the result will look soft. A wider crop or a bigger photo helps.
        </p>
      )}
      {canSwap && (
        <button type="button" className="link" onClick={swap}>
          Swap width and height
        </button>
      )}
    </section>
  )
}
