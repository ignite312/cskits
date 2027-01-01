'use client'

import { useState } from 'react'
import { useWords } from '@/components/shell/Language'
import { Act, Icon } from '@/components/ui/Icon'
import { useDialog } from '@/hooks/useDialog'
import { CHOICES, sameExt } from '@/lib/notebook/highlight'
import type { Node } from '@/lib/notebook/model'

/** What is open in the editor: a node that exists, or a new one of this kind. */
export type Editing = Node | 'entry' | 'section'
export type Edited = { name: string; ext?: string; text?: string }

export function EntryEditor({ editing, onClose, onDone }: { editing: Editing; onClose: () => void; onDone: (edited: Edited) => void }) {
  const w = useWords()
  const t = w.notebook
  const dialog = useDialog()
  const fresh = typeof editing === 'string'
  const entry = fresh ? editing === 'entry' : editing.kind === 'entry'
  const was = { name: fresh ? '' : editing.name, ext: !fresh && editing.kind === 'entry' ? sameExt(editing.ext) : 'cpp', text: !fresh && editing.kind === 'entry' ? editing.text : '' }
  const [name, setName] = useState(was.name)
  const [ext, setExt] = useState(was.ext)
  const [text, setText] = useState(was.text)
  const title = entry ? (fresh ? t.newEntry : t.editEntry) : fresh ? t.newSection : t.editSection
  const ready = entry ? text.trim() !== '' : name.trim() !== ''

  const done = () => {
    if (!ready) return
    // Keep the file's own ending when its kind wasn't changed.
    onDone(entry ? { name: name.trim(), text, ...((fresh || ext !== was.ext) && { ext }) } : { name: name.trim() })
  }

  return (
    <dialog
      ref={dialog}
      className={entry ? 'viewer' : 'viewer ask-name'}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault()
        // Escape must not throw away something that was typed.
        if (name === was.name && ext === was.ext && text === was.text) onClose()
      }}
    >
      <form
        className="writer"
        onSubmit={(e) => {
          e.preventDefault()
          done()
        }}
      >
        <div className="viewer-row">
          <h2>{title}</h2>
          <Act icon="close" onClick={onClose}>
            {t.cancel}
          </Act>
        </div>
        <div className={entry ? 'writer-top' : undefined}>
          <label className="field">
            <span>{t.name}</span>
            <input className="input" value={name} autoComplete="off" autoFocus={!entry || fresh} onChange={(e) => setName(e.target.value)} />
          </label>
          {entry && (
            <label className="field">
              <span>{t.kind}</span>
              <select className="input" value={ext} onChange={(e) => setExt(e.target.value)}>
                {CHOICES.map((choice) => (
                  <option key={choice.ext} value={choice.ext}>
                    {t.kinds[choice.ext as keyof typeof t.kinds] ?? choice.label}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
        {entry && (
          <label className="field writer-text">
            <span>{t.source}</span>
            <textarea
              value={text}
              spellCheck={false}
              autoCapitalize="off"
              autoCorrect="off"
              wrap="off"
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                  e.preventDefault()
                  done()
                }
              }}
            />
          </label>
        )}
        <button type="submit" className="main-button" disabled={!ready}>
          <Icon name="check" />
          {fresh ? t.add : t.keep}
        </button>
      </form>
    </dialog>
  )
}
