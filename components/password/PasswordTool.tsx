'use client'

import { useState } from 'react'
import { useWords } from '@/components/shell/Language'
import { Done, type Saved } from '@/components/ui/Done'
import { FileAct } from '@/components/ui/DropCircle'
import { Trouble } from '@/components/ui/Feedback'
import { Icon } from '@/components/ui/Icon'
import { PageDrop } from '@/components/ui/PageDrop'
import { SaveBar } from '@/components/ui/SaveBar'
import { Start, ToolHead } from '@/components/ui/ToolPage'
import { useOnePdf } from '@/hooks/useOnePdf'
import { downloadBlob } from '@/lib/download'
import { friendly } from '@/lib/errors'
import { ACCEPT_PDF, baseName, isPdfFile, safeName } from '@/lib/files'
import { TOOLS } from '@/lib/tools'

/** One screen for both jobs: a PDF that has a password can lose it, and one that has none can get one. */
export function PasswordTool() {
  const w = useWords()
  const words = w.password
  const [password, setPassword] = useState('')
  const [again, setAgain] = useState('')
  const [show, setShow] = useState(false)
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState<Saved | null>(null)
  const { book, opening, problem, setProblem, open, close } = useOnePdf(
    'password',
    ({ file, lock }) => {
      setPassword('')
      setAgain('')
      setSaved(null)
      setName(lock ? `${baseName(file.name).replace(/-locked$/, '')}-unlocked` : `${baseName(file.name)}-locked`)
    },
    true
  )
  const removing = Boolean(book?.lock)
  // Someone who can see what they typed need not type it twice.
  const same = show || password === again
  const ready = password !== '' && (removing || same) && !busy

  const save = async () => {
    if (!book || !ready) return
    setProblem(null)
    setBusy(true)
    try {
      const { addPassword, removePassword } = await import('@/lib/pdf/password')
      const blob = await (removing ? removePassword : addPassword)(book.file, password)
      const result: Saved = { blob, name: `${safeName(name || baseName(book.file.name))}.pdf`, note: [removing ? 'passwordGone' : 'passwordKept'] }
      downloadBlob(result.blob, result.name)
      setSaved(result)
    } catch (error) {
      setProblem(friendly(error))
    } finally {
      setBusy(false)
    }
  }

  const type = show ? 'text' : 'password'
  return (
    <div className="wrap tool">
      <PageDrop onFiles={open}>{w.ui.dropToOpen}</PageDrop>
      <ToolHead tool={TOOLS.password}>
        {book ? [book.file.name, !removing && w.ui.pages(book.count)].filter(Boolean).join(', ') : w.tools.password.line + w.stop}
      </ToolHead>

      {!book && (
        <Start
          drop={{ title: w.extract.choose, hint: w.extract.hint, accept: ACCEPT_PDF, multiple: false, busy: opening, onFiles: open }}
          fits={isPdfFile}
          problem={<Trouble said={problem} />}
          points={words.points}
        />
      )}

      {book && saved && (
        <Done
          saved={saved}
          next={
            removing
              ? [
                  { tool: 'extract', label: w.offers.extract },
                  { tool: 'compress', label: w.done.smaller },
                ]
              : []
          }
          onBack={() => setSaved(null)}
          onRestart={() => {
            setSaved(null)
            close()
          }}
        />
      )}

      {book && !saved && (
        // A form, so that Enter saves.
        <form
          onSubmit={(e) => {
            e.preventDefault()
            void save()
          }}
        >
          <div className="stack one">
            <p>{removing ? (book.lock === 'limits' ? words.hasLimits : words.hasOne) : words.addLead}</p>
            <Trouble said={problem} />
            <label className="field">
              <span>{words.password}</span>
              <input
                className="input"
                type={type}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value)
                  setProblem(null)
                }}
                autoComplete={removing ? 'off' : 'new-password'}
                autoCapitalize="none"
                spellCheck={false}
                aria-describedby="password-help"
              />
            </label>
            {!removing && !show && (
              <label className="field">
                <span>{words.repeat}</span>
                <input className="input" type="password" value={again} onChange={(e) => setAgain(e.target.value)} autoComplete="new-password" aria-describedby="password-help" />
              </label>
            )}
            <label className="choice">
              <input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} />
              <span className="dot" />
              <span className="choice-text">
                <strong>{words.show}</strong>
              </span>
            </label>
            {!removing && (
              <div id="password-help" className="stack tight">
                {password && !same && again && <p className="help">{words.differ}</p>}
                {password && [...password].length < 8 && <p className="help">{words.short}</p>}
                {/[^ -~]/.test(password) && <p className="help">{words.plainKeys}</p>}
                <p className="notice">{words.lost}</p>
              </div>
            )}
            <FileAct icon="file" accept={ACCEPT_PDF} multiple={false} onFiles={open}>
              {w.extract.another}
            </FileAct>
          </div>

          <SaveBar
            options={
              <label className="field">
                <span>{w.ui.fileName}</span>
                <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
              </label>
            }
          >
            <p className="grow" role="status">
              {busy && (removing ? words.unlocking : words.locking)}
            </p>
            <button type="submit" className="main-button" disabled={!ready}>
              <Icon name={removing ? 'unlocked' : 'locked'} />
              {removing ? words.unlock : words.lock}
            </button>
          </SaveBar>
        </form>
      )}
    </div>
  )
}
