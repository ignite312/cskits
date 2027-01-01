'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useRecentFiles, useSentFiles } from '@/components/shell/Handoff'
import { useWords } from '@/components/shell/Language'
import { Choices } from '@/components/ui/Choices'
import { Done, type Saved } from '@/components/ui/Done'
import { FileAct } from '@/components/ui/DropCircle'
import { Progress, Trouble } from '@/components/ui/Feedback'
import { Act, Icon } from '@/components/ui/Icon'
import { PageDrop } from '@/components/ui/PageDrop'
import { PageViewer } from '@/components/ui/PageViewer'
import { SaveBar } from '@/components/ui/SaveBar'
import { Start, ToolHead } from '@/components/ui/ToolPage'
import { Thumb } from '@/components/ui/Thumb'
import { useLeaveWarning } from '@/hooks/useLeaveWarning'
import { downloadBlob } from '@/lib/download'
import { toLatinDigits } from '@/lib/digits'
import { friendly } from '@/lib/errors'
import { ACCEPT_BOTH, baseName, isPdfFile, isPdfOrImage, safeName } from '@/lib/files'
import type { ImagePageSize } from '@/lib/pdf/build'
import { openPdf } from '@/lib/pdf/engine'
import { forgetFiles } from '@/lib/thumbs'
import { TOOLS } from '@/lib/tools'
import type { Said } from '@/lib/words'
import { filesInOrder, letter, moveBefore, moveFile, moveToPlace, shift, type Item } from './order'
import { useSort } from './useSort'

/** A longer list of files starts folded, so the pages stay in view. */
const MANY = 6

let serial = 0
const newId = () => `p${++serial}`

