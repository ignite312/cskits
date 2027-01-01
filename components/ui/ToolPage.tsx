'use client'

import { useRecentFiles } from '@/components/shell/Handoff'
import { useWords } from '@/components/shell/Language'
import type { Tool } from '@/lib/tools'
import { DropCircle } from './DropCircle'
import { Act, Round } from './Icon'

export function ToolHead({ tool, title, children }: { tool: Tool; title?: string; children?: React.ReactNode }) {
  const w = useWords()
  return (
    <div className="tool-head">
      <Round name={tool.icon} />
      <div>
        <h1>{title ?? w.tools[tool.id].name}</h1>
        {children && <p>{children}</p>}
      </div>
    </div>
  )
}

type StartProps = {
  drop: React.ComponentProps<typeof DropCircle>
  /** Which of the files opened earlier fit this tool. */
  fits: (file: File) => boolean
  points: string[][]
  problem?: React.ReactNode
}

/** What a tool shows before any file is chosen. */
export function Start({ drop, fits, points, problem }: StartProps) {
  const { ui } = useWords()
  const { recent } = useRecentFiles()
  const again = recent.filter(fits)
  return (
    <div className="start">
      <DropCircle {...drop} />
      <div className="stack">
        {problem}
        {again.length > 0 && !drop.busy && (
          <Act icon="undo" className="again" onClick={() => drop.onFiles(drop.multiple === false ? again.slice(0, 1) : again)}>
            {again.length === 1 || drop.multiple === false ? ui.useAgain(again[0].name) : ui.useSameAgain(again.length)}
          </Act>
        )}
        <ul>
          {points.map(([name, text]) => (
            <li key={name}>
              <strong>{name}</strong> {text}
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}
