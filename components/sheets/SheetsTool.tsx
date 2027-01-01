'use client'

import { useState } from 'react'
import { useWords } from '@/components/shell/Language'
import { Choices } from '@/components/ui/Choices'
import { Done, type Saved } from '@/components/ui/Done'
import { FileAct } from '@/components/ui/DropCircle'
import { Problem, Progress } from '@/components/ui/Feedback'
import { Icon } from '@/components/ui/Icon'
import { PageDrop } from '@/components/ui/PageDrop'
import { ResultView } from '@/components/ui/ResultView'
import { SaveBar } from '@/components/ui/SaveBar'
import { Tiles } from '@/components/ui/Tiles'
import { Start, ToolHead } from '@/components/ui/ToolPage'
import { useMade } from '@/hooks/useMade'
import { useOnePdf } from '@/hooks/useOnePdf'
import { downloadBlob } from '@/lib/download'
import { friendly } from '@/lib/errors'
import { ACCEPT_PDF, baseName, isPdfFile, safeName } from '@/lib/files'
import type { PaperSize, PerSheet, SheetPlan } from '@/lib/pdf/sheets'
import { TOOLS } from '@/lib/tools'
import { tell, type Said } from '@/lib/words'

const COUNTS: PerSheet[] = [2, 4, 6, 9, 16]
type Count = `${PerSheet}`

const load = () => import('@/lib/pdf/sheets')

/** Several pages on one sheet of paper, for printing. */
export function SheetsTool() {
  const w = useWords()
  const words = w.sheets
  const [count, setCount] = useState<Count>('2')
  const [paper, setPaper] = useState<PaperSize>('a4')
  const [order, setOrder] = useState<SheetPlan['order']>('across')
  const [lines, setLines] = useState(true)
  const [at, setAt] = useState(1)
  const [name, setName] = useState('')
  const [progress, setProgress] = useState<number | null>(null)
  const [saved, setSaved] = useState<Saved | null>(null)
  const { book, opening, problem, setProblem, open, close } = useOnePdf('sheets', ({ file }) => {
    setAt(1)
    setSaved(null)
    setName(`${baseName(file.name)}-per-sheet`)
  })

  const perSheet = Number(count) as PerSheet
  const sheets = book ? Math.ceil(book.count / perSheet) : 0
  const sheet = Math.min(at, Math.max(1, sheets))
  const plan: SheetPlan = { perSheet, paper, order, lines }
  const key = book && JSON.stringify([book.file.name, book.file.size, sheet, plan])
  const preview = useMade(key, async () => {
    const [{ sheetsPdf }, { takePart, range }] = await Promise.all([load(), import('@/lib/pdf/part')])
    const first = (sheet - 1) * perSheet + 1
    const blob = await sheetsPdf(await takePart(book!.file, range(first, Math.min(book!.count, first + perSheet - 1))), plan)
    return new File([blob], 'preview.pdf', { type: 'application/pdf' })
  })

  const save = async () => {
    if (!book) return
    setProblem(null)
    setProgress(0)
    try {
      const { sheetsPdf } = await load()
      const blob = await sheetsPdf(book.file, plan, (n, all) => setProgress(n / all))
      const result = { blob, name: `${safeName(name || baseName(book.file.name))}.pdf`, note: ['printActual'] as Said }
      downloadBlob(result.blob, result.name)
      setSaved(result)
    } catch (error) {
      setProblem(friendly(error))
    } finally {
      setProgress(null)
    }
  }

  const tool = TOOLS.sheets
  const wrong = problem ?? preview.problem
  return (
    <div className="wrap tool">
      <PageDrop onFiles={open}>{w.ui.dropToOpen}</PageDrop>
      <ToolHead tool={tool}>{book ? `${book.file.name}, ${w.ui.pages(book.count)}` : w.tools.sheets.line + w.stop}</ToolHead>

      {!book && (
        <Start
          drop={{ title: w.extract.choose, hint: w.extract.hint, accept: ACCEPT_PDF, multiple: false, busy: opening, onFiles: open }}
          fits={isPdfFile}
          problem={<Problem>{problem && tell(w, problem)}</Problem>}
          points={words.points}
        />
      )}

      {book && saved && (
        <Done
          saved={saved}
          next={[{ tool: 'compress', label: w.done.smaller }]}
          onBack={() => setSaved(null)}
          onRestart={() => {
            setSaved(null)
            close()
          }}
        />
      )}

      {book && !saved && (
        <>
          <div className="two">
            <div className="stack">
              <Problem>{wrong && tell(w, wrong)}</Problem>
              <Tiles legend={words.perSheet} many value={count} onChange={setCount} tiles={COUNTS.map((n) => ({ value: `${n}` as Count, label: w.ui.pages(n) }))} />
              <Choices
                legend={words.paper}
                inline
                value={paper}
                onChange={setPaper}
                options={[
                  { value: 'a4', label: 'A4' },
                  { value: 'a3', label: 'A3' },
                  { value: 'letter', label: words.letter },
                ]}
              />
              <Choices
                legend={words.order}
                inline
                value={order}
                onChange={setOrder}
                options={[
                  { value: 'across', label: words.across },
                  { value: 'down', label: words.down },
                ]}
              />
              <label className="choice">
                <input type="checkbox" checked={lines} onChange={(e) => setLines(e.target.checked)} />
                <span className="dot" />
                <span className="choice-text">
                  <strong>{words.lines}</strong>
                </span>
              </label>
              <FileAct icon="file" accept={ACCEPT_PDF} multiple={false} onFiles={open}>
                {w.extract.another}
              </FileAct>
            </div>
            <ResultView file={preview.value} stale={preview.stale} page={sheet} count={sheets} onPage={setAt} name={words.sheetOf} />
          </div>

          <SaveBar
            options={
              progress === null && (
                <label className="field">
                  <span>{w.ui.fileName}</span>
                  <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
                </label>
              )
            }
          >
            {progress !== null ? (
              <Progress label={w.merge.making} value={progress} />
            ) : (
              <>
                <p className="grow" role="status">
                  {words.sum(book.count, sheets)} {sheets > 1 && words.bothSides(Math.ceil(sheets / 2))}
                </p>
                <button type="button" className="main-button" onClick={save}>
                  <Icon name="save" />
                  {w.ui.savePdf}
                </button>
              </>
            )}
          </SaveBar>
        </>
      )}
    </div>
  )
}
