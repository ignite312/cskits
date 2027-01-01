'use client'

import { useOpenTool } from '@/components/shell/Handoff'
import { downloadBlob } from '@/lib/download'
import { formatBytes } from '@/lib/files'
import type { ToolId } from '@/lib/tools'
import { useFocusWhen } from './Feedback'

export type Saved = { blob: Blob; name: string; note?: string }

type Next = { tool: ToolId; label: string }

/** Shown after a save: what was made, and the useful next step with the file already loaded. */
export function Done({ saved, next, onBack, onRestart }: { saved: Saved; next: Next[]; onBack: () => void; onRestart: () => void }) {
  const open = useOpenTool()
  const heading = useFocusWhen<HTMLHeadingElement>(saved)
  const file = () => new File([saved.blob], saved.name, { type: saved.blob.type })
  return (
    <section className="done stack">
      <h2 ref={heading} tabIndex={-1}>
        Your file is ready
      </h2>
      <p>
        <strong>{saved.name}</strong>, {formatBytes(saved.blob.size)}. It has been sent to your downloads.
      </p>
      {saved.note && <p className="help">{saved.note}</p>}
      <div className="links">
        {next.map((step) => (
          <button key={step.tool} type="button" className="link" onClick={() => open(step.tool, [file()])}>
            {step.label}
          </button>
        ))}
        <button type="button" className="link" onClick={() => downloadBlob(saved.blob, saved.name)}>
          Download again
        </button>
        <button type="button" className="link" onClick={onBack}>
          Go back and change something
        </button>
        <button type="button" className="link" onClick={onRestart}>
          Start with another file
        </button>
      </div>
    </section>
  )
}
