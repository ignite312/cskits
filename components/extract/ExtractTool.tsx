'use client'

import { useEffect, useRef, useState } from 'react'
import { useRecentFiles, useSentFiles } from '@/components/shell/Handoff'
import { useWords } from '@/components/shell/Language'
import { Choices } from '@/components/ui/Choices'
import { Done, type Saved } from '@/components/ui/Done'
import { FileAct } from '@/components/ui/DropCircle'
import { Problem, Progress } from '@/components/ui/Feedback'
import { Act, Icon } from '@/components/ui/Icon'
import { PageDrop } from '@/components/ui/PageDrop'
import { PageViewer } from '@/components/ui/PageViewer'
import { SaveBar } from '@/components/ui/SaveBar'
import { Start, ToolHead } from '@/components/ui/ToolPage'
import { Thumb } from '@/components/ui/Thumb'
import { downloadBlob } from '@/lib/download'
import { ACCEPT_PDF, baseName, isPdfFile, safeName } from '@/lib/files'
import { friendly } from '@/lib/errors'
import { openPdf } from '@/lib/pdf/engine'
import { formatRanges, parseRanges } from '@/lib/pdf/ranges'
import type { PageFormat } from '@/lib/pdf/pictures'
import { forgetFiles } from '@/lib/thumbs'
import { TOOLS } from '@/lib/tools'
import { tell, type Said } from '@/lib/words'
import { zipFiles } from '@/lib/zip'

type Mode = 'one' | 'each' | 'pictures'
type Book = { file: File; count: number }

