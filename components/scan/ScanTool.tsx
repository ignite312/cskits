'use client'

import { useState } from 'react'
import { moveBefore } from '@/components/merge/order'
import { useSort } from '@/components/merge/useSort'
import { useSentFiles } from '@/components/shell/Handoff'
import { useWords } from '@/components/shell/Language'
import { Choices } from '@/components/ui/Choices'
import { Done, type Saved } from '@/components/ui/Done'
import { Progress, Trouble } from '@/components/ui/Feedback'
import { Act, Icon } from '@/components/ui/Icon'
import { PageDrop } from '@/components/ui/PageDrop'
import { SaveBar } from '@/components/ui/SaveBar'
import { Tiles } from '@/components/ui/Tiles'
import { Start, ToolHead } from '@/components/ui/ToolPage'
import { useLeaveWarning } from '@/hooks/useLeaveWarning'
import { downloadBlob } from '@/lib/download'
import { friendly } from '@/lib/errors'
import { ACCEPT_IMAGE, isImageFile, safeName } from '@/lib/files'
import type { Look } from '@/lib/image/scan'
import type { ImagePageSize } from '@/lib/pdf/build'
import { TOOLS } from '@/lib/tools'
import { AddPhotos, CameraAct, PhotoPage, type View } from './PhotoPage'
import { usePages } from './usePages'

/** Sharp enough to read on screen, and quick enough to follow a corner. */
const SEEN_EDGE = 1500
/** Enough for about 250 dots per inch on A4, which prints sharp. */
const SAVED_EDGE = 2900

const today = () => {
  const now = new Date()
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, '0')).join('-')
}

/** Phone photos of notes, pulled straight and cleaned, in one PDF. */
export function ScanTool() {
  const w = useWords()
  const words = w.scan
  const [view, setView] = useState<View>('result')
  const [look, setLook] = useState<Look>('colour')
  const [size, setSize] = useState<ImagePageSize>('a4-full')
  const [name, setName] = useState('')
  const [progress, setProgress] = useState<number | null>(null)
  const [saved, setSaved] = useState<Saved | null>(null)
  const work = usePages(look, SEEN_EDGE, progress !== null || saved !== null)
  const { pages, page, opening, scans } = work
  useLeaveWarning(pages.length > 0 && !saved)

  const add = (files: File[]) => {
    setSaved(null)
    setName((now) => now || `scan-${today()}`)
    void work.add(files)
  }
  useSentFiles('scan', add)

  const { drag, bind } = useSort({
    group: (id) => [id],
    onPress: work.choose,
    onDrop: ([id], over, side) =>
      work.change((now) => {
        const next = now.findIndex((p) => p.id === over)
        return moveBefore(now, new Set([id]), side === 'before' ? over : now[next + 1]?.id ?? null)
      }),
  })

  const restart = () => {
    work.restart()
    setSaved(null)
    setName('')
    setView('result')
  }

  const save = async () => {
    work.setProblems([])
    setProgress(0)
    try {
      const made: File[] = []
      for (const p of pages) {
        made.push(new File([(await scans.finish(p, SAVED_EDGE)).blob], p.file.name, { type: 'image/jpeg' }))
        setProgress((made.length / pages.length) * 0.95)
      }
      const { buildPdf } = await import('@/lib/pdf/build')
      const blob = await buildPdf(made.map((file) => ({ kind: 'image', file })), size)
      const result = { blob, name: `${safeName(name || 'scan')}.pdf` }
      downloadBlob(result.blob, result.name)
      setSaved(result)
    } catch (error) {
      work.setProblems([friendly(error)])
    } finally {
      setProgress(null)
    }
  }

  const broken = page && scans.seen.get(page.id)?.problem
  const trouble = [...work.problems, ...(broken ? [broken] : [])].map((said) => <Trouble key={said.join()} said={said} />)
  const dragged = drag && scans.seen.get(drag.ids[0])
  const looking = opening && words.reading(...opening)

  return (
    <div className="wrap tool">
      <PageDrop onFiles={add}>{w.ui.dropToAdd}</PageDrop>
      <ToolHead tool={TOOLS.scan}>{pages.length ? looking ?? w.ui.pages(pages.length) : w.tools.scan.line + w.stop}</ToolHead>

      {!page && (
        <Start
          drop={{ title: words.choose, hint: words.hint, accept: ACCEPT_IMAGE, busy: opening !== null, onFiles: add }}
          fits={isImageFile}
          problem={
            <>
              {trouble}
              {!opening && <CameraAct onFiles={add} />}
              {work.canUndo && (
                <Act icon="undo" onClick={work.undo}>
                  {w.ui.undo}
                </Act>
              )}
            </>
          }
          points={words.points}
        />
      )}

      {page && saved && (
        <Done
          saved={saved}
          next={[
            { tool: 'compress', label: w.done.smaller },
            { tool: 'stamp', label: w.done.stamp },
          ]}
          onBack={() => setSaved(null)}
          onRestart={restart}
        />
      )}

      {page && !saved && (
        <>
          <div className="two scan">
            <div className="stack">
              {trouble}
              <section aria-label={words.pages}>
                <ol className="pages small">
                  {pages.map((p, index) => {
                    const over = drag?.over?.id === p.id ? ` ${drag.over.side}` : ''
                    const url = scans.seen.get(p.id)?.url
                    return (
                      <li key={p.id} className={`page sort-item${over}${drag?.ids.includes(p.id) ? ' lifted' : ''}`}>
                        <button type="button" className="page-face" aria-pressed={p === page} aria-label={words.item(index + 1, pages.length, p.file.name)} {...bind(p.id)}>
                          {url && <img src={url} alt="" draggable={false} className={scans.isStale(p) ? 'stale' : undefined} />}
                          <span className="page-dot">{w.digits(index + 1)}</span>
                        </button>
                      </li>
                    )
                  })}
                </ol>
                {pages.length > 1 && <p className="help">{words.help}</p>}
                <AddPhotos onFiles={add} />
              </section>
              <Tiles
                legend={words.look}
                value={look}
                onChange={setLook}
                tiles={[
                  { value: 'colour', label: words.colour, note: words.colourNote },
                  { value: 'black', label: words.black, note: words.blackNote },
                  { value: 'photo', label: words.asPhoto, note: words.asPhotoNote },
                ]}
              />
            </div>
            <PhotoPage work={work} view={view} onView={setView}>
              {pages.length > 1 && (
                <>
                  <Act icon="earlier" disabled={work.at === 0} onClick={() => work.move(-1)}>
                    {w.merge.earlier}
                  </Act>
                  <Act icon="later" disabled={work.at === pages.length - 1} onClick={() => work.move(1)}>
                    {w.merge.later}
                  </Act>
                </>
              )}
            </PhotoPage>
          </div>

          {dragged?.url && drag && (
            <div className="ghost page-face" style={{ width: 110, height: 150, transform: `translate(${drag.x - 55}px, ${drag.y - 75}px)` }}>
              <img src={dragged.url} alt="" />
            </div>
          )}

          <SaveBar
            options={
              progress === null && (
                <>
                  <Choices
                    legend={words.size}
                    inline
                    value={size}
                    onChange={setSize}
                    options={[
                      { value: 'a4-full', label: words.fit },
                      { value: 'picture', label: words.own },
                    ]}
                  />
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
              <button type="button" className="main-button" disabled={opening !== null} onClick={save}>
                <Icon name="save" />
                {w.ui.savePages(pages.length)}
              </button>
            )}
          </SaveBar>
        </>
      )}
    </div>
  )
}
