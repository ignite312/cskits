'use client'

import { useEffect, useRef, useState } from 'react'
import { useOpenTool, useRecentFiles, useSentFiles } from '@/components/shell/Handoff'
import { FileAct } from '@/components/ui/DropCircle'
import { Problem, Progress } from '@/components/ui/Feedback'
import { Act, Icon } from '@/components/ui/Icon'
import { PageDrop } from '@/components/ui/PageDrop'
import { SaveBar } from '@/components/ui/SaveBar'
import { Tiles } from '@/components/ui/Tiles'
import { Start, ToolHead } from '@/components/ui/ToolPage'
import { downloadBlob } from '@/lib/download'
import { friendly } from '@/lib/errors'
import { ACCEPT_BOTH, ACCEPT_IMAGE, ACCEPT_PDF, formatBytes, isPdfFile, isPdfOrImage, percentSmaller, plural } from '@/lib/files'
import type { Level, Shrunk } from '@/lib/shrink'
import { Shrinker } from '@/lib/shrinkClient'
import { TOOLS } from '@/lib/tools'
import { zipFiles } from '@/lib/zip'
import { BeforeAfter, BeforeAfterDialog } from './BeforeAfter'

type LevelName = 'exact' | 'clear' | 'small' | 'target'
type Row = { id: number; file: File; asJpg: boolean; state: 'waiting' | 'working' | 'done' | 'failed'; result?: Shrunk; problem?: string; key: string }

const LIMITS: [string, number][] = [
  ['100 KB', 100_000],
  ['200 KB', 200_000],
  ['500 KB', 500_000],
  ['1 MB', 1_000_000],
  ['2 MB', 2_000_000],
  ['5 MB', 5_000_000],
]

let serial = 0

