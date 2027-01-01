'use client'

/** Round colour buttons, with one at the end for any other colour. */
export function Swatches({ label, other, colours, value, onChange }: { label: string; other: string; colours: [string, string][]; value: string; onChange: (colour: string) => void }) {
  return (
    <div className="swatches" role="group" aria-label={label}>
      {colours.map(([colour, name]) => (
        <button key={colour} type="button" className="swatch" title={name} aria-label={name} aria-pressed={value === colour} style={{ background: colour }} onClick={() => onChange(colour)} />
      ))}
      <span className="swatch any" title={other}>
        <input type="color" aria-label={other} value={value} onChange={(e) => onChange(e.target.value)} />
      </span>
    </div>
  )
}
