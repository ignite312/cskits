'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useWords } from '@/components/shell/Language'
import { Done, type Saved } from '@/components/ui/Done'
import { FileAct } from '@/components/ui/DropCircle'
import { Problem } from '@/components/ui/Feedback'
import { Act, Icon } from '@/components/ui/Icon'
import { PageDrop } from '@/components/ui/PageDrop'
import { SaveBar } from '@/components/ui/SaveBar'
import { TabPanel, Tabs } from '@/components/ui/Tabs'
import { Start, ToolHead } from '@/components/ui/ToolPage'
import { useLeaveWarning } from '@/hooks/useLeaveWarning'
import { downloadBlob } from '@/lib/download'
import { friendly } from '@/lib/errors'
import { safeName } from '@/lib/files'
import { readNumber } from '@/lib/image/sizing'
import type { Issue } from '@/lib/notebook/layout'
import { editNode, findNode, LOOK, mergeNodes, newEntry, newSection, printedOf, rowsOf, sortNodes, type Look, type Node, type Notebook } from '@/lib/notebook/model'
import { writeProject } from '@/lib/notebook/project'
import { fromChooser, readDrop, readFiles, type Dropped, type Read } from '@/lib/notebook/read'
import { TOOLS } from '@/lib/tools'
import { tell, type Said } from '@/lib/words'
import { EntryEditor, type Edited, type Editing } from './EntryEditor'
import { example } from './example'
import { LookPanel } from './LookPanel'
import { Preview } from './Preview'
import { Tree } from './Tree'
import { useMade } from './useMade'

const EMPTY: Notebook = { team: '', school: '', members: '', look: LOOK, items: [] }
const NO_PAGES: Record<string, number> = {}
const NO_ISSUES: Record<string, Issue[]> = {}
const STEPS_BACK = 60

/** With `whole`, going back also brings back the names and the look, because a project was opened over them. */
type Past = { book: Notebook; whole?: boolean }
type News = { added: number; updated: number; project: boolean; skipped: Read['skipped'] }

