import { Choices } from '@/components/ui/Choices'
import { FileLink } from '@/components/ui/DropCircle'
import { Problem } from '@/components/ui/Feedback'
import { ACCEPT_IMAGE } from '@/lib/files'
import type { Method } from '@/lib/image/cutout'
import type { Background } from '@/lib/image/studio'

export type Kind = Background['kind']
export type Brush = { keep: boolean; size: number }

const COLOURS: [string, string][] = [
  ['#ffffff', 'White'],
  ['#f2f2f2', 'Light grey'],
  ['#cfe3f5', 'Light blue'],
  ['#3f7fc1', 'Blue'],
  ['#c8202f', 'Red'],
  ['#0f5a4e', 'Green'],
]

type Props = {
  kind: Kind
  colour: string
  hasPicture: boolean
  method: Method
  amount: number
  busy: boolean
  problem: string | null
  brush: Brush | null
  strokes: number
  onKind: (kind: Kind) => void
  onColour: (colour: string) => void
  onPicture: (file: File) => void
  onMethod: (method: Method) => void
  onAmount: (amount: number) => void
  onBrush: (brush: Brush | null) => void
  onUndo: () => void
}

export function BackgroundPanel(p: Props) {
  return (
    <section className="stack">
      <h2>Background</h2>
      <Choices
        legend="What should be behind?"
        inline
        value={p.kind}
        onChange={p.onKind}
        options={[
          { value: 'keep', label: 'Keep it' },
          { value: 'colour', label: 'One colour' },
          { value: 'clear', label: 'Nothing' },
          { value: 'blur', label: 'Blurred' },
          { value: 'picture', label: 'My picture' },
        ]}
      />
      {p.kind === 'colour' && (
        <div className="swatches" role="group" aria-label="Background colour">
          {COLOURS.map(([value, name]) => (
            <button key={value} type="button" className="swatch" title={name} aria-label={name} aria-pressed={p.colour === value} style={{ background: value }} onClick={() => p.onColour(value)} />
          ))}
          <span className="swatch any" title="Any colour">
            <input type="color" aria-label="Any colour" value={p.colour} onChange={(e) => p.onColour(e.target.value)} />
          </span>
        </div>
      )}
      {p.kind === 'picture' && (
        <FileLink accept={ACCEPT_IMAGE} multiple={false} onFiles={([file]) => p.onPicture(file)}>
          {p.hasPicture ? 'Choose another background picture' : 'Choose the background picture'}
        </FileLink>
      )}
      {p.kind !== 'keep' && (
        <>
          <Choices
            legend="What is in the photo?"
            value={p.method}
            onChange={p.onMethod}
            options={[
              { value: 'person', label: 'A person', note: 'Finds people. Loose hair is the hard part.' },
              { value: 'plain', label: 'Something on a plain background', note: 'Products, or a person by an even wall.' },
              { value: 'ink', label: 'A signature or writing', note: 'Lifts the ink off the paper.' },
            ]}
          />
          <label className="field">
            <span>{p.method === 'person' ? 'Outline, tighter to looser' : p.method === 'plain' ? 'How much to take away' : 'Ink, lighter to stronger'}</span>
            <input className="range" type="range" min={0} max={1} step={0.02} value={p.amount} onChange={(e) => p.onAmount(Number(e.target.value))} />
          </label>
          <p role="status" className="help">
            {p.busy ? 'Finding the outline' : ''}
          </p>
          <Problem>{p.problem}</Problem>
          {p.brush ? (
            <div className="stack">
              <Choices
                legend="Fix it by hand"
                inline
                value={p.brush.keep ? 'keep' : 'erase'}
                onChange={(v) => p.onBrush({ ...p.brush!, keep: v === 'keep' })}
                options={[
                  { value: 'keep', label: 'Bring back' },
                  { value: 'erase', label: 'Rub out' },
                ]}
              />
              <label className="field">
                <span>Brush size</span>
                <input className="range" type="range" min={0.008} max={0.16} step={0.002} value={p.brush.size} onChange={(e) => p.onBrush({ ...p.brush!, size: Number(e.target.value) })} />
              </label>
              <div className="links">
                <button type="button" className="link" disabled={!p.strokes} onClick={p.onUndo}>
                  Undo
                </button>
                <button type="button" className="link" onClick={() => p.onBrush(null)}>
                  Finish fixing
                </button>
              </div>
            </div>
          ) : (
            <button type="button" className="link" disabled={p.busy} onClick={() => p.onBrush({ keep: true, size: 0.05 })}>
              Fix the outline by hand
            </button>
          )}
        </>
      )}
    </section>
  )
}
