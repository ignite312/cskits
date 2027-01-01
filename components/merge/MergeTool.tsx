'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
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
import { useLeaveWarning } from '@/hooks/useLeaveWarning'
import { downloadBlob } from '@/lib/download'
import { friendly } from '@/lib/errors'
import { ACCEPT_BOTH, baseName, isPdfFile, isPdfOrImage, plural, safeName } from '@/lib/files'
import type { ImagePageSize } from '@/lib/pdf/build'
import { openPdf } from '@/lib/pdf/engine'
import { forgetFiles } from '@/lib/thumbs'
import { TOOLS } from '@/lib/tools'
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
  const [moving, setMoving] = useState(false)
  const [adding, setAdding] = useState(false)
  const [progress, setProgress] = useState<number | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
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
    const problems: string[] = []
    const fresh: Item[] = []
    setAdding(true)
    setSaved(null)
    for (const file of files) {
      if (!isPdfOrImage(file)) {
        problems.push(`${file.name} is not a PDF or a photo.`)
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
        problems.push(friendly(error))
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
      setProblem(friendly(error))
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
      <ToolHead tool={TOOLS.merge}>{items.length ? `${plural(items.length, 'page')} from ${plural(files.length, 'file')}` : `${TOOLS.merge.line}.`}</ToolHead>

      {!items.length && (
        <>
          <Start
            drop={{ title: 'Choose files', hint: 'PDFs and photos together. Or drop them here.', accept: ACCEPT_BOTH, busy: adding, onFiles: add }}
            fits={isPdfOrImage}
            problem={<Problem>{problem}</Problem>}
            points={[
              ['Drag pages', 'into the order you want. On a phone, hold a page first.'],
              ['Turn, repeat or remove', 'any page, and undo if you change your mind.'],
              ['Photos become pages', 'without losing quality, on A4 or at their own shape.'],
            ]}
          />
          {history.length > 0 && (
            <Act icon="undo" onClick={undo}>
              Undo
            </Act>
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
                    {file.name} <small>{own[0].page === null ? (own.length > 1 ? plural(own.length, 'page') : 'photo') : plural(own.length, 'page')}</small>
                  </span>
                  <span className="acts packed">
                    {files.length > 1 && (
                      <>
                        <Act icon="earlier" className="upright" disabled={index === 0} aria-label={`Move ${file.name} up`} onClick={() => change((now) => moveFile(now, file, -1))}>
                          Up
                        </Act>
                        <Act icon="later" className="upright" disabled={index === files.length - 1} aria-label={`Move ${file.name} down`} onClick={() => change((now) => moveFile(now, file, 1))}>
                          Down
                        </Act>
                      </>
                    )}
                    {own.length > 1 && (
                      <Act icon="all" aria-label={`Choose every page of ${file.name}`} onClick={() => setChosen(new Set(own.map((i) => i.id)))}>
                        Choose
                      </Act>
                    )}
                    <Act icon="trash" aria-label={`Remove ${file.name}`} onClick={() => remove(new Set(own.map((i) => i.id)))}>
                      Remove
                    </Act>
                  </span>
                </li>
              )
            })}
          </ul>

          <div className="actions sticky-top" role="group" aria-label="Chosen pages">
            <p className={chosen.size ? undefined : 'help'} role="status">
              {chosen.size ? (
                <strong>{plural(chosen.size, 'page')} chosen</strong>
              ) : (
                <>
                  <span className="mouse-only">Drag a page to move it. Press pages to choose them.</span>
                  <span className="touch-only">Hold a page to drag it. Press pages to choose them.</span>
                </>
              )}
            </p>
            <div className="acts packed">
              {chosen.size ? (
                <>
                  <Act icon="earlier" onClick={() => change((now) => shift(now, chosen, -1))}>
                    Earlier
                  </Act>
                  <Act icon="later" onClick={() => change((now) => shift(now, chosen, 1))}>
                    Later
                  </Act>
                  <Act icon="moveTo" aria-expanded={moving} onClick={() => setMoving(!moving)}>
                    Move to
                  </Act>
                  <Act icon="left" onClick={() => turn(-90)}>
                    Turn left
                  </Act>
                  <Act icon="right" onClick={() => turn(90)}>
                    Turn right
                  </Act>
                  <Act icon="copy" onClick={copy}>
                    Repeat
                  </Act>
                  <Act icon="trash" red onClick={() => remove(chosen)}>
                    Remove
                  </Act>
                  <Act icon="close" onClick={() => setChosen(new Set())}>
                    Done
                  </Act>
                </>
              ) : (
                <>
                  <Act icon="all" onClick={() => setChosen(new Set(items.map((i) => i.id)))}>
                    Choose all
                  </Act>
                  <FileAct accept={ACCEPT_BOTH} onFiles={add}>
                    {adding ? 'Adding files' : 'Add files'}
                  </FileAct>
                </>
              )}
              <Act icon="undo" disabled={!history.length} onClick={undo}>
                Undo
              </Act>
              <Act icon="eye" onClick={() => setViewing((items.find((i) => chosen.has(i.id)) ?? items[0]).id)}>
                Preview
              </Act>
            </div>
            {moving && chosen.size > 0 && (
              <form
                className="move-to"
                onSubmit={(e) => {
                  e.preventDefault()
                  const n = Number(place)
                  if (n < 1) return
                  change((now) => moveToPlace(now, chosen, n))
                  setPlace('')
                  setMoving(false)
                }}
              >
                <label className="field">
                  <span>Place in the new PDF, 1 to {items.length}</span>
                  <input className="input" type="number" min={1} max={items.length} inputMode="numeric" autoFocus value={place} onChange={(e) => setPlace(e.target.value)} />
                </label>
                <button type="submit" className="main-button" disabled={!(Number(place) >= 1)}>
                  Move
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

          <SaveBar
            options={
              progress === null && (
                <>
                  {hasPictures && (
                    <Choices
                      legend="Photo pages"
                      inline
                      value={imageSize}
                      onChange={setImageSize}
                      options={[
                        { value: 'a4-margin', label: 'A4 with a margin' },
                        { value: 'a4-full', label: 'Full A4' },
                        { value: 'picture', label: 'Shape of the photo' },
                      ]}
                    />
                  )}
                  <label className="field">
                    <span>File name</span>
                    <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
                  </label>
                </>
              )
            }
          >
            {progress !== null ? (
              <Progress label="Making your PDF" value={progress} />
            ) : (
              <button type="button" className="main-button" disabled={adding} onClick={save}>
                <Icon name="save" />
                Save {plural(items.length, 'page')}
              </button>
            )}
          </SaveBar>

          {shown && (
            <PageViewer
              file={shown.file}
              page={shown.page ?? 1}
              turn={shown.turn}
              sheet={shown.page === null ? imageSize : undefined}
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