export function NotebookTool() {
  const w = useWords()
  const t = w.notebook
  const [book, setBook] = useState<Notebook | null>(null)
  const [past, setPast] = useState<Past[]>([])
  /** The notebook as it was last saved, so closing the tab only asks when something would be lost. */
  const [kept, setKept] = useState<Notebook | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const [page, setPage] = useState(1)
  const [tab, setTab] = useState<'code' | 'look'>('code')
  const [limit, setLimit] = useState(() => w.digits(25))
  const [editing, setEditing] = useState<Editing | null>(null)
  const [opening, setOpening] = useState(false)
  const [news, setNews] = useState<News | null>(null)
  const [fitting, setFitting] = useState<'busy' | 'none' | number | null>(null)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState<Saved | null>(null)
  const [problem, setProblem] = useState<Said | null>(null)
  const { ready, problem: makeProblem, fit } = useMade(book)
  const fresh = ready?.book === book
  useLeaveWarning(Boolean(book) && book !== kept)

  const latest = useRef(book)
  latest.current = book

  /** Sections and entries can be put back with Undo. Settings can simply be set back. */
  const change = useCallback((items: Node[]) => {
    const now = latest.current ?? EMPTY
    if (items === now.items) return
    setPast((was) => [...was.slice(1 - STEPS_BACK), { book: now }])
    setBook({ ...now, items })
    setFitting(null)
  }, [])

  const undo = () => {
    const last = past[past.length - 1]
    if (!last || !book) return
    setPast(past.slice(0, -1))
    setBook(last.whole ? last.book : { ...book, items: last.book.items })
    setFitting(null)
    setNews(null)
  }

  const add = async (found: Dropped[] | Promise<Dropped[]>) => {
    setOpening(true)
    setProblem(null)
    setNews(null)
    try {
      const read = await readFiles(await found)
      if (read.problems.length) setProblem(read.problems[0])
      const now = read.project ?? latest.current ?? EMPTY
      const { items, added, updated } = mergeNodes(now.items, read.items)
      const used = Boolean(read.project) || added > 0 || updated > 0
      if (!used && !latest.current) {
        if (!read.problems.length) setProblem(['noCode'])
        return
      }
      if (used) {
        const before = latest.current
        if (before) setPast((was) => [...was.slice(1 - STEPS_BACK), { book: before, whole: Boolean(read.project) }])
        const next = { ...now, items }
        setBook(next)
        if (read.project || !before) setKept(next)
        setSaved(null)
        setFitting(null)
      }
      if (read.project) setPage(1)
      setNews({ added, updated, project: Boolean(read.project), skipped: read.skipped })
    } catch (error) {
      setProblem(friendly(error))
    } finally {
      setOpening(false)
    }
  }

  // A dropped folder can only be looked into while the drop is happening, so catch it before anything else does.
  const dropped = useRef<Promise<Dropped[]> | null>(null)
  useEffect(() => {
    const look = (e: DragEvent) => {
      dropped.current = e.dataTransfer?.types.includes('Files') ? readDrop(e.dataTransfer) : null
      setTimeout(() => (dropped.current = null))
    }
    window.addEventListener('drop', look, true)
    return () => window.removeEventListener('drop', look, true)
  }, [])
  const open = (files: File[]) => void add(dropped.current ?? fromChooser(files))

  const pageOf = ready?.pageOf ?? NO_PAGES
  const select = useCallback(
    (id: string | null) => {
      setSelected(id)
      if (id && pageOf[id]) setPage(pageOf[id])
    },
    [pageOf]
  )

  const edited = ({ name, ext, text }: Edited) => {
    const items = book?.items ?? []
    const was = editing
    setEditing(null)
    if (was === null) return
    if (typeof was !== 'string') return change(editNode(items, was.id, { name, ...(text !== undefined && { text }), ...(ext && { ext }) }))
    const node = was === 'entry' ? newEntry(name || t.untitled, ext ?? 'cpp', text ?? '') : newSection(name)
    // Into the section that is open now, or the one that holds the open entry.
    const row = selected ? rowsOf(items).find((r) => r.node.id === selected) : undefined
    const home = row?.node.kind === 'section' ? row.node : row?.parent
    change(home && was === 'entry' ? editNode(items, home.id, { items: [...home.items, node] }) : [...items, node])
    setSelected(node.id)
  }

  const look = (next: Partial<Look>) => {
    setFitting(null)
    setBook((now) => now && { ...now, look: { ...now.look, ...next } })
  }

  const most = Math.floor(readNumber(limit))
  const over = fresh && ready && most > 0 && ready.pages > most
  const makeFit = async () => {
    const now = book
    setFitting('busy')
    try {
      const size = await fit(most)
      if (latest.current !== now) return setFitting(null)
      if (size === null) return setFitting('none')
      look({ size })
      setFitting(size)
    } catch (error) {
      setFitting(null)
      setProblem(friendly(error))
    }
  }

  const stem = safeName(book?.team.trim() ? `${book.team.trim()} notebook` : 'notebook')
  const saveProject = () => {
    if (!book) return
    downloadBlob(new Blob([writeProject(book)], { type: 'application/json' }), `${stem}.json`)
    setKept(book)
  }

  // Pressing Save a moment after a change waits for the pages that hold that change.
  useEffect(() => {
    if (!saving || !(fresh || makeProblem)) return
    setSaving(false)
    if (!fresh || !ready) return
    downloadBlob(ready.file, `${stem}.pdf`)
    setSaved({ blob: ready.file, name: `${stem}.pdf` })
    // Nothing was arranged by hand, so the folder and the PDF are all there is.
    if (!past.length) setKept(ready.book)
  }, [saving, fresh, ready, makeProblem, stem, past])

  const count = book ? printedOf(book.items).length : 0
  const shownProblem = problem ?? makeProblem

  return (
    <div className="wrap tool">
      <PageDrop onFiles={open}>{w.ui.dropToOpen}</PageDrop>
      <ToolHead tool={TOOLS.notebook}>{t.lead}</ToolHead>

      {!book && (
        <>
          <Start drop={{ title: t.choose, hint: t.hint, accept: '', busy: opening, onFiles: open }} fits={() => false} problem={<Problem>{shownProblem && tell(w, shownProblem)}</Problem>} points={t.points} />
          <div className="acts ways">
            <FolderAct onFiles={open}>{t.folder}</FolderAct>
            <Act icon="edit" onClick={() => setEditing('entry')}>
              {t.paste}
            </Act>
            <Act
              icon="eye"
              onClick={() => {
                const next = example()
                setBook(next)
                setKept(next)
                setProblem(null)
              }}
            >
              {t.example}
            </Act>
          </div>
        </>
      )}

      {book && saved && (
        <Done
          saved={saved}
          next={[{ tool: 'merge', label: w.done.addMore }]}
          onBack={() => setSaved(null)}
          onRestart={() => {
            if (book !== kept && !window.confirm(t.sure)) return
            setBook(null)
            setKept(null)
            setPast([])
            setSelected(null)
            setNews(null)
            setSaved(null)
            setPage(1)
          }}
        />
      )}

      {book && !saved && (
        <>
          <div className={tab === 'look' ? 'maker looking' : 'maker'}>
            <div className="stage-side">
              <Preview ready={ready} look={book.look} stale={!fresh} page={page} onPage={setPage} />
            </div>
            <div className="panel">
              <div className="maker-names">
                <label className="field">
                  <span>{t.team}</span>
                  <input className="input" value={book.team} autoComplete="off" onChange={(e) => setBook({ ...book, team: e.target.value })} />
                </label>
                <label className="field">
                  <span>{t.school}</span>
                  <input className="input" value={book.school} autoComplete="off" onChange={(e) => setBook({ ...book, school: e.target.value })} />
                </label>
              </div>
              <Problem>{shownProblem && tell(w, shownProblem)}</Problem>
              {news && <Newsline news={news} />}
              <Tabs
                id="notebook"
                label={t.parts}
                value={tab}
                onChange={setTab}
                tabs={[
                  { value: 'code', label: t.code, icon: 'notebook' },
                  { value: 'look', label: t.look, icon: 'options' },
                ]}
              />
              <TabPanel id="notebook" value="code" open={tab === 'code'}>
                <div className="acts maker-tools">
                  <FileAct accept="" onFiles={open}>
                    {t.addFiles}
                  </FileAct>
                  <FolderAct onFiles={open}>{t.addFolder}</FolderAct>
                  <Act icon="edit" onClick={() => setEditing('entry')}>
                    {t.paste}
                  </Act>
                  <Act icon="add" onClick={() => setEditing('section')}>
                    {t.newSection}
                  </Act>
                  <Act icon="down" disabled={book.items.length < 1} onClick={() => change(sortNodes(book.items))}>
                    {t.sort}
                  </Act>
                  <Act icon="undo" disabled={!past.length} onClick={undo}>
                    {w.ui.undo}
                  </Act>
                </div>
                <p className="help">{count ? t.drag : t.empty}</p>
                <Tree items={book.items} selected={selected} pageOf={pageOf} issues={ready?.issues ?? NO_ISSUES} onSelect={select} onChange={change} onEdit={setEditing} />
              </TabPanel>
              <TabPanel id="notebook" value="look" open={tab === 'look'}>
                <LookPanel
                  book={book}
                  limit={limit}
                  onLook={look}
                  onMembers={(members) => setBook({ ...book, members })}
                  onLimit={(next) => {
                    setLimit(next)
                    setFitting(null)
                  }}
                />
              </TabPanel>
            </div>
          </div>

          <SaveBar>
            <div className="grow maker-count">
              <p role="status">
                {!count ? t.empty : ready ? over ? <strong className="over">{t.over(ready.pages, most)}</strong> : <><strong>{w.ui.pages(ready.pages)}</strong>, {t.entries(count)}</> : t.making}
              </p>
              {over && fitting !== 'none' && (
                <Act icon="size" disabled={fitting === 'busy'} onClick={makeFit}>
                  {t.fit}
                </Act>
              )}
              {over && fitting === 'none' && <p className="help">{t.noFit}</p>}
              {typeof fitting === 'number' && <p className="help">{t.fitted(fitting)}</p>}
            </div>
            <Act icon="file" title={t.saveProjectHelp} onClick={saveProject}>
              {t.saveProject}
            </Act>
            <button type="button" className="main-button" disabled={!count || saving} onClick={() => setSaving(true)}>
              <Icon name="save" />
              {t.save}
            </button>
          </SaveBar>
        </>
      )}

      {editing && (
        <EntryEditor
          key={typeof editing === 'string' ? editing : editing.id}
          editing={typeof editing === 'string' ? editing : (book && findNode(book.items, editing.id)) || editing}
          onClose={() => setEditing(null)}
          onDone={edited}
        />
      )}
    </div>
  )
}

