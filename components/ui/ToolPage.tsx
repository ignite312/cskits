'use client'

import { useRecentFiles } from '@/components/shell/Handoff'
import { plural } from '@/lib/files'
import type { Tool } from '@/lib/tools'
import { DropCircle } from './DropCircle'
import { Act, Round } from './Icon'

export function ToolHead({ tool, title = tool.name, children }: { tool: Tool; title?: string; children?: React.ReactNode }) {
  return (
    <div className="tool-head">
      <Round name={tool.icon} />
      <div>
        <h1>{title}</h1>
        {children && <p>{children}</p>}
      </div>
    </div>
  )
}

type StartProps = {
  drop: React.ComponentProps<typeof DropCircle>
  /** Which of the files opened earlier fit this tool. */
  fits: (file: File) => boolean
  points: [string, string][]
  problem?: React.ReactNode
}

/** What a tool shows before any file is chosen. */
export function Start({ drop, fits, points, problem }: StartProps) {
  const { recent } = useRecentFiles()
  const again = recent.filter(fits)
  return (
    <div className="start">
      <DropCircle {...drop} />
      <div className="stack">
        {problem}
        {again.length > 0 && !drop.busy && (
          <Act icon="undo" className="again" onClick={() => drop.onFiles(drop.multiple === false ? again.slice(0, 1) : again)}>
            {`Use ${again.length === 1 || drop.multiple === false ? again[0].name : `the same ${plural(again.length, 'file')}`} again`}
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
