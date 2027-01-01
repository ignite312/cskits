'use client'

import { useRef } from 'react'
import { Icon, type IconName } from './Icon'

type Tab<T extends string> = { value: T; label: string; icon?: IconName }

const STEP: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1 }

/** Tabs that follow the usual keys: arrows move between them. The panel is `${id}-panel-${value}`. */
export function Tabs<T extends string>({ id, label, tabs, value, onChange, plain }: { id: string; label: string; tabs: Tab<T>[]; value: T; onChange: (value: T) => void; plain?: boolean }) {
  const row = useRef<HTMLDivElement>(null)
  const go = (e: React.KeyboardEvent) => {
    const step = STEP[e.key]
    if (!step) return
    e.preventDefault()
    const at = (tabs.findIndex((t) => t.value === value) + step + tabs.length) % tabs.length
    onChange(tabs[at].value)
    row.current?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[at].focus()
  }
  return (
    <div ref={row} className={plain ? 'tabs plain' : 'tabs'} role="tablist" aria-label={label} onKeyDown={go}>
      {tabs.map((tab) => (
        <button
          key={tab.value}
          type="button"
          role="tab"
          id={`${id}-tab-${tab.value}`}
          aria-selected={tab.value === value}
          aria-controls={`${id}-panel-${tab.value}`}
          tabIndex={tab.value === value ? 0 : -1}
          onClick={() => onChange(tab.value)}
        >
          {tab.icon && <Icon name={tab.icon} size={22} />}
          {tab.label}
        </button>
      ))}
    </div>
  )
}

export function TabPanel({ id, value, open, children }: { id: string; value: string; open: boolean; children: React.ReactNode }) {
  return (
    <div role="tabpanel" id={`${id}-panel-${value}`} aria-labelledby={`${id}-tab-${value}`} hidden={!open}>
      {children}
    </div>
  )
}
