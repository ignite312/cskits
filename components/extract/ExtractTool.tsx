'use client'

import { useEffect, useRef, useState } from 'react'
import { useSentFiles } from '@/components/shell/Handoff'
import { Choices } from '@/components/ui/Choices'
import { Done, type Saved } from '@/components/ui/Done'
import { FileLink } from '@/components/ui/DropCircle'
import { Problem, Progress } from '@/components/ui/Feedback'
import { PageDrop } from '@/components/ui/PageDrop'
import { PageViewer } from '@/components/ui/PageViewer'
import { Start, ToolHead } from '@/components/ui/ToolPage'
import { Thumb } from '@/components/ui/Thumb'
import { downloadBlob } from '@/lib/download'
import { ACCEPT_PDF, baseName, isPdfFile, plural, safeName } from '@/lib/files'
import { openPdf } from '@/lib/pdf/engine'
import { formatRanges, parseRanges } from '@/lib/pdf/ranges'
import { forgetFiles } from '@/lib/thumbs'
import { zipFiles } from '@/lib/zip'

type Book = { file: File; count: number }

export function ExtractTool() {
  const [book, setBook] = useState<Book | null>(null)
  const [picked, setPicked] = useState<Set<number>>(new Set())
  const [text, setText] = useState('')
  const [textProblem, setTextProblem] = useState<string | null>(null)
  const [mode, setMode] = useState<'one' | 'each'>('one')
  const [name, setName] = useState('')
  const [viewing, setViewing] = useState<number | null>(null)
  const [opening, setOpening] = useState(false)
  const [progress, setProgress] = useState<number | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [saved, setSaved] = useState<Saved | null>(null)
  const last = useRef(1)
  const current = useRef<File | null>(null)

  const open = async (files: File[]) => {
    const file = files.find(isPdfFile)
    if (!file) return setProblem('That is not a PDF. Pictures can go in Merge & arrange or Photo studio.')
    setProblem(files.length > 1 ? 'Extract pages works on one PDF at a time, so only the first one was opened. Merge & arrange takes many.' : null)
    setOpening(true)
    try {
      const doc = await openPdf(file)
      if (current.current && current.current !== file) forgetFiles([current.current])
      current.current = file
      setBook({ file, count: doc.numPages })
      setSaved(null)
      setName(`${baseName(file.name)}-pages`)
      choose(new Set())
    } catch (error) {
      setProblem((error as Error).message)
    } finally {
      setOpening(false)
    }
  }
  useSentFiles('extract', open)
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
      const { buildPdf, splitPages } = await import('@/lib/pdf/build')
      const stem = safeName(name || `${baseName(book.file.name)}-pages`)
      let result: Saved
      if (mode === 'one') {
        const blob = await buildPdf(pages.map((page) => ({ kind: 'pdf', file: book.file, page })), 'a4-margin', (n, all) => setProgress(n / all))
        result = { blob, name: `${stem}.pdf` }
      } else {
        const files = await splitPages(book.file, pages, (n, all) => setProgress(n / all))
        result = files.length === 1 ? files[0] : { blob: await zipFiles(files), name: `${stem}.zip`, note: `The zip holds ${files.length} PDFs, one for each page.` }
      }
      downloadBlob(result.blob, result.name)
      setSaved(result)
    } catch (error) {
      setProblem((error as Error).message)
    } finally {
      setProgress(null)
    }
  }

  const all = book ? Array.from({ length: book.count }, (_, i) => i + 1) : []
  const only = (test: (n: number) => boolean) => choose(new Set(all.filter(test)))

  return (
    <div className="wrap tool">
      <PageDrop onFiles={open}>Drop to open</PageDrop>
      <ToolHead title="Extract pages">{book ? `${book.file.name}, ${plural(book.count, 'page')}` : 'Pick the pages you want from one PDF.'}</ToolHead>

      {!book && (
        <Start
          drop={{ title: opening ? 'Opening' : 'Choose a PDF', hint: 'Or drop it here', accept: ACCEPT_PDF, multiple: false, onFiles: open }}
          problem={<Problem>{problem}</Problem>}
          points={[
            ['Press the pages', 'you want, or type them, like 1-3, 5.'],
            ['Save one PDF', 'with just those pages, or a separate PDF for each.'],
            ['Text and pictures', 'are copied as they are, with no quality lost.'],
          ]}
        />
      )}

      {book && saved && (
        <Done
          saved={saved}
          next={
            saved.name.endsWith('.zip')
              ? []
              : [
                  { tool: 'compress', label: 'Make it smaller' },
                  { tool: 'merge', label: 'Add more pages or pictures' },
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
            <div className="links">
              <button type="button" className="link" onClick={() => only(() => true)}>
                All
              </button>
              <button type="button" className="link" onClick={() => only((n) => n % 2 === 1)}>
                Odd
              </button>
              <button type="button" className="link" onClick={() => only((n) => n % 2 === 0)}>
                Even
              </button>
              <button type="button" className="link" disabled={!picked.size} onClick={() => only((n) => !picked.has(n))}>
                The others
              </button>
              <button type="button" className="link" disabled={!picked.size} onClick={() => choose(new Set())}>
                Clear
              </button>
              <FileLink accept={ACCEPT_PDF} multiple={false} onFiles={open}>
                Open another PDF
              </FileLink>
            </div>
          </div>
          <p id="pages-help" className={textProblem ? 'problem' : 'help'} role={textProblem ? 'alert' : undefined}>
            {textProblem ?? 'Press a page to pick it. Hold Shift to pick all the pages in between.'}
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
                  <button type="button" className="link" onClick={() => setViewing(n)} aria-label={`Look at page ${n}`}>
                    Look
                  </button>
                </div>
              </li>
            ))}
          </ol>

          <div className="bar">
            {progress !== null ? (
              <div className="grow">
                <Progress label="Making your file" value={progress} />
              </div>
            ) : (
              <>
                <div className="grow">
                  <Choices
                    legend="Save as"
                    inline
                    value={mode}
                    onChange={setMode}
                    options={[
                      { value: 'one', label: 'One PDF' },
                      { value: 'each', label: 'One PDF per page' },
                    ]}
                  />
                </div>
                <label className="field">
                  <span>File name</span>
                  <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
                </label>
                <button type="button" className="main-button" disabled={!picked.size} onClick={save}>
                  {picked.size ? `Save ${plural(picked.size, 'page')}` : 'Pick some pages'}
                </button>
              </>
            )}
          </div>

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
