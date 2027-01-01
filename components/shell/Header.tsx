'use client'

import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { Icon, Round } from '@/components/ui/Icon'
import { SECTIONS } from '@/lib/tools'
import { LangSwitch } from './LangSwitch'
import { usePath, useWords } from './Language'

/** A sheet of paper inside the circle, one corner turned down. */
function Mark() {
  return (
    <svg width="40" height="40" viewBox="0 0 38 38" aria-hidden="true">
      <circle cx="19" cy="19" r="19" fill="var(--green)" />
      <path d="M12 9h9l6 6v14H12z" fill="#fff" />
      <path d="M21 9l6 6h-6z" fill="var(--gold)" />
    </svg>
  )
}

type Open = (typeof SECTIONS)[number]['id'] | 'all' | null

/** The lists of tools. On a computer each has its own button, on a phone one button opens both. */
export function Header() {
  const w = useWords()
  const path = usePath()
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
        {w.site.skip}
      </a>
      <div className="wrap header-row">
        <Link className="brand" href="/" aria-label={w.site.home}>
          <Mark />
          <span>CSKits</span>
        </Link>
        <button type="button" className="menu-button" aria-expanded={open === 'all'} aria-controls="nav" onClick={() => setOpen(open === 'all' ? null : 'all')}>
          <Icon name={open === 'all' ? 'close' : 'menu'} />
          {open === 'all' ? w.ui.close : w.site.menu}
        </button>
        <nav id="nav" className={open === 'all' ? 'nav open' : 'nav'} aria-label={w.site.menu}>
          {SECTIONS.map((section) => (
            <div key={section.id} className="nav-group">
              <button
                type="button"
                className={section.tools.some((t) => t.href === path) ? 'nav-tab here' : 'nav-tab'}
                aria-expanded={open === section.id}
                aria-controls={`nav-${section.id}`}
                onClick={() => setOpen(open === section.id ? null : section.id)}
              >
                {w.sections[section.id].tools}
                <Icon name="down" size={18} />
              </button>
              <p className="nav-title">{w.sections[section.id].name}</p>
              <ul id={`nav-${section.id}`} className={`nav-list${section.tools.length > 5 ? ' long' : ''}${open === section.id ? ' open' : ''}`}>
                {section.tools.map((tool) => (
                  <li key={tool.id}>
                    <Link href={tool.href} aria-current={path === tool.href ? 'page' : undefined} onClick={() => setOpen(null)}>
                      <Round name={tool.icon} small />
                      <span>
                        <strong>{w.tools[tool.id].name}</strong>
                        <small>{w.tools[tool.id].line}</small>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
        <LangSwitch />
      </div>
    </header>
  )
}