/** Picks pages from one PDF. The "PDF to pictures" door is the same screen, set to save pictures. */
export function ExtractTool({ door = 'extract' }: { door?: 'extract' | 'pictures' }) {
  const w = useWords()
  const tool = TOOLS[door]
  const [book, setBook] = useState<Book | null>(null)
  const [picked, setPicked] = useState<Set<number>>(new Set())
  const [text, setText] = useState('')
  const [textProblem, setTextProblem] = useState<Said | null>(null)
  const [mode, setMode] = useState<Mode>(door === 'pictures' ? 'pictures' : 'one')
  const [format, setFormat] = useState<PageFormat>('jpg')
  const [dpi, setDpi] = useState(150)
  const [name, setName] = useState('')
  const [viewing, setViewing] = useState<number | null>(null)
  const [opening, setOpening] = useState(false)
  const [progress, setProgress] = useState<number | null>(null)
  const [problem, setProblem] = useState<Said | null>(null)
  const [saved, setSaved] = useState<Saved | null>(null)
  const { remember } = useRecentFiles()
  const last = useRef(1)
  const current = useRef<File | null>(null)

  const open = async (files: File[]) => {
    const file = files.find(isPdfFile)
    if (!file) return setProblem(['notPdf'])
    setProblem(files.length > 1 ? ['onePdfOnly'] : null)
    setOpening(true)
    try {
      const doc = await openPdf(file)
      if (current.current && current.current !== file) forgetFiles([current.current])
      current.current = file
      setBook({ file, count: doc.numPages })
      setSaved(null)
      setName(`${baseName(file.name)}-pages`)
      remember([file])
      // For pictures most people want the whole PDF, so start from that.
      choose(door === 'pictures' ? new Set(Array.from({ length: doc.numPages }, (_, i) => i + 1)) : new Set())
    } catch (error) {
      setProblem(friendly(error))
    } finally {
      setOpening(false)
    }
  }
  useSentFiles(door, open)
  useEffect(() => () => {
    if (current.current) forgetFiles([current.current])
  }, [])

  const choose = (next: Set<number>) => {
    setPicked(next)
    setText(w.digits(formatRanges(next)))
    setTextProblem(null)
  }

  const toggle = (page: number, toHere = false) => {
    const next = new Set(picked)
    const on = !picked.has(page)
    const [from, to] = toHere ? [Math.min(last.current, page), Math.max(last.current, page)] : [page, page]
    for (let n = from; n <= to; n++) {
      if (on) next.add(n)
      else next.delete(n)
    }
    last.current = page
    choose(next)
  }

  const type = (value: string) => {
    setText(value)
    const result = parseRanges(value, book!.count)
    setTextProblem(result.error)
    if (!result.error) setPicked(new Set(result.pages))
  }

  const save = async () => {
    if (!book || !picked.size) return
    const pages = [...picked].sort((a, b) => a - b)
    setProblem(null)
    setProgress(0)
    try {
      const stem = safeName(name || `${baseName(book.file.name)}-pages`)
      let result: Saved
      const step = (n: number, all: number) => setProgress(n / all)
      if (mode === 'one') {
        const { buildPdf } = await import('@/lib/pdf/build')
        const blob = await buildPdf(pages.map((page) => ({ kind: 'pdf', file: book.file, page })), 'a4-margin', step)
        result = { blob, name: `${stem}.pdf` }
      } else {
        const files =
          mode === 'each'
            ? await import('@/lib/pdf/build').then(({ splitPages }) => splitPages(book.file, pages, step))
            : await import('@/lib/pdf/pictures').then(({ pagesToPictures }) => pagesToPictures(book.file, pages, format, dpi, step))
        result = files.length === 1 ? files[0] : { blob: await zipFiles(files), name: `${stem}.zip`, note: [mode === 'each' ? 'zipOfPdfs' : 'zipOfPictures', files.length] }
      }
      downloadBlob(result.blob, result.name)
      setSaved(result)
    } catch (error) {
      setProblem(friendly(error))
    } finally {
      setProgress(null)
    }
  }

  const all = book ? Array.from({ length: book.count }, (_, i) => i + 1) : []
  const only = (test: (n: number) => boolean) => choose(new Set(all.filter(test)))

  return (
    <div className="wrap tool">
      <PageDrop onFiles={open}>{w.ui.dropToOpen}</PageDrop>
      <ToolHead tool={tool}>{book ? `${book.file.name}, ${w.ui.pages(book.count)}` : w.tools[door].line + w.stop}</ToolHead>

      {!book && (
        <Start
          drop={{ title: w.extract.choose, hint: w.extract.hint, accept: ACCEPT_PDF, multiple: false, busy: opening, onFiles: open }}
          fits={isPdfFile}
          problem={<Problem>{problem && tell(w, problem)}</Problem>}
          points={door === 'pictures' ? w.extract.picturePoints : w.extract.points}
        />
      )}

      {book && saved && (
        <Done
          saved={saved}
          next={
            saved.name.endsWith('.zip')
              ? []
              : !saved.name.endsWith('.pdf')
                ? [
                    { tool: 'photo', label: w.done.resize },
                    { tool: 'shrink', label: w.done.smaller },
                  ]
                : [
                    { tool: 'compress', label: w.done.smaller },
                    { tool: 'merge', label: w.done.addMore },
                  ]
          }
          onBack={() => setSaved(null)}
          onRestart={() => {
            forgetFiles([book.file])
            current.current = null
            setBook(null)
            setSaved(null)
          }}
        />
      )}

      {book && !saved && (
        <>
          <div className="pick-row">
            <label className="field">
              <span>{w.extract.pages}</span>
              <input
                className="input"
                value={text}
                placeholder={w.extract.example}
                autoComplete="off"
                aria-invalid={Boolean(textProblem)}
                aria-describedby="pages-help"
                onChange={(e) => type(e.target.value)}
                onBlur={() => !textProblem && setText(w.digits(formatRanges(picked)))}
              />
            </label>
            <div className="acts packed">
              <Act icon="all" onClick={() => only(() => true)}>
                {w.extract.all}
              </Act>
              <Act icon="extract" onClick={() => only((n) => n % 2 === 1)}>
                {w.extract.odd}
              </Act>
              <Act icon="extract" onClick={() => only((n) => n % 2 === 0)}>
                {w.extract.even}
              </Act>
              <Act icon="swap" disabled={!picked.size} onClick={() => only((n) => !picked.has(n))}>
                {w.extract.others}
              </Act>
              <Act icon="none" disabled={!picked.size} onClick={() => choose(new Set())}>
                {w.extract.clear}
              </Act>
              <FileAct icon="file" accept={ACCEPT_PDF} multiple={false} onFiles={open}>
                {w.extract.another}
              </FileAct>
            </div>
          </div>
          <p id="pages-help" className={textProblem ? 'problem' : 'help'} role={textProblem ? 'alert' : undefined}>
            {textProblem ? (
              tell(w, textProblem)
            ) : (
              <>
                {w.extract.help} <span className="mouse-only">{w.extract.helpMouse}</span>
              </>
            )}
          </p>
          <Problem>{problem && tell(w, problem)}</Problem>

          <ol className="pages" style={{ marginTop: 28 }}>
            {all.map((n) => (
              <li key={n} className="page">
                <button
                  type="button"
                  className="page-face"
                  aria-pressed={picked.has(n)}
                  aria-label={w.ui.page(n)}
                  onClick={(e) => toggle(n, e.shiftKey)}
                >
                  <Thumb file={book.file} page={n} />
                  <span className="page-dot">{w.digits(n)}</span>
                </button>
                <div className="page-foot">
                  <button type="button" className="act" onClick={() => setViewing(n)} aria-label={w.extract.lookAt(n)}>
                    <Icon name="eye" size={22} />
                    <span>{w.extract.look}</span>
                  </button>
                </div>
              </li>
            ))}
          </ol>

          <SaveBar
            options={
              progress === null && (
                <>
                  <Choices
                    legend={w.extract.saveAs}
                    inline
                    value={mode}
                    onChange={setMode}
                    options={[
                      { value: 'one', label: w.extract.one },
                      { value: 'each', label: w.extract.each },
                      { value: 'pictures', label: w.extract.pictures },
                    ]}
                  />
                  {mode === 'pictures' ? (
                    <div className="pair two-up">
                      <label className="field">
                        <span>{w.extract.kind}</span>
                        <select className="input" value={format} onChange={(e) => setFormat(e.target.value as PageFormat)}>
                          <option value="jpg">JPG</option>
                          <option value="png">PNG</option>
                        </select>
                      </label>
                      <label className="field">
                        <span>{w.extract.sharp}</span>
                        <select className="input" value={dpi} onChange={(e) => setDpi(Number(e.target.value))}>
                          <option value={150}>{w.extract.screen}</option>
                          <option value={300}>{w.extract.print}</option>
                        </select>
                      </label>
                    </div>
                  ) : (
                    <label className="field">
                      <span>{w.ui.fileName}</span>
                      <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
                    </label>
                  )}
                </>
              )
            }
          >
            {progress !== null ? (
              <Progress label={w.extract.making} value={progress} />
            ) : (
              <button type="button" className="main-button" disabled={!picked.size} onClick={save}>
                {picked.size > 0 && <Icon name="save" />}
                {!picked.size ? w.extract.pick : mode === 'pictures' ? w.extract.savePictures(picked.size) : w.ui.savePages(picked.size)}
              </button>
            )}
          </SaveBar>

          {viewing !== null && (
            <PageViewer
              file={book.file}
              page={viewing}
              title={w.ui.pageOf(viewing, book.count)}
              onClose={() => setViewing(null)}
              onStep={(by) => setViewing((n) => Math.min(book.count, Math.max(1, (n ?? 1) + by)))}
            >
              <label className="choice">
                <input type="checkbox" checked={picked.has(viewing)} onChange={() => toggle(viewing)} />
                <span className="dot" />
                <span className="choice-text">
                  <strong>{w.extract.include}</strong>
                </span>
              </label>
            </PageViewer>
          )}
        </>
      )}
    </div>
  )
}
