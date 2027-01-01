'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useState } from 'react'
import { TOOL_LIST } from '@/lib/tools'

/** A sheet of paper inside the circle, one corner turned down. */
function Mark() {
  return (
    <svg width="38" height="38" viewBox="0 0 38 38" aria-hidden="true">
      <circle cx="19" cy="19" r="19" fill="var(--green)" />
      <path d="M12 9h9l6 6v14H12z" fill="#fff" />
      <path d="M21 9l6 6h-6z" fill="var(--gold)" />
    </svg>
  )
}

export function Header() {
  const path = usePathname()
  const [open, setOpen] = useState(false)
  useEffect(() => setOpen(false), [path])
  useEffect(() => {
    if (!open) return
    const close = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    window.addEventListener('keydown', close)
    return () => window.removeEventListener('keydown', close)
  }, [open])

  return (
    <header className={path === '/' ? 'header on-mint' : 'header'}>
      <a className="skip" href="#main">
        Skip to the page
      </a>
      <div className="wrap header-row">
        <Link className="brand" href="/" aria-label="KagojKit home">
          <Mark />
          <span>KagojKit</span>
        </Link>
        <button type="button" className="menu-button" aria-expanded={open} aria-controls="nav" onClick={() => setOpen(!open)}>
          {open ? 'Close' : 'Menu'}
        </button>
        <nav id="nav" className={open ? 'nav open' : 'nav'} aria-label="Tools">
          {TOOL_LIST.map((tool) => (
            <Link key={tool.id} href={tool.href} aria-current={path === tool.href ? 'page' : undefined}>
              {tool.name}
            </Link>
          ))}
        </nav>
      </div>
    </header>
  )
}
