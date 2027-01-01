'use client'

import { useOpenTool } from '@/components/shell/Handoff'
import { useWords } from '@/components/shell/Language'
import { downloadBlob } from '@/lib/download'
import { TOOLS, type ToolId } from '@/lib/tools'
import { tell, type Said } from '@/lib/words'
import { useFocusWhen } from './Feedback'
import { Act, Round } from './Icon'

export type Saved = { blob: Blob; name: string; note?: Said }

type Next = { tool: ToolId; label: string }

/** Shown after a save: what was made, and the useful next step with the file already loaded. */
export function Done({ saved, next, onBack, onRestart }: { saved: Saved; next: Next[]; onBack: () => void; onRestart: () => void }) {
  const w = useWords()
  const open = useOpenTool()
  const heading = useFocusWhen<HTMLHeadingElement>(saved)
  const file = () => new File([saved.blob], saved.name, { type: saved.blob.type })
  return (
    <section className="done">
      <div className="done-head">
        <Round name="check" />
        <div>
          <h2 ref={heading} tabIndex={-1}>
            {w.done.title}
          </h2>
          <p>
            <strong>{saved.name}</strong>
            {w.done.where(saved.blob.size)}
          </p>
          {saved.note && <p className="help">{tell(w, saved.note)}</p>}
        </div>
      </div>
      <div className="acts">
        <Act icon="edit" onClick={onBack}>
          {w.done.change}
        </Act>
        <Act icon="save" onClick={() => downloadBlob(saved.blob, saved.name)}>
          {w.done.again}
        </Act>
        <Act icon="add" onClick={onRestart}>
          {w.done.restart}
        </Act>
      </div>
      {next.length > 0 && (
        <>
          <h3>{w.done.more}</h3>
          <ul className="tool-list across">
            {next.map((step) => (
              <li key={step.tool}>
                <button type="button" className="tool-link" onClick={() => open(step.tool, [file()])}>
                  <Round name={TOOLS[step.tool].icon} />
                  <span>
                    <strong>{step.label}</strong>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  )
}
