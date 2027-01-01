import { useWords } from '@/components/shell/Language'
import { Choices } from '@/components/ui/Choices'
import { FileAct } from '@/components/ui/DropCircle'
import { Problem } from '@/components/ui/Feedback'
import { Act } from '@/components/ui/Icon'
import { Tiles } from '@/components/ui/Tiles'
import { ACCEPT_IMAGE } from '@/lib/files'
import type { Method } from '@/lib/image/cutout'
import type { Background } from '@/lib/image/studio'
import { tell, type Said, type Words } from '@/lib/words'

export type Kind = Background['kind']
export type Brush = { keep: boolean; size: number }

const COLOURS: [string, keyof Words['background']][] = [
  ['#ffffff', 'white'],
  ['#f2f2f2', 'lightGrey'],
  ['#cfe3f5', 'lightBlue'],
  ['#3f7fc1', 'blue'],
  ['#c8202f', 'red'],
  ['#0f5a4e', 'green'],
]

type Props = {
  kind: Kind
  colour: string
  hasPicture: boolean
  method: Method
  amount: number
  busy: boolean
  problem: Said | null
  note: string | null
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
  const w = useWords()
  const b = w.background
  return (
    <div className="stack">
      <Tiles
        legend={b.what}
        many
        value={p.kind}
        onChange={p.onKind}
        tiles={[
          { value: 'keep', label: b.keep },
          { value: 'colour', label: b.colour },
          { value: 'clear', label: b.clear },
          { value: 'blur', label: b.blur },
          { value: 'picture', label: b.picture },
        ]}
      />
      {p.kind === 'colour' && (
        <div className="swatches" role="group" aria-label={b.colours}>
          {COLOURS.map(([value, name]) => (
            <button key={value} type="button" className="swatch" title={b[name]} aria-label={b[name]} aria-pressed={p.colour === value} style={{ background: value }} onClick={() => p.onColour(value)} />
          ))}
          <span className="swatch any" title={b.anyColour}>
            <input type="color" aria-label={b.anyColour} value={p.colour} onChange={(e) => p.onColour(e.target.value)} />
          </span>
        </div>
      )}
      {p.kind === 'picture' && (
        <FileAct accept={ACCEPT_IMAGE} multiple={false} onFiles={([file]) => p.onPicture(file)}>
          {p.hasPicture ? b.chooseAnother : b.choosePhoto}
        </FileAct>
      )}
      {p.kind !== 'keep' && (
        <>
          <Choices
            legend={b.inPhoto}
            value={p.method}
            onChange={p.onMethod}
            options={[
              { value: 'person', label: b.person, note: b.personNote },
              { value: 'plain', label: b.plain, note: b.plainNote },
              { value: 'ink', label: b.ink, note: b.inkNote },
            ]}
          />
          <label className="field">
            <span>{p.method === 'person' ? b.personAmount : p.method === 'plain' ? b.plainAmount : b.inkAmount}</span>
            <input className="range" type="range" min={0} max={1} step={0.02} value={p.amount} onChange={(e) => p.onAmount(Number(e.target.value))} />
          </label>
          <p role="status" className="help">
            {p.busy ? b.finding : ''}
          </p>
          {p.note && <p className="notice">{p.note}</p>}
          <Problem>{p.problem && tell(w, p.problem)}</Problem>
          {p.brush ? (
            <div className="stack">
              <Choices
                legend={b.fix}
                inline
                value={p.brush.keep ? 'keep' : 'erase'}
                onChange={(v) => p.onBrush({ ...p.brush!, keep: v === 'keep' })}
                options={[
                  { value: 'keep', label: b.bringBack },
                  { value: 'erase', label: b.rubOut },
                ]}
              />
              <label className="field">
                <span>{b.brush}</span>
                <input className="range" type="range" min={0.008} max={0.16} step={0.002} value={p.brush.size} onChange={(e) => p.onBrush({ ...p.brush!, size: Number(e.target.value) })} />
              </label>
              <div className="acts">
                <Act icon="undo" disabled={!p.strokes} onClick={p.onUndo}>
                  {w.ui.undo}
                </Act>
                <Act icon="check" onClick={() => p.onBrush(null)}>
                  {b.finish}
                </Act>
              </div>
            </div>
          ) : (
            <Act icon="brush" disabled={p.busy} onClick={() => p.onBrush({ keep: true, size: 0.05 })}>
              {b.fixOutline}
            </Act>
          )}
        </>
      )}
    </div>
  )
}
