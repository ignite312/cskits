'use client'

import { useState } from 'react'
import { useLanguage } from '@/components/shell/Language'
import { Choices } from '@/components/ui/Choices'
import { Done, type Saved } from '@/components/ui/Done'
import { FileAct } from '@/components/ui/DropCircle'
import { Problem, Progress } from '@/components/ui/Feedback'
import { Icon } from '@/components/ui/Icon'
import { PageDrop } from '@/components/ui/PageDrop'
import { ResultView } from '@/components/ui/ResultView'
import { SaveBar } from '@/components/ui/SaveBar'
import { Swatches } from '@/components/ui/Swatches'
import { Tiles } from '@/components/ui/Tiles'
import { Start, ToolHead } from '@/components/ui/ToolPage'
import { useMade } from '@/hooks/useMade'
import { useOnePdf } from '@/hooks/useOnePdf'
import { toLatinDigits } from '@/lib/digits'
import { downloadBlob } from '@/lib/download'
import { friendly } from '@/lib/errors'
import { ACCEPT_IMAGE, ACCEPT_PDF, baseName, isPdfFile, safeName } from '@/lib/files'
import type { Numbers, NumberStyle, Spot, Stamp, Watermark } from '@/lib/pdf/stamp'
import { TOOLS } from '@/lib/tools'
import { tell } from '@/lib/words'

type Add = 'numbers' | 'watermark' | 'both'

const SPOTS: Spot[] = ['top-left', 'top', 'top-right', 'bottom-left', 'bottom', 'bottom-right']
const ORDER: NumberStyle[] = ['plain', 'of', 'word', 'dashes']
/** What each style prints, whatever language the site is in. */
const STYLES: Record<Numbers['digits'], Record<NumberStyle, string>> = {
  en: { plain: '1', of: '1 / 12', word: 'Page 1', dashes: '- 1 -' },
  bn: { plain: '১', of: '১ / ১২', word: 'পৃষ্ঠা ১', dashes: '- ১ -' },
}
const SIZES = { small: 9, medium: 11, large: 14 }

const load = () => import('@/lib/pdf/stamp')

