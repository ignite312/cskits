'use client'

import { useEffect, useRef, useState } from 'react'
import { useRecentFiles, useSentFiles } from '@/components/shell/Handoff'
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
import { ACCEPT_PDF, baseName, isPdfFile, plural, safeName } from '@/lib/files'
import { friendly } from '@/lib/errors'
import { openPdf } from '@/lib/pdf/engine'
import { formatRanges, parseRanges } from '@/lib/pdf/ranges'
import type { PageFormat } from '@/lib/pdf/pictures'
import { forgetFiles } from '@/lib/thumbs'
import { TOOLS } from '@/lib/tools'
import { zipFiles } from '@/lib/zip'

type Mode = 'one' | 'each' | 'pictures'
type Book = { file: File; count: number }

/** Picks pages from one PDF. The "PDF to pictures" door is the same screen, set to save pictures. */
export function ExtractTool({ door = 'extract' }: { door?: 'extract' | 'pictures' }) {
  const tool = TOOLS[door]
  const [book, setBook] = useState<Book | null>(null)
  const [picked, setPicked] = useState<Set<number>>(new Set())
  const [text, setText] = useState('')
  const [textProblem, setTextProblem] = useState<string | null>(null)
  const [mode, setMode] = useState<Mode>(door === 'pictures' ? 'pictures' : 'one')
  const [format, setFormat] = useState<PageFormat>('jpg')
  const [dpi, setDpi] = useState(150)
  const [name, setName] = useState('')
  const [viewing, setViewing] = useState<number | null>(null)
  const [opening, setOpening] = useState(false)
  const [progress, setProgress] = useState<number | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [saved, setSaved] = useState<Saved | null>(null)
  const { remember } = useRecentFiles()
  const last = useRef(1)
  const current = useRef<File | null>(null)

  const open = async (files: File[]) => {
    const file = files.find(isPdfFile)
    if (!file) return setProblem('That is not a PDF. Photos have their own tools, under Photo.')
    setProblem(files.length > 1 ? 'This works on one PDF at a time, so only the first one was opened. Merge & arrange takes many.' : null)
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
    setText(formatRanges(next))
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
        result = files.length === 1 ? files[0] : { blob: await zipFiles(files), name: `${stem}.zip`, note: `The zip holds ${files.length} ${mode === 'each' ? 'PDFs' : 'pictures'}, one for each page.` }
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
      <PageDrop onFiles={open}>Drop to open</PageDrop>
      <ToolHead tool={tool}>{book ? `${book.file.name}, ${plural(book.count, 'page')}` : `${tool.line}.`}</ToolHead>

      {!book && (
        <Start
          drop={{ title: 'Choose a PDF', hint: 'Or drop it here', accept: ACCEPT_PDF, multiple: false, busy: opening, onFiles: open }}
          fits={isPdfFile}
          problem={<Problem>{problem}</Problem>}
          points={
            door === 'pictures'
              ? [
                  ['Every page or a few', 'picked by pressing them or typing, like 1-3, 5.'],
                  ['JPG or PNG', 'sharp enough for a screen or for print.'],
                  ['One page', 'saves as one picture. Several come together in a zip.'],
                ]
              : [
                  ['Press the pages', 'you want, or type them, like 1-3, 5.'],
                  ['Save one PDF', 'with just those pages, or a separate PDF for each.'],
                  ['Text and pictures', 'are copied as they are, with no quality lost.'],
                ]
          }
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
                    { tool: 'photo', label: 'Resize or crop it' },
                    { tool: 'shrink', label: 'Make it smaller' },
                  ]
                : [
                    { tool: 'compress', label: 'Make it smaller' },
                    { tool: 'merge', label: 'Add more pages or photos' },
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
              <span>Pages</span>
              <input
                className="input"
                value={text}
                placeholder="1-3, 5"
                autoComplete="off"
                aria-invalid={Boolean(textProblem)}
                aria-describedby="pages-help"
                onChange={(e) => type(e.target.value)}
                onBlur={() => !textProblem && setText(formatRanges(picked))}
              />
            </label>
            <div className="acts packed">
              <Act icon="all" onClick={() => only(() => true)}>
                All
              </Act>
              <Act icon="extract" onClick={() => only((n) => n % 2 === 1)}>
                Odd
              </Act>
              <Act icon="extract" onClick={() => only((n) => n % 2 === 0)}>
                Even
              </Act>
              <Act icon="swap" disabled={!picked.size} onClick={() => only((n) => !picked.has(n))}>
                The others
              </Act>
              <Act icon="none" disabled={!picked.size} onClick={() => choose(new Set())}>
                Clear
              </Act>
              <FileAct icon="file" accept={ACCEPT_PDF} multiple={false} onFiles={open}>
                Open another
              </FileAct>
            </div>
          </div>
          <p id="pages-help" className={textProblem ? 'problem' : 'help'} role={textProblem ? 'alert' : undefined}>
            {textProblem ?? (
              <>
                Press a page to pick it. <span className="mouse-only">Hold Shift to pick all the pages in between.</span>
              </>
            )}
          </p>
          <Problem>{problem}</Problem>

          <ol className="pages" style={{ marginTop: 28 }}>
            {all.map((n) => (
              <li key={n} className="page">
                <button
                  type="button"
                  className="page-face"
                  aria-pressed={picked.has(n)}
                  aria-label={`Page ${n}`}
                  onClick={(e) => toggle(n, e.shiftKey)}
                >
                  <Thumb file={book.file} page={n} />
                  <span className="page-dot">{n}</span>
                </button>
                <div className="page-foot">
                  <button type="button" className="act" onClick={() => setViewing(n)} aria-label={`Look at page ${n}`}>
                    <Icon name="eye" size={22} />
                    <span>Look</span>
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
                    legend="Save as"
                    inline
                    value={mode}
                    onChange={setMode}
                    options={[
                      { value: 'one', label: 'One PDF' },
                      { value: 'each', label: 'One PDF per page' },
                      { value: 'pictures', label: 'Pictures' },
                    ]}
                  />
                  {mode === 'pictures' ? (
                    <div className="pair two-up">
                      <label className="field">
                        <span>Kind of picture</span>
                        <select className="input" value={format} onChange={(e) => setFormat(e.target.value as PageFormat)}>
                          <option value="jpg">JPG</option>
                          <option value="png">PNG</option>
                        </select>
                      </label>
                      <label className="field">
                        <span>Sharp enough for</span>
                        <select className="input" value={dpi} onChange={(e) => setDpi(Number(e.target.value))}>
                          <option value={150}>A screen</option>
                          <option value={300}>Print</option>
                        </select>
                      </label>
                    </div>
                  ) : (
                    <label className="field">
                      <span>File name</span>
                      <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
                    </label>
                  )}
                </>
              )
            }
          >
            {progress !== null ? (
              <Progress label="Making your file" value={progress} />
            ) : (
              <button type="button" className="main-button" disabled={!picked.size} onClick={save}>
                {picked.size > 0 && <Icon name="save" />}
                {picked.size ? `Save ${plural(picked.size, mode === 'pictures' ? 'picture' : 'page')}` : 'Pick some pages'}
              </button>
            )}
          </SaveBar>

          {viewing !== null && (
            <PageViewer
              file={book.file}
              page={viewing}
              title={`Page ${viewing} of ${book.count}`}
              onClose={() => setViewing(null)}
              onStep={(by) => setViewing((n) => Math.min(book.count, Math.max(1, (n ?? 1) + by)))}
            >
              <label className="choice">
                <input type="checkbox" checked={picked.has(viewing)} onChange={() => toggle(viewing)} />
                <span className="dot" />
                <span className="choice-text">
                  <strong>Include this page</strong>
                </span>
              </label>
            </PageViewer>
          )}
        </>
      )}
    </div>
  )
}
