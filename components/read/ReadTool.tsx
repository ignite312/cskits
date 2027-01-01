'use client'

import { useRef, useState } from 'react'
import { AddPhotos, CameraAct, PhotoPage, type View } from '@/components/scan/PhotoPage'
import { usePages } from '@/components/scan/usePages'
import { useSentFiles } from '@/components/shell/Handoff'
import { useWords } from '@/components/shell/Language'
import { Progress, Trouble } from '@/components/ui/Feedback'
import { Act, Icon } from '@/components/ui/Icon'
import { PageDrop } from '@/components/ui/PageDrop'
import { SaveBar } from '@/components/ui/SaveBar'
import { Start, ToolHead } from '@/components/ui/ToolPage'
import { useLeaveWarning } from '@/hooks/useLeaveWarning'
import { downloadBlob } from '@/lib/download'
import { ACCEPT_IMAGE, baseName, isImageFile } from '@/lib/files'
import { TOOLS } from '@/lib/tools'
import { useReadings } from './useReadings'

/** Letters were read best at this size. Larger only took longer. */
const EDGE = 1700
/** Under this the text was mostly nonsense on test photos, as with handwriting. */
const READABLE = 70
const MOST_DOUBTS = 20

/** Printed text out of photos and screenshots, to copy. */
export function ReadTool() {
  const w = useWords()
  const words = w.read
  const [view, setView] = useState<View>('result')
  const [told, setTold] = useState<{ of: string; line: (read: typeof words) => string } | null>(null)
  const box = useRef<HTMLTextAreaElement>(null)
  // Black on white reads far better than the photo itself: shadows and slant confuse the reader most.
  const work = usePages('black', EDGE, false)
  const { pages, page, at, opening, scans } = work
  const readings = useReadings(work, view === 'edges')
  const { progress } = readings

  const read = page && readings.reads.get(page.id)
  const all = pages.map((p) => readings.reads.get(p.id)?.text.trim()).filter(Boolean).join('\n\n')
  const done = told?.of === all
  useLeaveWarning(all.length > 0 && !done)

  const add = (files: File[]) => void work.add(files)
  useSentFiles('read', add)

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(all)
      setTold({ of: all, line: (read) => read.copied })
    } catch {
      box.current?.focus()
      box.current?.select()
      setTold({ of: all, line: (read) => read.byHand })
    }
  }
  const save = () => {
    const name = `${baseName(pages[0].file.name)}.txt`
    downloadBlob(new Blob([all], { type: 'text/plain;charset=utf-8' }), name)
    setTold({ of: all, line: (read) => read.saved(name) })
  }
  const find = (word: string) => {
    const start = read!.text.indexOf(word)
    box.current?.focus()
    box.current?.setSelectionRange(start, start + word.length)
  }

  const broken = page && scans.seen.get(page.id)?.problem
  const trouble = [...work.problems, ...(broken ? [broken] : []), ...(read?.problem ? [read.problem] : [])].map((said) => <Trouble key={said.join()} said={said} />)
  const doubts = (read?.doubts ?? []).filter((word) => read!.text.includes(word)).slice(0, MOST_DOUBTS)
  const looking = opening && w.scan.reading(...opening)
  const poor = read?.sure !== undefined && read.sure < READABLE

  return (
    <div className="wrap tool">
      <PageDrop onFiles={add}>{w.ui.dropToAdd}</PageDrop>
      <ToolHead tool={TOOLS.read}>{looking ?? w.tools.read.line + w.stop}</ToolHead>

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

      {page && (
        <>
          <div className="two scan">
            <div className="stack read">
              {trouble}
              {progress && (
                <Progress
                  label={progress.step === 'start' ? words.ready : words.reading(pages.findIndex((p) => p.id === progress.id) + 1, pages.length)}
                  value={progress.fraction}
                />
              )}
              {read && !read.problem && (
                <section>
                  <label className="field read-text">
                    <span>{pages.length > 1 ? `${words.text}, ${w.ui.pageOf(at + 1, pages.length)}` : words.text}</span>
                    <textarea ref={box} dir="auto" spellCheck={false} value={read.text} onChange={(e) => readings.type(page.id, e.target.value)} />
                  </label>
                  {readings.isOld(page.id) && <p className="help">{words.changed}</p>}
                  {!read.text && !read.typed && <p className="help">{words.none}</p>}
                  {read.text && poor && <p className="help">{words.hard}</p>}
                </section>
              )}
              <div className="acts">
                {read?.text && (
                  <Act icon="text" onClick={() => readings.join(page.id)}>
                    {read.apart === undefined ? words.join : words.split}
                  </Act>
                )}
                {read && (
                  <Act icon="reset" disabled={progress !== null} onClick={() => readings.again(page.id)}>
                    {words.again}
                  </Act>
                )}
              </div>
              {read?.text && !poor && (
                <section aria-label={words.check}>
                  {doubts.length > 0 && (
                    <>
                      <h2>{words.check}</h2>
                      <p className="help">{words.checkHelp}</p>
                      <ul className="doubts">
                        {doubts.map((word) => (
                          <li key={word}>
                            <button type="button" onClick={() => find(word)}>
                              {word}
                            </button>
                          </li>
                        ))}
                      </ul>
                    </>
                  )}
                  <p className="help">{words.numbers}</p>
                </section>
              )}
              <AddPhotos onFiles={add} />
            </div>
            <PhotoPage work={work} view={view} onView={setView} />
          </div>

          <SaveBar>
            <p className="grow" role="status">
              {done && told.line(words)}
            </p>
            <Act icon="save" disabled={!all || !readings.ready} onClick={save}>
              {words.save}
            </Act>
            <button type="button" className="main-button" disabled={!all || !readings.ready} onClick={copy}>
              <Icon name="copy" />
              {pages.length > 1 ? words.copyAll : words.copy}
            </button>
          </SaveBar>
        </>
      )}
    </div>
  )
}
