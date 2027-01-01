'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useSentFiles } from '@/components/shell/Handoff'
import { Choices } from '@/components/ui/Choices'
import { Done, type Saved } from '@/components/ui/Done'
import { FileLink } from '@/components/ui/DropCircle'
import { Problem, Progress } from '@/components/ui/Feedback'
import { PageDrop } from '@/components/ui/PageDrop'
import { PageViewer } from '@/components/ui/PageViewer'
import { Start, ToolHead } from '@/components/ui/ToolPage'
import { Thumb } from '@/components/ui/Thumb'
import { useLeaveWarning } from '@/hooks/useLeaveWarning'
import { downloadBlob } from '@/lib/download'
import { ACCEPT_BOTH, baseName, isPdfFile, isPdfOrImage, plural, safeName } from '@/lib/files'
import type { ImagePageSize } from '@/lib/pdf/build'
import { openPdf } from '@/lib/pdf/engine'
import { forgetFiles } from '@/lib/thumbs'
import { filesInOrder, letter, moveBefore, moveFile, moveToPlace, shift, type Item } from './order'
import { useSort } from './useSort'

/** A longer list of files starts folded, so the pages stay in view. */
const MANY = 6

let serial = 0
const newId = () => `p${++serial}`

export function MergeTool() {
  const [{ items, history }, setWork] = useState<{ items: Item[]; history: Item[][] }>({ items: [], history: [] })
  const [chosen, setChosen] = useState<Set<string>>(new Set())
  const [letters, setLetters] = useState<Map<File, string>>(new Map())
  const [imageSize, setImageSize] = useState<ImagePageSize>('a4-margin')
  const [name, setName] = useState('')
  const [place, setPlace] = useState('')
  const [adding, setAdding] = useState(false)
  const [progress, setProgress] = useState<number | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [viewing, setViewing] = useState<string | null>(null)
  const [saved, setSaved] = useState<Saved | null>(null)
  const [listOpen, setListOpen] = useState(false)
  const last = useRef<string | null>(null)
  const everyFile = useRef(new Set<File>())

  useEffect(() => {
    const files = everyFile.current
    return () => forgetFiles(files)
  }, [])
  useLeaveWarning(items.length > 0 && !saved)

  /** Every change to the pages goes through here, so every change can be undone. */
  const change = useCallback((next: (items: Item[]) => Item[]) => {
    setWork((now) => {
      const after = next(now.items)
      return after === now.items ? now : { items: after, history: [...now.history.slice(-49), now.items] }
    })
  }, [])

  const add = async (files: File[]) => {
    const problems: string[] = []
    const fresh: Item[] = []
    setAdding(true)
    setSaved(null)
    for (const file of files) {
      if (!isPdfOrImage(file)) {
        problems.push(`${file.name} is not a PDF or a picture.`)
        continue
      }
      try {
        if (isPdfFile(file)) {
          const doc = await openPdf(file)
          for (let page = 1; page <= doc.numPages; page++) fresh.push({ id: newId(), file, page, turn: 0 })
        } else {
          fresh.push({ id: newId(), file, page: null, turn: 0 })
        }
        everyFile.current.add(file)
      } catch (error) {
        problems.push((error as Error).message)
      }
    }
    setLetters((now) => {
      const next = new Map(now)
      for (const { file } of fresh) if (!next.has(file)) next.set(file, letter(next.size))
      return next
    })
    if (fresh.length) {
      change((now) => [...now, ...fresh])
      setName((now) => now || `${baseName(fresh[0].file.name)}-merged`)
    }
    setProblem(problems.join(' ') || null)
    setAdding(false)
  }
  useSentFiles('merge', add)

  const press = (id: string, toHere: boolean) => {
    const next = new Set(chosen)
    const on = !chosen.has(id)
    const from = toHere && last.current ? items.findIndex((i) => i.id === last.current) : -1
    const to = items.findIndex((i) => i.id === id)
    const range = from >= 0 ? items.slice(Math.min(from, to), Math.max(from, to) + 1) : [items[to]]
    for (const item of range) {
      if (on) next.add(item.id)
      else next.delete(item.id)
    }
    last.current = id
    setChosen(next)
  }

  const { drag, bind } = useSort({
    group: (id) => (chosen.has(id) ? items.filter((i) => chosen.has(i.id)).map((i) => i.id) : [id]),
    onPress: press,
    onDrop: (ids, overId, side) =>
      change((now) => {
        const at = now.findIndex((i) => i.id === overId)
        const before = side === 'before' ? overId : now[at + 1]?.id ?? null
        return moveBefore(now, new Set(ids), before)
      }),
  })

  const turn = (by: number) => change((now) => now.map((i) => (chosen.has(i.id) ? { ...i, turn: (i.turn + by + 360) % 360 } : i)))
  const copy = () => change((now) => now.flatMap((i) => (chosen.has(i.id) ? [i, { ...i, id: newId() }] : [i])))
  const remove = (ids: Set<string>) => {
    change((now) => now.filter((i) => !ids.has(i.id)))
    setChosen(new Set())
  }
  const undo = () => {
    const before = history[history.length - 1]
    if (!before) return
    setWork({ items: before, history: history.slice(0, -1) })
    setChosen((now) => new Set(before.filter((i) => now.has(i.id)).map((i) => i.id)))
  }
  const restart = () => {
    forgetFiles(everyFile.current)
    everyFile.current.clear()
    setWork({ items: [], history: [] })
    setChosen(new Set())
    setLetters(new Map())
    setName('')
    setSaved(null)
    setProblem(null)
  }

  const save = async () => {
    setProblem(null)
    setProgress(0)
    try {
      const { buildPdf } = await import('@/lib/pdf/build')
      const blob = await buildPdf(
        items.map((i) => (i.page === null ? { kind: 'image', file: i.file, turn: i.turn } : { kind: 'pdf', file: i.file, page: i.page, turn: i.turn })),
        imageSize,
        (n, all) => setProgress(n / all)
      )
      const result = { blob, name: `${safeName(name || 'merged')}.pdf` }
      downloadBlob(result.blob, result.name)
      setSaved(result)
    } catch (error) {
      setProblem((error as Error).message)
    } finally {
      setProgress(null)
    }
  }

  const files = filesInOrder(items)
  const hasPictures = items.some((i) => i.page === null)
  const shown = items.find((i) => i.id === viewing)
  const dragged = drag && items.find((i) => i.id === drag.ids[0])
  const describe = (i: Item) => (i.page === null ? i.file.name : `${letters.get(i.file) ?? ''} ${i.page}`)

  return (
    <div className="wrap tool">
      <PageDrop onFiles={add}>Drop to add</PageDrop>
      <ToolHead title="Merge & arrange">{items.length ? `${plural(items.length, 'page')} from ${plural(files.length, 'file')}` : 'Mix PDFs and pictures into one PDF, in any order.'}</ToolHead>

      {!items.length && (
        <>
          <Start
            drop={{ title: adding ? 'Opening' : 'Choose files', hint: 'PDFs and pictures together. Or drop them here.', accept: ACCEPT_BOTH, onFiles: add }}
            problem={<Problem>{problem}</Problem>}
            points={[
              ['Drag pages', 'into the order you want. On a phone, hold a page first.'],
              ['Turn, repeat or remove', 'any page, and undo if you change your mind.'],
              ['Photos become pages', 'without losing quality, on A4 or at their own shape.'],
            ]}
          />
          {history.length > 0 && (
            <button type="button" className="link" onClick={undo}>
              Undo
            </button>
          )}
        </>
      )}

      {items.length > 0 && saved && <Done saved={saved} next={[{ tool: 'compress', label: 'Make it smaller' }]} onBack={() => setSaved(null)} onRestart={restart} />}

      {items.length > 0 && !saved && (
        <>
          <Problem>{problem}</Problem>
          {files.length > MANY && (
            <button type="button" className="link" aria-expanded={listOpen} onClick={() => setListOpen(!listOpen)}>
              {listOpen ? 'Hide the list of files' : `Show the list of ${files.length} files`}
            </button>
          )}
          <ul className="files" hidden={files.length > MANY && !listOpen}>
            {files.map((file, index) => {
              const own = items.filter((i) => i.file === file)
              return (
                <li key={letters.get(file) ?? index}>
                  <span className="letter" aria-hidden="true">
                    {letters.get(file)}
                  </span>
                  <span className="name" title={file.name}>
                    {file.name} <small>{own[0].page === null ? (own.length > 1 ? plural(own.length, 'page') : 'picture') : plural(own.length, 'page')}</small>
                  </span>
                  <span className="links">
                    {files.length > 1 && (
                      <>
                        <button type="button" className="link" disabled={index === 0} aria-label={`Move ${file.name} up`} onClick={() => change((now) => moveFile(now, file, -1))}>
                          Up
                        </button>
                        <button type="button" className="link" disabled={index === files.length - 1} aria-label={`Move ${file.name} down`} onClick={() => change((now) => moveFile(now, file, 1))}>
                          Down
                        </button>
                      </>
                    )}
                    {own.length > 1 && (
                      <button type="button" className="link" aria-label={`Choose every page of ${file.name}`} onClick={() => setChosen(new Set(own.map((i) => i.id)))}>
                        Choose its pages
                      </button>
                    )}
                    <button type="button" className="link" aria-label={`Remove ${file.name}`} onClick={() => remove(new Set(own.map((i) => i.id)))}>
                      Remove
                    </button>
                  </span>
                </li>
              )
            })}
          </ul>

          <div className="actions sticky-top" role="group" aria-label="Chosen pages">
            {chosen.size ? (
              <>
                <strong>{plural(chosen.size, 'page')}</strong>
                <button type="button" className="link" onClick={() => change((now) => shift(now, chosen, -1))}>
                  Earlier
                </button>
                <button type="button" className="link" onClick={() => change((now) => shift(now, chosen, 1))}>
                  Later
                </button>
                <form
                  className="move-to"
                  onSubmit={(e) => {
                    e.preventDefault()
                    const n = Number(place)
                    if (n >= 1) change((now) => moveToPlace(now, chosen, n))
                    setPlace('')
                  }}
                >
                  <button type="submit" className="link" disabled={!(Number(place) >= 1)}>
                    Move to place
                  </button>
                  <input className="input" type="number" min={1} max={items.length} inputMode="numeric" aria-label="Place in the new PDF" value={place} onChange={(e) => setPlace(e.target.value)} />
                </form>
                <button type="button" className="link" onClick={() => turn(-90)}>
                  Turn left
                </button>
                <button type="button" className="link" onClick={() => turn(90)}>
                  Turn right
                </button>
                <button type="button" className="link" onClick={copy}>
                  Repeat
                </button>
                {chosen.size === 1 && (
                  <button type="button" className="link" onClick={() => setViewing([...chosen][0])}>
                    Look
                  </button>
                )}
                <button type="button" className="link red" onClick={() => remove(chosen)}>
                  Remove
                </button>
                <button type="button" className="link" onClick={() => setChosen(new Set())}>
                  Done choosing
                </button>
              </>
            ) : (
              <>
                <span className="help">Drag a page to move it. Press a page to choose it.</span>
                <button type="button" className="link" onClick={() => setChosen(new Set(items.map((i) => i.id)))}>
                  Choose all
                </button>
              </>
            )}
            <button type="button" className="link" disabled={!history.length} onClick={undo}>
              Undo
            </button>
            <FileLink accept={ACCEPT_BOTH} onFiles={add}>
              {adding ? 'Adding files' : 'Add more files'}
            </FileLink>
          </div>

          <ol className="pages">
            {items.map((item, index) => {
              const over = drag?.over?.id === item.id ? ` ${drag.over.side}` : ''
              const lifted = drag?.ids.includes(item.id) ? ' lifted' : ''
              return (
                <li key={item.id} className={`page sort-item${over}${lifted}`}>
                  <button
                    type="button"
                    className="page-face"
                    aria-pressed={chosen.has(item.id)}
                    aria-label={`Place ${index + 1}: ${item.page === null ? item.file.name : `page ${item.page} of ${item.file.name}`}${item.turn ? `, turned ${item.turn} degrees` : ''}`}
                    {...bind(item.id)}
                  >
                    <Thumb file={item.file} page={item.page ?? 1} turn={item.turn} />
                    <span className="page-dot">{index + 1}</span>
                  </button>
                  <p className="page-note" title={item.file.name}>
                    {describe(item)}
                  </p>
                </li>
              )
            })}
          </ol>

          {dragged && drag && (
            <div className="ghost page-face" style={{ width: 130, height: 170, transform: `translate(${drag.x - 65}px, ${drag.y - 85}px)` }}>
              <Thumb file={dragged.file} page={dragged.page ?? 1} turn={dragged.turn} />
              {drag.ids.length > 1 && <b>{drag.ids.length}</b>}
            </div>
          )}

          <div className="bar">
            {progress !== null ? (
              <div className="grow">
                <Progress label="Making your PDF" value={progress} />
              </div>
            ) : (
              <>
                <div className="grow">
                  {hasPictures && (
                    <Choices
                      legend="Picture pages"
                      inline
                      value={imageSize}
                      onChange={setImageSize}
                      options={[
                        { value: 'a4-margin', label: 'A4 with a margin' },
                        { value: 'a4-full', label: 'Full A4' },
                        { value: 'picture', label: 'Shape of the picture' },
                      ]}
                    />
                  )}
                </div>
                <label className="field">
                  <span>File name</span>
                  <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
                </label>
                <button type="button" className="main-button" disabled={adding} onClick={save}>
                  Save {plural(items.length, 'page')}
                </button>
              </>
            )}
          </div>

          {shown && (
            <PageViewer
              file={shown.file}
              page={shown.page ?? 1}
              turn={shown.turn}
              title={`Page ${items.indexOf(shown) + 1} of ${items.length}`}
              onClose={() => setViewing(null)}
              onStep={(by) => setViewing(items[Math.min(items.length - 1, Math.max(0, items.indexOf(shown) + by))].id)}
            />
          )}
        </>
      )}
    </div>
  )
}