/** Page numbers, a watermark, or both. */
export function StampTool() {
  const { lang, words: w } = useLanguage()
  const words = w.stamp
  const [add, setAdd] = useState<Add>('numbers')
  const [spot, setSpot] = useState<Spot>('bottom')
  const [style, setStyle] = useState<NumberStyle>('plain')
  const [ownDigits, setDigits] = useState<Numbers['digits'] | null>(null)
  const [size, setSize] = useState<keyof typeof SIZES>('medium')
  const [from, setFrom] = useState('1')
  const [start, setStart] = useState('1')
  const [made, setMade] = useState<'words' | 'picture'>('words')
  const [ownText, setText] = useState<string | null>(null)
  const [colour, setColour] = useState('#5d6b6e')
  const [picture, setPicture] = useState<File | null>(null)
  const [layout, setLayout] = useState<Watermark['layout']>('across')
  const [big, setBig] = useState(0.7)
  const [strong, setStrong] = useState(0.2)
  const [page, setPage] = useState(1)
  const [name, setName] = useState('')
  const [progress, setProgress] = useState<number | null>(null)
  const [saved, setSaved] = useState<Saved | null>(null)
  const { book, opening, problem, setProblem, open, close } = useOnePdf('stamp', ({ file }) => {
    setPage(1)
    setFrom('1')
    setStart('1')
    setSaved(null)
    setName(`${baseName(file.name)}-marked`)
  })

  // Until someone chooses, these follow the language of the page.
  const digits = ownDigits ?? lang
  const text = ownText ?? words.draft
  const colours: [string, string][] = [
    ['#5d6b6e', words.grey],
    ['#b3261e', w.background.red],
    ['#1f5fa8', w.background.blue],
    ['#0f5a4e', w.background.green],
    ['#111111', words.black],
  ]

  const withNumbers = add !== 'watermark'
  const withMark = add !== 'numbers'
  const whole = (value: string) => (/^\d{1,6}$/.test(toLatinDigits(value).trim()) ? Number(toLatinDigits(value)) : NaN)
  const numbersOk = !withNumbers || (whole(from) >= 1 && whole(from) <= (book?.count ?? 1) && whole(start) >= 0)
  const markOk = !withMark || (made === 'words' ? Boolean(text.trim()) : Boolean(picture))
  const ready = numbersOk && markOk

  const stamp: Stamp = {
    numbers: withNumbers ? { spot, style, digits, size: SIZES[size], from: whole(from), start: whole(start) } : null,
    watermark: withMark ? { what: made === 'words' ? { text, colour } : { picture: picture! }, layout, size: big, opacity: strong } : null,
  }
  const key = book && ready ? JSON.stringify([book.file.name, book.file.size, page, stamp, picture?.name, picture?.lastModified]) : null
  const preview = useMade(key, async () => {
    const [{ stampPdf }, { takePart }] = await Promise.all([load(), import('@/lib/pdf/part')])
    const blob = await stampPdf(await takePart(book!.file, [page]), stamp, { first: page, total: book!.count })
    return new File([blob], 'preview.pdf', { type: 'application/pdf' })
  })

  const save = async () => {
    if (!book) return
    setProblem(null)
    setProgress(0)
    try {
      const { stampPdf } = await load()
      const blob = await stampPdf(book.file, stamp, undefined, (n, all) => setProgress(n / all))
      const result = { blob, name: `${safeName(name || baseName(book.file.name))}.pdf` }
      downloadBlob(result.blob, result.name)
      setSaved(result)
    } catch (error) {
      setProblem(friendly(error))
    } finally {
      setProgress(null)
    }
  }

  const tool = TOOLS.stamp
  const wrong = problem ?? preview.problem
  return (
    <div className="wrap tool">
      <PageDrop onFiles={open}>{w.ui.dropToOpen}</PageDrop>
      <ToolHead tool={tool}>{book ? `${book.file.name}, ${w.ui.pages(book.count)}` : w.tools.stamp.line + w.stop}</ToolHead>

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
          next={[
            { tool: 'sheets', label: w.done.sheets },
            { tool: 'compress', label: w.done.smaller },
          ]}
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
              <Tiles
                legend={words.add}
                many
                value={add}
                onChange={setAdd}
                tiles={[
                  { value: 'numbers', label: words.numbers },
                  { value: 'watermark', label: words.watermark },
                  { value: 'both', label: words.both },
                ]}
              />

              {withNumbers && (
                <>
                  <Tiles legend={words.where} many value={spot} onChange={setSpot} tiles={SPOTS.map((value) => ({ value, label: words.spots[value] }))} />
                  <div className="pair two-up">
                    <label className="field">
                      <span>{words.style}</span>
                      <select className="input" value={style} onChange={(e) => setStyle(e.target.value as NumberStyle)}>
                        {ORDER.map((value) => (
                          <option key={value} value={value}>
                            {STYLES[digits][value]}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="field">
                      <span>{words.size}</span>
                      <select className="input" value={size} onChange={(e) => setSize(e.target.value as keyof typeof SIZES)}>
                        <option value="small">{words.small}</option>
                        <option value="medium">{words.medium}</option>
                        <option value="large">{words.large}</option>
                      </select>
                    </label>
                  </div>
                  <Choices
                    legend={words.digits}
                    inline
                    value={digits}
                    onChange={setDigits}
                    options={[
                      { value: 'en', label: words.english },
                      { value: 'bn', label: words.bangla },
                    ]}
                  />
                  <div className="stack tight">
                    <div className="pair two-up">
                      <label className="field">
                        <span>{words.from}</span>
                        <input className="input" inputMode="numeric" value={w.digits(from)} aria-invalid={!numbersOk} onChange={(e) => setFrom(e.target.value)} />
                      </label>
                      <label className="field">
                        <span>{words.start}</span>
                        <input className="input" inputMode="numeric" value={w.digits(start)} aria-invalid={!numbersOk} onChange={(e) => setStart(e.target.value)} />
                      </label>
                    </div>
                    {numbersOk ? <p className="help">{words.fromHelp}</p> : <Problem>{words.fromProblem(book.count)}</Problem>}
                  </div>
                </>
              )}

              {withMark && (
                <>
                  <Choices
                    legend={words.made}
                    inline
                    value={made}
                    onChange={setMade}
                    options={[
                      { value: 'words', label: words.ownWords },
                      { value: 'picture', label: words.picture },
                    ]}
                  />
                  {made === 'words' ? (
                    <>
                      <label className="field">
                        <span>{words.text}</span>
                        <input className="input" value={text} maxLength={80} aria-invalid={!markOk} onChange={(e) => setText(e.target.value)} />
                      </label>
                      <Swatches label={words.colour} other={w.background.anyColour} colours={colours} value={colour} onChange={setColour} />
                    </>
                  ) : (
                    <div className="stack tight">
                      <FileAct accept={ACCEPT_IMAGE} multiple={false} onFiles={([file]) => setPicture(file)}>
                        {picture ? words.otherPicture : words.choosePicture}
                      </FileAct>
                      {!picture && <p className="help">{words.needPicture}</p>}
                    </div>
                  )}
                  <Tiles
                    legend={words.layout}
                    many
                    value={layout}
                    onChange={setLayout}
                    tiles={[
                      { value: 'across', label: words.across },
                      { value: 'straight', label: words.straight },
                      { value: 'tiled', label: words.tiled },
                    ]}
                  />
                  <label className="field">
                    <span>{words.howBig}</span>
                    <input className="range" type="range" min={0} max={1} step={0.05} value={big} onChange={(e) => setBig(Number(e.target.value))} />
                  </label>
                  <label className="field">
                    <span>{words.howStrong}</span>
                    <input className="range" type="range" min={0.05} max={1} step={0.05} value={strong} onChange={(e) => setStrong(Number(e.target.value))} />
                  </label>
                  <p className="help">{words.help}</p>
                </>
              )}
              <FileAct icon="file" accept={ACCEPT_PDF} multiple={false} onFiles={open}>
                {w.extract.another}
              </FileAct>
            </div>
            <ResultView file={preview.value} stale={preview.stale} page={page} count={book.count} onPage={setPage} name={w.ui.pageOf} />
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
              <button type="button" className="main-button" disabled={!ready} onClick={save}>
                <Icon name="save" />
                {w.ui.savePdf}
              </button>
            )}
          </SaveBar>
        </>
      )}
    </div>
  )
}