export function MergeTool() {
  const w = useWords()
  const [{ items, history }, setWork] = useState<{ items: Item[]; history: Item[][] }>({ items: [], history: [] })
  const [chosen, setChosen] = useState<Set<string>>(new Set())
  const [letters, setLetters] = useState<Map<File, string>>(new Map())
  const [imageSize, setImageSize] = useState<ImagePageSize>('a4-margin')
  const [name, setName] = useState('')
  const [place, setPlace] = useState('')
  const [moving, setMoving] = useState(false)
  const [adding, setAdding] = useState(false)
  const [progress, setProgress] = useState<number | null>(null)
  const [problems, setProblems] = useState<Said[]>([])
  const [viewing, setViewing] = useState<string | null>(null)
  const [saved, setSaved] = useState<Saved | null>(null)
  const [listOpen, setListOpen] = useState(false)
  const { remember } = useRecentFiles()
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
    const found: Said[] = []
    const fresh: Item[] = []
    setAdding(true)
    setSaved(null)
    for (const file of files) {
      if (!isPdfOrImage(file)) {
        found.push(['notEither', file.name])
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
        found.push(friendly(error))
      }
    }
    setLetters((now) => {
      const next = new Map(now)
      for (const { file } of fresh) if (!next.has(file)) next.set(file, letter(next.size))
      return next
    })
    if (fresh.length) {
      remember([...everyFile.current])
      change((now) => [...now, ...fresh])
      setName((now) => now || `${baseName(fresh[0].file.name)}-merged`)
    }
    setProblems(found)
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
  // The keys people already know from other programs.
  const keys = useRef((_: KeyboardEvent) => {})
  keys.current = (e) => {
    if (!items.length || saved || viewing || (e.target as HTMLElement).closest?.('input, select, textarea, dialog')) return
    const held = e.ctrlKey || e.metaKey
    if (held && e.key.toLowerCase() === 'z' && !e.shiftKey) undo()
    else if (held && e.key.toLowerCase() === 'a') setChosen(new Set(items.map((i) => i.id)))
    else if ((e.key === 'Delete' || e.key === 'Backspace') && chosen.size) remove(chosen)
    else return
    e.preventDefault()
  }
  useEffect(() => {
    const press = (e: KeyboardEvent) => keys.current(e)
    window.addEventListener('keydown', press)
    return () => window.removeEventListener('keydown', press)
  }, [])

  const restart = () => {
    forgetFiles(everyFile.current)
    everyFile.current.clear()
    setWork({ items: [], history: [] })
    setChosen(new Set())
    setLetters(new Map())
    setName('')
    setSaved(null)
    setProblems([])
  }

  const save = async () => {
    setProblems([])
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
      setProblems([friendly(error)])
    } finally {
      setProgress(null)
    }
  }

  const files = filesInOrder(items)
  const problem = problems.map((said) => <Trouble key={said.join()} said={said} />)
  const hasPictures = items.some((i) => i.page === null)
  const shown = items.find((i) => i.id === viewing)
  // Whole numbers only, in either kind of digits.
  const typed = toLatinDigits(place.trim())
  const placeNumber = /^\d+$/.test(typed) ? Number(typed) : 0
  const dragged = drag && items.find((i) => i.id === drag.ids[0])
  const describe = (i: Item) => (i.page === null ? i.file.name : `${letters.get(i.file) ?? ''} ${w.digits(i.page)}`)

  return (
    <div className="wrap tool">
      <PageDrop onFiles={add}>{w.ui.dropToAdd}</PageDrop>
      <ToolHead tool={TOOLS.merge}>{items.length ? w.merge.from(items.length, files.length) : w.tools.merge.line + w.stop}</ToolHead>

      {!items.length && (
        <>
          <Start
            drop={{ title: w.merge.choose, hint: w.merge.hint, accept: ACCEPT_BOTH, busy: adding, onFiles: add }}
            fits={isPdfOrImage}
            problem={problem}
            points={w.merge.points}
          />
          {history.length > 0 && (
            <Act icon="undo" onClick={undo}>
              {w.ui.undo}
            </Act>
          )}
        </>
      )}

      {items.length > 0 && saved && <Done saved={saved} next={[{ tool: 'compress', label: w.done.smaller }]} onBack={() => setSaved(null)} onRestart={restart} />}

      {items.length > 0 && !saved && (
        <>
          {problem}
          {files.length > MANY && (
            <button type="button" className="link" aria-expanded={listOpen} onClick={() => setListOpen(!listOpen)}>
              {listOpen ? w.merge.hideList : w.merge.showList(files.length)}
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
                    {file.name} <small>{own[0].page === null && own.length === 1 ? w.merge.photo : w.ui.pages(own.length)}</small>
                  </span>
                  <span className="acts packed">
                    {files.length > 1 && (
                      <>
                        <Act icon="earlier" className="upright" disabled={index === 0} aria-label={w.merge.moveUp(file.name)} onClick={() => change((now) => moveFile(now, file, -1))}>
                          {w.merge.up}
                        </Act>
                        <Act icon="later" className="upright" disabled={index === files.length - 1} aria-label={w.merge.moveDown(file.name)} onClick={() => change((now) => moveFile(now, file, 1))}>
                          {w.merge.down}
                        </Act>
                      </>
                    )}
                    {own.length > 1 && (
                      <Act icon="all" aria-label={w.merge.chooseEvery(file.name)} onClick={() => setChosen(new Set(own.map((i) => i.id)))}>
                        {w.merge.chooseFile}
                      </Act>
                    )}
                    <Act icon="trash" aria-label={w.ui.removeFile(file.name)} onClick={() => remove(new Set(own.map((i) => i.id)))}>
                      {w.ui.remove}
                    </Act>
                  </span>
                </li>
              )
            })}
          </ul>

          <div className="actions sticky-top" role="group" aria-label={w.merge.chosenPages}>
            <p className={chosen.size ? undefined : 'help'} role="status">
              {chosen.size ? (
                <strong>{w.merge.chosen(chosen.size)}</strong>
              ) : (
                <>
                  <span className="mouse-only">{w.merge.helpMouse}</span>
                  <span className="touch-only">{w.merge.helpTouch}</span>
                </>
              )}
            </p>
            <div className="acts packed">
              {chosen.size ? (
                <>
                  <Act icon="earlier" onClick={() => change((now) => shift(now, chosen, -1))}>
                    {w.merge.earlier}
                  </Act>
                  <Act icon="later" onClick={() => change((now) => shift(now, chosen, 1))}>
                    {w.merge.later}
                  </Act>
                  <Act icon="moveTo" aria-expanded={moving} onClick={() => setMoving(!moving)}>
                    {w.merge.moveTo}
                  </Act>
                  <Act icon="left" onClick={() => turn(-90)}>
                    {w.ui.turnLeft}
                  </Act>
                  <Act icon="right" onClick={() => turn(90)}>
                    {w.ui.turnRight}
                  </Act>
                  <Act icon="copy" onClick={copy}>
                    {w.merge.repeat}
                  </Act>
                  <Act icon="trash" red onClick={() => remove(chosen)}>
                    {w.ui.remove}
                  </Act>
                  <Act icon="close" onClick={() => setChosen(new Set())}>
                    {w.merge.done}
                  </Act>
                </>
              ) : (
                <>
                  <Act icon="all" onClick={() => setChosen(new Set(items.map((i) => i.id)))}>
                    {w.merge.chooseAll}
                  </Act>
                  <FileAct accept={ACCEPT_BOTH} onFiles={add}>
                    {adding ? w.merge.adding : w.ui.addFiles}
                  </FileAct>
                </>
              )}
              <Act icon="undo" disabled={!history.length} onClick={undo}>
                {w.ui.undo}
              </Act>
              <Act icon="eye" onClick={() => setViewing((items.find((i) => chosen.has(i.id)) ?? items[0]).id)}>
                {w.ui.preview}
              </Act>
            </div>
            {moving && chosen.size > 0 && (
              <form
                className="move-to"
                onSubmit={(e) => {
                  e.preventDefault()
                  const n = placeNumber
                  if (n < 1) return
                  change((now) => moveToPlace(now, chosen, n))
                  setPlace('')
                  setMoving(false)
                }}
              >
                <label className="field">
                  <span>{w.merge.place(items.length)}</span>
                  <input className="input" inputMode="numeric" autoComplete="off" autoFocus value={place} onChange={(e) => setPlace(e.target.value)} />
                </label>
                <button type="submit" className="main-button" disabled={!(placeNumber >= 1)}>
                  {w.merge.move}
                </button>
              </form>
            )}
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
                    aria-label={w.merge.item(index + 1, item.page, item.file.name, item.turn)}
                    {...bind(item.id)}
                  >
                    <Thumb file={item.file} page={item.page ?? 1} turn={item.turn} />
                    <span className="page-dot">{w.digits(index + 1)}</span>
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
              {drag.ids.length > 1 && <b>{w.digits(drag.ids.length)}</b>}
            </div>
          )}

          <SaveBar
            options={
              progress === null && (
                <>
                  {hasPictures && (
                    <Choices
                      legend={w.merge.photoPages}
                      inline
                      value={imageSize}
                      onChange={setImageSize}
                      options={[
                        { value: 'a4-margin', label: w.merge.margin },
                        { value: 'a4-full', label: w.merge.full },
                        { value: 'picture', label: w.merge.shape },
                      ]}
                    />
                  )}
                  <label className="field">
                    <span>{w.ui.fileName}</span>
                    <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
                  </label>
                </>
              )
            }
          >
            {progress !== null ? (
              <Progress label={w.merge.making} value={progress} />
            ) : (
              <button type="button" className="main-button" disabled={adding} onClick={save}>
                <Icon name="save" />
                {w.ui.savePages(items.length)}
              </button>
            )}
          </SaveBar>

          {shown && (
            <PageViewer
              file={shown.file}
              page={shown.page ?? 1}
              turn={shown.turn}
              sheet={shown.page === null ? imageSize : undefined}
              title={w.ui.pageOf(items.indexOf(shown) + 1, items.length)}
              onClose={() => setViewing(null)}
              place={[items.indexOf(shown) + 1, items.length]}
              onStep={(by) => setViewing(items[Math.min(items.length - 1, Math.max(0, items.indexOf(shown) + by))].id)}
            />
          )}
        </>
      )}
    </div>
  )
}
