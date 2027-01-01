import { DropCircle } from './DropCircle'

export function ToolHead({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="tool-head">
      <h1>{title}</h1>
      {children && <p>{children}</p>}
    </div>
  )
}

/** What a tool shows before any file is chosen. */
export function Start({ drop, points, problem }: { drop: React.ComponentProps<typeof DropCircle>; points: [string, string][]; problem?: React.ReactNode }) {
  return (
    <div className="start">
      <DropCircle {...drop} />
      <div className="stack">
        {problem}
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
