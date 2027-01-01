'use client'

import { useState } from 'react'
import { useWords } from '@/components/shell/Language'
import { Act } from './Icon'

/** Stays at the bottom of the screen. On a phone the choices fold away behind a button, so the pages keep the screen. */
export function SaveBar({ options, children }: { options?: React.ReactNode; children: React.ReactNode }) {
  const { ui } = useWords()
  const [open, setOpen] = useState(false)
  return (
    <div className="bar">
      {options && (
        <div id="save-options" className={open ? 'bar-options open' : 'bar-options'}>
          {options}
        </div>
      )}
      <div className="bar-row">
        {options && (
          <Act icon={open ? 'close' : 'options'} className="phone-only" aria-expanded={open} aria-controls="save-options" onClick={() => setOpen(!open)}>
            {open ? ui.close : ui.options}
          </Act>
        )}
        {children}
      </div>
    </div>
  )
}