/** What the last files brought in, and what was left out and why. */
function Newsline({ news }: { news: News }) {
  const { notebook: t } = useWords()
  const reasons = [...new Set(news.skipped.map((file) => file.why))]
  return (
    <div className="maker-news">
      <p role="status">{news.project ? t.replaced : t.added(news.added, news.updated)}</p>
      {news.skipped.length > 0 && (
        <details>
          <summary>{t.skipped(news.skipped.length)}</summary>
          {reasons.map((why) => {
            const files = news.skipped.filter((file) => file.why === why)
            return (
              <p key={why} className="help">
                <strong>{t.why[why]}:</strong> {files.slice(0, 30).map((file) => file.path).join(', ')}
                {files.length > 30 && ` ${t.andMore(files.length - 30)}`}
              </p>
            )
          })}
        </details>
      )}
    </div>
  )
}

/** Opens the folder chooser, where the browser has one. */
function FolderAct({ children, onFiles }: { children: string; onFiles: (files: File[]) => void }) {
  const input = useRef<HTMLInputElement>(null)
  const [can, setCan] = useState(false)
  useEffect(() => setCan('webkitdirectory' in document.createElement('input')), [])
  if (!can) return null
  return (
    <>
      <Act icon="folder" onClick={() => input.current?.click()}>
        {children}
      </Act>
      <input
        ref={(element) => {
          input.current = element
          element?.setAttribute('webkitdirectory', '')
        }}
        type="file"
        className="hidden"
        tabIndex={-1}
        aria-hidden="true"
        aria-label={children}
        multiple
        onChange={(e) => {
          const files = [...(e.target.files ?? [])]
          e.target.value = ''
          if (files.length) onFiles(files)
        }}
      />
    </>
  )
}
