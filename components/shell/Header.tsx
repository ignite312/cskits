'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { Icon, Round } from '@/components/ui/Icon'
import { SECTIONS } from '@/lib/tools'

/** A leaf that is also a sheet of paper: one corner is turned down. */
function Mark() {
  return (
    <svg width="40" height="40" viewBox="0 0 38 38" aria-hidden="true">
      <circle cx="19" cy="19" r="19" fill="var(--green)" />
      <path d="M10 28V18a8 8 0 018-8h10v10a8 8 0 01-8 8z" fill="#fff" />
      <path d="M13.5 24.5l8-8" stroke="var(--green)" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M28 10v6.5L21.5 10z" fill="var(--gold)" />
    </svg>
  )
}

type Open = 'pdf' | 'photo' | 'all' | null

/** Two lists of tools. On a computer each has its own button, on a phone one button opens both. */
export function Header() {
  const path = usePathname()
  const [open, setOpen] = useState<Open>(null)
  const header = useRef<HTMLElement>(null)
  useEffect(() => setOpen(null), [path])
  useEffect(() => {
    if (!open) return
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      setOpen(null)
      header.current?.querySelector<HTMLButtonElement>('[aria-expanded="true"]')?.focus()
    }
    const press = (e: PointerEvent) => !header.current?.contains(e.target as Node) && setOpen(null)
    window.addEventListener('keydown', key)
    window.addEventListener('pointerdown', press)
    return () => {
      window.removeEventListener('keydown', key)
      window.removeEventListener('pointerdown', press)
    }
  }, [open])

  return (
    <header ref={header} className={path === '/' ? 'header on-mint' : 'header'}>
      <a className="skip" href="#main">
        Skip to the page
      </a>
      <div className="wrap header-row">
        <Link className="brand" href="/" aria-label="Snapleaf home">
          <Mark />
          <span>Snapleaf</span>
        </Link>
        <button type="button" className="menu-button" aria-expanded={open === 'all'} aria-controls="nav" onClick={() => setOpen(open === 'all' ? null : 'all')}>
          <Icon name={open === 'all' ? 'close' : 'menu'} />
          {open === 'all' ? 'Close' : 'Tools'}
        </button>
        <nav id="nav" className={open === 'all' ? 'nav open' : 'nav'} aria-label="Tools">
          {SECTIONS.map((section) => (
            <div key={section.id} className="nav-group">
              <button
                type="button"
                className={section.tools.some((t) => t.href === path) ? 'nav-tab here' : 'nav-tab'}
                aria-expanded={open === section.id}
                aria-controls={`nav-${section.id}`}
                onClick={() => setOpen(open === section.id ? null : section.id)}
              >
                {section.name} tools
                <Icon name="down" size={18} />
              </button>
              <p className="nav-title">{section.name}</p>
              <ul id={`nav-${section.id}`} className={open === section.id ? 'nav-list open' : 'nav-list'}>
                {section.tools.map((tool) => (
                  <li key={tool.id}>
                    <Link href={tool.href} aria-current={path === tool.href ? 'page' : undefined} onClick={() => setOpen(null)}>
                      <Round name={tool.icon} small />
                      <span>
                        <strong>{tool.name}</strong>
                        <small>{tool.line}</small>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
      </div>
    </header>
  )
}
