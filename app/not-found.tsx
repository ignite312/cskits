import Link from 'next/link'
import { TOOL_LIST } from '@/lib/tools'

export default function NotFound() {
  return (
    <div className="wrap tool stack">
      <h1>There is no page here</h1>
      <p>The link may be old. These all work:</p>
      <div className="links">
        {TOOL_LIST.map((tool) => (
          <Link key={tool.id} className="link" href={tool.href}>
            {tool.name}
          </Link>
        ))}
      </div>
    </div>
  )
}
