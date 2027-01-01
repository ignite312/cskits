'use client'

import { useEffect, useRef, useState } from 'react'
import { useWords } from '@/components/shell/Language'
import { Done, type Saved } from '@/components/ui/Done'
import { FileAct } from '@/components/ui/DropCircle'
import { Progress, Trouble } from '@/components/ui/Feedback'
import { Act, Icon, type IconName } from '@/components/ui/Icon'
import { PageDrop } from '@/components/ui/PageDrop'
import { PageViewer } from '@/components/ui/PageViewer'
import { SaveBar } from '@/components/ui/SaveBar'
import { Start, ToolHead } from '@/components/ui/ToolPage'
import { useLeaveWarning } from '@/hooks/useLeaveWarning'
import { useOnePdf, type Book } from '@/hooks/useOnePdf'
import { downloadBlob } from '@/lib/download'
import { friendly } from '@/lib/errors'
import { ACCEPT_PDF, baseName, isPdfFile, safeName } from '@/lib/files'
import { closePdf } from '@/lib/pdf/engine'
import { readForm, type Answers, type Form } from '@/lib/pdf/fields'
import { isBlank, moveItem, resizeItem, type Item } from '@/lib/pdf/items'
import { LINE } from '@/lib/pdf/letters'
import { TOOLS } from '@/lib/tools'
import { FillPage } from './FillPage'
import { BLACK, InkActs } from './InkActs'
import { SignDialog } from './SignDialog'

type Put = 'text' | 'tick' | 'cross' | 'date' | 'signature'

const PUTS: [Put, IconName][] = [
  ['text', 'text'],
  ['tick', 'check'],
  ['cross', 'close'],
  ['date', 'date'],
  ['signature', 'sign'],
]
const SIGN_WIDTH = 150

const today = () => {
  const now = new Date()
  return [now.getDate(), now.getMonth() + 1].map((n) => String(n).padStart(2, '0')).join('/') + `/${now.getFullYear()}`
}

type Sign = { file: File; shape: number }
const signOf = async (file: File): Promise<Sign> => {
  const picture = await createImageBitmap(file)
  const shape = picture.width / picture.height
  picture.close()
  return { file, shape }
}

