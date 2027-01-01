'use client'

import Link from 'next/link'
import { useWords } from '@/components/shell/Language'
import { Round } from '@/components/ui/Icon'
import { SECTIONS } from '@/lib/tools'

/** Every tool, PDF on one side and photo on the other. */
export function ToolLists() {
  const w = useWords()
  return (
    <div className="tool-sections">
      {SECTIONS.map((section) => (
        <section key={section.id} aria-labelledby={`tools-${section.id}`}>
          <h2 id={`tools-${section.id}`}>{w.sections[section.id].name}</h2>
          <ul className="tool-list">
            {section.tools.map((tool) => (
              <li key={tool.id}>
                <Link className="tool-link" href={tool.href}>
                  <Round name={tool.icon} />
                  <span>
                    <strong>{w.tools[tool.id].name}</strong>
                    <small>{w.tools[tool.id].line}</small>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}
