'use client'

import { useOpenTool } from '@/components/shell/Handoff'
import { downloadBlob } from '@/lib/download'
import { formatBytes } from '@/lib/files'
import { TOOLS, type ToolId } from '@/lib/tools'
import { useFocusWhen } from './Feedback'
import { Act, Round } from './Icon'

export type Saved = { blob: Blob; name: string; note?: string }

type Next = { tool: ToolId; label: string }

/** Shown after a save: what was made, and the useful next step with the file already loaded. */
export function Done({ saved, next, onBack, onRestart }: { saved: Saved; next: Next[]; onBack: () => void; onRestart: () => void }) {
  const open = useOpenTool()
  const heading = useFocusWhen<HTMLHeadingElement>(saved)
  const file = () => new File([saved.blob], saved.name, { type: saved.blob.type })
  return (
    <section className="done">
      <div className="done-head">
        <Round name="check" />
        <div>
          <h2 ref={heading} tabIndex={-1}>
            Your file is ready
          </h2>
          <p>
            <strong>{saved.name}</strong>, {formatBytes(saved.blob.size)}. It is in your downloads.
          </p>
          {saved.note && <p className="help">{saved.note}</p>}
        </div>
      </div>
      <div className="acts">
        <Act icon="edit" onClick={onBack}>
          Change something
        </Act>
        <Act icon="save" onClick={() => downloadBlob(saved.blob, saved.name)}>
          Download again
        </Act>
        <Act icon="add" onClick={onRestart}>
          Start with another file
        </Act>
      </div>
      {next.length > 0 && (
        <>
          <h3>Do more with it</h3>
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