/** Type in the boxes of a form, and put words, ticks and a signature anywhere on a PDF. */
export function FillTool() {
  const w = useWords()
  const words = w.fill
  const [form, setForm] = useState<Form | null>(null)
  /** Only what differs from the file. */
  const [typed, setTyped] = useState<Answers>({})
  const [items, setItems] = useState<Item[]>([])
  const [chosen, setChosen] = useState<number | null>(null)
  const [putting, setPutting] = useState<Put | null>(null)
  const [signing, setSigning] = useState(false)
  const [sign, setSign] = useState<Sign | null>(null)
  const [colour, setColour] = useState(BLACK)
  const [textSize, setTextSize] = useState(12)
  const [page, setPage] = useState(1)
  const [close, setClose] = useState(false)
  const [name, setName] = useState('')
  const [progress, setProgress] = useState<number | null>(null)
  const [finished, setFinished] = useState<File | null>(null)
  const [saved, setSaved] = useState<Saved | null>(null)
  const ids = useRef(0)
  const urls = useRef(new Map<File, string>())
  const now = useRef<File | null>(null)

  const { book, opening, problem, setProblem, open, close: letGo } = useOnePdf('fill', ({ file }: Book) => {
    setForm(null)
    setTyped({})
    setItems([])
    setChosen(null)
    setPutting(null)
    setPage(1)
    setSaved(null)
    setName(`${baseName(file.name)}-filled`)
    now.current = file
    readForm(file).then(
      (next) => now.current === file && setForm(next),
      (error) => now.current === file && setProblem(friendly(error))
    )
  })

  useEffect(() => {
    const made = urls.current
    return () => {
      for (const url of made.values()) URL.revokeObjectURL(url)
      made.clear()
    }
  }, [])
  const urlOf = (picture: File) => {
    if (!urls.current.has(picture)) urls.current.set(picture, URL.createObjectURL(picture))
    return urls.current.get(picture)!
  }

  const size = form?.sizes[page - 1]
  const picked = items.find((item) => item.id === chosen)
  const kept = items.filter((item) => !isBlank(item))
  const changed = kept.length > 0 || Object.keys(typed).length > 0
  useLeaveWarning(changed && !saved)

  /** Words that were never typed go away as soon as something else is chosen. */
  const choose = (id: number | null) => {
    setChosen(id)
    setItems((old) => (old.some((item) => item.id !== id && isBlank(item)) ? old.filter((item) => item.id === id || !isBlank(item)) : old))
  }
  const change = (item: Item) => setItems((old) => old.map((one) => (one.id === item.id ? item : one)))
  const remove = (id: number) => {
    setItems((old) => old.filter((item) => item.id !== id))
    setChosen(null)
  }
  const answer = (name: string, value: string) =>
    setTyped((old) => {
      const { [name]: _, ...rest } = old
      return value === form?.answers[name] ? rest : { ...rest, [name]: value }
    })

  const put = (what: Put, x: number, y: number, mark = sign) => {
    if (!size || (what === 'signature' && !mark)) return
    const id = ++ids.current
    const base = { id, page, x: 0, y: 0 }
    const wide = Math.min(SIGN_WIDTH, size.width * 0.5)
    const item: Item =
      what === 'signature'
        ? { ...base, kind: 'picture', picture: mark!.file, width: wide, height: wide / mark!.shape }
        : what === 'tick' || what === 'cross'
          ? { ...base, kind: what, size: 16, colour }
          : { ...base, kind: 'text', text: what === 'date' ? w.digits(today()) : '', size: textSize, colour }
    // Ticks land on the pressed spot, a signature stands on it, and words start there.
    const [left, top] = item.kind === 'picture' ? [x - item.width / 2, y - item.height * 0.7] : item.kind === 'text' ? [x, y - (item.size * LINE) / 2] : [x - item.size / 2, y - item.size / 2]
    setItems((old) => [...old.filter((one) => !isBlank(one)), moveItem(item, left, top, size)])
    setChosen(id)
    setPutting(null)
  }
  /** For keys and screen readers, which have no spot to press: near the middle, a little lower each time. */
  const putInMiddle = (what: Put, mark?: Sign) => {
    if (!size) return
    const step = items.filter((item) => item.page === page).length % 8
    put(what, size.width / 2, size.height / 2 + step * 24, mark)
  }

  const press = (what: Put) => (e: React.MouseEvent) => {
    if (what === 'signature' && !sign) return setSigning(true)
    if (e.detail === 0) return putInMiddle(what)
    choose(null)
    setPutting(putting === what ? null : what)
  }
  const takeSign = async (file: File, byKey: boolean) => {
    try {
      const next = await signOf(file)
      setSign(next)
      setSigning(false)
      if (picked?.kind === 'picture') change({ ...picked, picture: file, height: picked.width / next.shape })
      else if (byKey) putInMiddle('signature', next)
      else setPutting('signature')
    } catch (error) {
      setProblem(friendly(error))
      setSigning(false)
    }
  }

  const ink = (next: string) => {
    setColour(next)
    if (picked && picked.kind !== 'picture') change({ ...picked, colour: next })
  }
  const grow = (up: boolean) => {
    if (!picked) return
    const next = picked.kind === 'text' ? { ...picked, size: Math.min(72, Math.max(6, picked.size + (up ? 1 : -1))) } : resizeItem(picked, up ? 1.15 : 1 / 1.15)
    if (next.kind === 'text') setTextSize(next.size)
    change(next)
  }
  const go = (to: number) => {
    choose(null)
    setPage(to)
  }

  const make = async () => {
    setProblem(null)
    setProgress(0)
    try {
      const { fillPdf } = await import('@/lib/pdf/fill')
      return await fillPdf(book!.file, form!.boxes, typed, kept, (n, all) => setProgress(n / all))
    } catch (error) {
      setProblem(friendly(error))
      return null
    } finally {
      setProgress(null)
    }
  }
  const look = async () => {
    const result = await make()
    if (result) setFinished(new File([result.blob], 'preview.pdf', { type: 'application/pdf' }))
  }
  const save = async () => {
    const result = await make()
    if (!result) return
    const next: Saved = { blob: result.blob, name: `${safeName(name || baseName(book!.file.name))}.pdf`, note: result.signed ? ['signedFill'] : undefined }
    downloadBlob(next.blob, next.name)
    setChosen(null)
    setSaved(next)
  }

  const hint = putting ? words.press[putting] : form?.boxes.length ? words.hintBoxes : words.hintFlat
  return (
    <div className="wrap tool">
      <PageDrop onFiles={(files) => !signing && open(files)}>{w.ui.dropToOpen}</PageDrop>
      <ToolHead tool={TOOLS.fill}>{book ? `${book.file.name}, ${w.ui.pages(book.count)}` : w.tools.fill.line + w.stop}</ToolHead>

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
          next={[
            { tool: 'compress', label: w.done.smaller },
            { tool: 'password', label: w.offers.password },
          ]}
          onBack={() => setSaved(null)}
          onRestart={() => {
            setSaved(null)
            setForm(null)
            letGo()
          }}
        />
      )}

      {book && !saved && (
        <>
          <Trouble said={problem} />
          {form && size ? (
            <>
              <div className="sticky-top fill-tools">
                <div className="acts packed" role="group" aria-label={words.add}>
                  {PUTS.map(([what, icon]) => (
                    <Act key={what} icon={icon} aria-pressed={putting === what} onClick={press(what)}>
                      {words[what]}
                    </Act>
                  ))}
                </div>
                {picked ? (
                  <div className="acts packed fill-row" role="group" aria-label={words.chosen}>
                    {picked.kind === 'picture' ? (
                      <Act icon="edit" onClick={() => setSigning(true)}>
                        {words.other}
                      </Act>
                    ) : (
                      <InkActs value={picked.colour} onChange={ink} />
                    )}
                    <Act icon="minus" onClick={() => grow(false)}>
                      {words.smaller}
                    </Act>
                    <Act icon="add" onClick={() => grow(true)}>
                      {words.bigger}
                    </Act>
                    <Act icon="trash" red onClick={() => remove(picked.id)}>
                      {w.ui.remove}
                    </Act>
                  </div>
                ) : (
                  <p className="help fill-row" role="status">
                    {hint}
                  </p>
                )}
              </div>

              <FillPage
                file={book.file}
                page={page}
                size={size}
                close={close}
                boxes={form.boxes.filter((box) => box.page === page)}
                answers={{ ...form.answers, ...typed }}
                onAnswer={answer}
                items={items.filter((item) => item.page === page)}
                chosen={chosen}
                onChoose={choose}
                onItem={change}
                onRemove={remove}
                placing={putting !== null}
                onPlace={(x, y) => putting && put(putting, x, y)}
                urlOf={urlOf}
              />

              <div className="acts centre after">
                {book.count > 1 && (
                  <>
                    <Act icon="back" disabled={page <= 1} onClick={() => go(page - 1)}>
                      {w.ui.previous}
                    </Act>
                    <p role="status">{w.ui.pageOf(page, book.count)}</p>
                    <Act icon="next" disabled={page >= book.count} onClick={() => go(page + 1)}>
                      {w.ui.next}
                    </Act>
                  </>
                )}
                <Act icon={close ? 'zoomOut' : 'zoomIn'} onClick={() => setClose(!close)}>
                  {close ? w.ui.fitScreen : w.compress.closer}
                </Act>
                <Act icon="eye" disabled={!changed || progress !== null} onClick={look}>
                  {words.look}
                </Act>
                <FileAct icon="file" accept={ACCEPT_PDF} multiple={false} onFiles={open}>
                  {w.extract.another}
                </FileAct>
              </div>
            </>
          ) : (
            !problem && <p role="status">{w.ui.opening}</p>
          )}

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
              <button type="button" className="main-button" disabled={!form || !changed} onClick={save}>
                <Icon name="save" />
                {w.ui.savePdf}
              </button>
            )}
          </SaveBar>
        </>
      )}

      {signing && <SignDialog colour={colour} onColour={setColour} onUse={takeSign} onClose={() => setSigning(false)} />}
      {finished && (
        <PageViewer
          file={finished}
          page={page}
          title={w.ui.pageOf(page, book?.count ?? 1)}
          place={[page, book?.count ?? 1]}
          onClose={() => {
            closePdf(finished)
            setFinished(null)
          }}
          onStep={book && book.count > 1 ? (by) => go(Math.min(book.count, Math.max(1, page + by))) : undefined}
        />
      )}
    </div>
  )
}