/** One screen behind two doors: "Make a PDF smaller" and "Make photos smaller". Either takes both kinds. */
export function CompressTool({ door = 'compress' }: { door?: 'compress' | 'shrink' }) {
  const tool = TOOLS[door]
  const [rows, setRows] = useState<Row[]>([])
  const [level, setLevel] = useState<LevelName>('clear')
  const [amount, setAmount] = useState('200')
  const [unit, setUnit] = useState<'KB' | 'MB'>('KB')
  const [progress, setProgress] = useState(0)
  const [problem, setProblem] = useState<string | null>(null)
  const [looking, setLooking] = useState<number | null>(null)
  const [page, setPage] = useState(1)
  const [big, setBig] = useState(false)
  const shrinker = useRef<Shrinker | null>(null)
  const open = useOpenTool()
  const { remember } = useRecentFiles()

  const limit = Math.round(Number(amount.replace(',', '.')) * (unit === 'KB' ? 1000 : 1_000_000))
  const limitOk = level !== 'target' || limit >= 5000
  const key = level === 'target' ? `target:${limit}` : level

  const add = (files: File[]) => {
    const usable = files.filter(isPdfOrImage)
    setProblem(usable.length < files.length ? `${plural(files.length - usable.length, 'file')} left out, because only PDFs and photos work here.` : null)
    if (usable.length) remember(usable)
    setRows((now) => [...now, ...usable.map((file): Row => ({ id: ++serial, file, asJpg: false, state: 'waiting', key: '' }))])
  }
  useSentFiles(door, add)
  useEffect(() => () => shrinker.current?.stop(), [])

  // Work through the list one file at a time. A changed setting makes finished rows out of date.
  const [settledKey, setSettledKey] = useState(key)
  useEffect(() => {
    const timer = setTimeout(() => setSettledKey(key), level === 'target' ? 600 : 0)
    return () => clearTimeout(timer)
  }, [key, level])

  const next = limitOk ? rows.find((r) => r.key !== `${settledKey}:${r.asJpg}`) : undefined
  const nextId = next?.id
  const nextKey = next && `${settledKey}:${next.asJpg}`
  useEffect(() => {
    if (!next || !nextKey) return
    let gone = false
    let ended = false
    shrinker.current ??= new Shrinker()
    const engine = shrinker.current
    const ask: Level = settledKey.startsWith('target:') ? { target: Number(settledKey.slice(7)) } : (settledKey as 'exact' | 'clear' | 'small')
    setProgress(0)
    setRows((now) => now.map((r) => (r.id === next.id ? { ...r, state: 'working' } : r)))
    const finish = (change: Partial<Row>) => {
      ended = true
      if (!gone) setRows((now) => now.map((r) => (r.id === next.id ? { ...r, ...change, key: nextKey } : r)))
    }
    engine
      .run(next.file, ask, next.asJpg, (f) => !gone && setProgress(f))
      .then(
        (result) => finish({ state: 'done', result, problem: undefined }),
        (error: unknown) => finish({ state: 'failed', problem: friendly(error), result: undefined })
      )
    return () => {
      gone = true
      // Drop work nobody is waiting for any more.
      if (!ended) engine.stop()
    }
    // The row object changes while it is being worked on, so only its identity matters here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nextId, nextKey])

  const done = rows.filter((r) => r.state === 'done' && r.result && r.key === `${settledKey}:${r.asJpg}`)
  const ready = done.length > 0 && !next && key === settledKey
  const before = done.reduce((sum, r) => sum + r.file.size, 0)
  const after = done.reduce((sum, r) => sum + r.result!.blob.size, 0)
  const shown = rows.find((r) => r.id === looking && r.result) ?? rows.find((r) => r.result)
  const look = (id: number) => {
    setLooking(id)
    setPage(1)
  }
  const preview = shown?.result && {
    before: shown.file,
    after: shown.result.blob,
    stale: shown.key !== `${key}:${shown.asJpg}`,
    page,
    onPage: setPage,
  }
  const mixed = rows.some((r) => isPdfFile(r.file) !== (door === 'compress'))

  const saveAll = async () => {
    if (done.length === 1) return downloadBlob(done[0].result!.blob, done[0].result!.name)
    downloadBlob(await zipFiles(done.map((r) => ({ name: r.result!.name, blob: r.result!.blob }))), 'smaller-files.zip')
  }

  return (
    <div className="wrap tool">
      <PageDrop onFiles={add}>Drop to add</PageDrop>
      <ToolHead tool={tool} title={mixed ? 'Make files smaller' : tool.name}>
        {rows.length ? 'Check the preview, then save. A file never comes back bigger.' : `${tool.line}.`}
      </ToolHead>

      {!rows.length ? (
        <Start
          drop={{
            title: door === 'compress' ? 'Choose PDFs' : 'Choose photos',
            hint: 'Several at once is fine. You can drop them here.',
            accept: door === 'compress' ? ACCEPT_PDF : ACCEPT_IMAGE,
            onFiles: add,
          }}
          fits={(file) => isPdfOrImage(file) && isPdfFile(file) === (door === 'compress')}
          problem={<Problem>{problem}</Problem>}
          points={[
            ['Looks the same', 'saves pictures again at print quality. Most people can’t tell.'],
            ['Under a size', 'keeps the best quality that fits the limit you type.'],
            ['Before and after', 'side by side, so you can check it before you save.'],
          ]}
        />
      ) : (
        <>
          <div className="two">
            <div className="stack">
              <Tiles
                legend="How small?"
                value={level}
                onChange={setLevel}
                tiles={[
                  { value: 'clear', label: 'Looks the same', note: 'Best for most files' },
                  { value: 'target', label: 'Under a size', note: 'For forms with a limit' },
                  { value: 'exact', label: 'No quality loss', note: 'Often a little smaller' },
                  { value: 'small', label: 'Smallest', note: 'Softer in print' },
                ]}
              />
              {level === 'target' && (
                <div className="stack tight">
                  <div className="pair narrow">
                    <label className="field">
                      <span>Each file no bigger than</span>
                      <input className="input" inputMode="decimal" value={amount} aria-invalid={!limitOk} onChange={(e) => setAmount(e.target.value)} />
                    </label>
                    <label className="field">
                      <span>Unit</span>
                      <select className="input" value={unit} onChange={(e) => setUnit(e.target.value as 'KB' | 'MB')}>
                        <option>KB</option>
                        <option>MB</option>
                      </select>
                    </label>
                  </div>
                  {!limitOk && <Problem>Type a size of at least 5 KB.</Problem>}
                  <div className="chips" role="group" aria-label="Common limits">
                    {LIMITS.map(([label, bytes]) => (
                      <button
                        key={label}
                        type="button"
                        className="chip"
                        aria-pressed={limit === bytes}
                        onClick={() => {
                          setUnit(bytes < 1_000_000 ? 'KB' : 'MB')
                          setAmount(String(bytes < 1_000_000 ? bytes / 1000 : bytes / 1_000_000))
                        }}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <Problem>{problem}</Problem>
              <ul className="shrink-list">
                {rows.map((row) => {
                  const fresh = row.key === `${settledKey}:${row.asJpg}` && key === settledKey
                  const working = row.id === nextId && limitOk
                  const saved = row.result ? percentSmaller(row.file.size, row.result.blob.size) : 0
                  const on = rows.length > 1 && row.id === shown?.id
                  return (
                    <li key={row.id} className={on ? 'on' : undefined}>
                      <div>
                        <p className="name">{row.file.name}</p>
                        {working ? (
                          <Progress label="Making it smaller" value={progress} />
                        ) : !fresh ? (
                          <p className="help">{formatBytes(row.file.size)}, waiting</p>
                        ) : row.state === 'failed' ? (
                          <Problem>{row.problem}</Problem>
                        ) : (
                          row.result && (
                            <>
                              <p className="help">
                                {row.result.blob.size < row.file.size || row.result.name !== row.file.name
                                  ? `${formatBytes(row.file.size)} before, ${formatBytes(row.result.blob.size)} now`
                                  : `${formatBytes(row.file.size)}. ${level === 'target' && row.result.reached ? 'Already under your limit.' : 'Already as small as this setting can make it.'}`}
                              </p>
                              {row.result.reached === false && <p className="problem">This is the smallest it can go. It is still over your limit.</p>}
                              {row.result.notes.map((note) => (
                                <p key={note} className="help">
                                  {note}
                                </p>
                              ))}
                            </>
                          )
                        )}
                      </div>
                      {fresh && !working && saved > 0 && (
                        <p className="saved" aria-label={`${saved} percent smaller`}>
                          −{saved}%
                        </p>
                      )}
                      <div className="acts packed">
                        {rows.length > 1 && row.result && (
                          <Act icon="eye" aria-pressed={on} aria-label={`Preview ${row.file.name}`} onClick={() => look(row.id)}>
                            Preview
                          </Act>
                        )}
                        {/* One file has its own big Save button below, so a second one here would only confuse. */}
                        {rows.length > 1 && fresh && row.result && (
                          <Act icon="save" aria-label={`Save ${row.result.name}`} onClick={() => downloadBlob(row.result!.blob, row.result!.name)}>
                            Save
                          </Act>
                        )}
                        {fresh && row.result && (row.result.betterAsJpg || row.asJpg) && (
                          <Act icon="swap" onClick={() => setRows((now) => now.map((r) => (r.id === row.id ? { ...r, asJpg: !r.asJpg } : r)))}>
                            {row.asJpg ? 'Keep it as PNG' : 'Much smaller as JPG'}
                          </Act>
                        )}
                        <Act icon="trash" aria-label={`Remove ${row.file.name}`} onClick={() => setRows((now) => now.filter((r) => r.id !== row.id))}>
                          Remove
                        </Act>
                      </div>
                    </li>
                  )
                })}
              </ul>
              <FileAct accept={ACCEPT_BOTH} onFiles={add}>
                Add files
              </FileAct>
            </div>

            <section className="preview-side" aria-label="Preview">
              {preview && !big ? (
                <BeforeAfter key={shown.id} {...preview} onBig={() => setBig(true)} />
              ) : (
                <div className="preview-frame">
                  <p className="help">{big ? 'Open on the whole screen' : next ? 'The preview shows here in a moment' : 'There is nothing to show yet'}</p>
                </div>
              )}
            </section>
          </div>

          <SaveBar>
            <p className="grow" role="status">
              {ready
                ? after < before
                  ? `${formatBytes(before)} before, ${formatBytes(after)} now.`
                  : 'Nothing could be saved with this setting.'
                : limitOk && next
                  ? `Working on ${plural(rows.length, 'file')}`
                  : ''}
            </p>
            {ready && done.length === 1 && (
              <Act
                icon={isPdfFile(done[0].file) ? 'extract' : 'merge'}
                onClick={() => {
                  const r = done[0].result!
                  open(isPdfFile(done[0].file) ? 'extract' : 'merge', [new File([r.blob], r.name, { type: r.blob.type })])
                }}
              >
                {isPdfFile(done[0].file) ? 'Pick pages from it' : 'Turn it into a PDF'}
              </Act>
            )}
            <button type="button" className="main-button" disabled={!ready} onClick={saveAll}>
              <Icon name="save" />
              {done.length > 1 ? `Save ${done.length} files as a zip` : 'Save the file'}
            </button>
          </SaveBar>
        </>
      )}
      {preview && big && <BeforeAfterDialog {...preview} name={shown.file.name} onClose={() => setBig(false)} />}
    </div>
  )
}
