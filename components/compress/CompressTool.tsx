'use client'

import { useEffect, useRef, useState } from 'react'
import { useOpenTool, useSentFiles } from '@/components/shell/Handoff'
import { Choices } from '@/components/ui/Choices'
import { FileLink } from '@/components/ui/DropCircle'
import { Problem, Progress } from '@/components/ui/Feedback'
import { PageDrop } from '@/components/ui/PageDrop'
import { Start, ToolHead } from '@/components/ui/ToolPage'
import { downloadBlob } from '@/lib/download'
import { ACCEPT_BOTH, formatBytes, isPdfFile, isPdfOrImage, percentSmaller, plural } from '@/lib/files'
import type { Level, Shrunk } from '@/lib/shrink'
import { Shrinker } from '@/lib/shrinkClient'
import { zipFiles } from '@/lib/zip'
import { Compare } from './Compare'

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

export function CompressTool() {
  const [rows, setRows] = useState<Row[]>([])
  const [level, setLevel] = useState<LevelName>('clear')
  const [amount, setAmount] = useState('200')
  const [unit, setUnit] = useState<'KB' | 'MB'>('KB')
  const [progress, setProgress] = useState(0)
  const [problem, setProblem] = useState<string | null>(null)
  const [comparing, setComparing] = useState<number | null>(null)
  const shrinker = useRef<Shrinker | null>(null)
  const open = useOpenTool()

  const limit = Math.round(Number(amount.replace(',', '.')) * (unit === 'KB' ? 1000 : 1_000_000))
  const limitOk = level !== 'target' || limit >= 5000
  const key = level === 'target' ? `target:${limit}` : level

  const add = (files: File[]) => {
    const usable = files.filter(isPdfOrImage)
    setProblem(usable.length < files.length ? `${plural(files.length - usable.length, 'file')} left out, because only PDFs and pictures work here.` : null)
    setRows((now) => [...now, ...usable.map((file): Row => ({ id: ++serial, file, asJpg: false, state: 'waiting', key: '' }))])
  }
  useSentFiles('compress', add)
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
        (error: Error) => finish({ state: 'failed', problem: error.message, result: undefined })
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
  const shown = rows.find((r) => r.id === comparing)

  const saveAll = async () => {
    if (done.length === 1) return downloadBlob(done[0].result!.blob, done[0].result!.name)
    downloadBlob(await zipFiles(done.map((r) => ({ name: r.result!.name, blob: r.result!.blob }))), 'smaller-files.zip')
  }

  return (
    <div className="wrap tool">
      <PageDrop onFiles={add}>Drop to add</PageDrop>
      <ToolHead title="Make smaller">
        {rows.length ? 'You see every size before you save. A file never comes back bigger.' : 'For PDFs and pictures that are too big to send.'}
      </ToolHead>

      {!rows.length ? (
        <Start
          drop={{ title: 'Choose files', hint: 'PDFs and pictures. Several at once is fine.', accept: ACCEPT_BOTH, onFiles: add }}
          problem={<Problem>{problem}</Problem>}
          points={[
            ['No quality loss', 'packs the file better and leaves every pixel alone.'],
            ['Looks the same', 'saves pictures again at print quality. Most people can’t tell.'],
            ['Under a size', 'keeps the best quality that fits the limit you type.'],
          ]}
        />
      ) : (
        <div className="two">
          <div className="stack">
            <Choices
              legend="How small?"
              value={level}
              onChange={setLevel}
              options={[
                { value: 'clear', label: 'Looks the same', note: 'Much smaller. Best for most files.' },
                { value: 'exact', label: 'No quality loss', note: 'Every pixel stays. Often only a little smaller.' },
                { value: 'small', label: 'Smallest', note: 'Fine on a screen, softer in print.' },
                { value: 'target', label: 'Under a size I choose', note: 'For forms with a limit.' },
              ]}
            />
            {level === 'target' && (
              <div className="stack">
                <div className="pair" style={{ gridTemplateColumns: '1fr 86px' }}>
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
                <div className="links">
                  {LIMITS.map(([label, bytes]) => (
                    <button
                      key={label}
                      type="button"
                      className="link"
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
            <FileLink accept={ACCEPT_BOTH} onFiles={add}>
              Add more files
            </FileLink>
          </div>

          <div>
            <Problem>{problem}</Problem>
            <ul className="shrink-list">
              {rows.map((row) => {
                const fresh = row.key === `${settledKey}:${row.asJpg}` && key === settledKey
                const working = row.id === nextId && limitOk
                const saved = row.result ? percentSmaller(row.file.size, row.result.blob.size) : 0
                return (
                  <li key={row.id}>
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
                    <div className="links">
                      {fresh && row.result && (
                        <button type="button" className="link" aria-label={`Save ${row.result.name}`} onClick={() => downloadBlob(row.result!.blob, row.result!.name)}>
                          Save
                        </button>
                      )}
                      {fresh && row.result && saved > 0 && (
                        <button type="button" className="link" aria-label={`Compare ${row.file.name} before and after`} onClick={() => setComparing(row.id)}>
                          Compare
                        </button>
                      )}
                      {fresh && row.result && (row.result.betterAsJpg || row.asJpg) && (
                        <button type="button" className="link" onClick={() => setRows((now) => now.map((r) => (r.id === row.id ? { ...r, asJpg: !r.asJpg } : r)))}>
                          {row.asJpg ? 'Keep it as PNG' : 'Much smaller as JPG. Switch?'}
                        </button>
                      )}
                      <button type="button" className="link" aria-label={`Remove ${row.file.name}`} onClick={() => setRows((now) => now.filter((r) => r.id !== row.id))}>
                        Remove
                      </button>
                    </div>
                  </li>
                )
              })}
            </ul>
            <div className="bar">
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
                <button
                  type="button"
                  className="link"
                  onClick={() => {
                    const r = done[0].result!
                    open(isPdfFile(done[0].file) ? 'extract' : 'merge', [new File([r.blob], r.name, { type: r.blob.type })])
                  }}
                >
                  {isPdfFile(done[0].file) ? 'Pick pages from it' : 'Turn it into a PDF'}
                </button>
              )}
              <button type="button" className="main-button" disabled={!ready} onClick={saveAll}>
                {done.length > 1 ? `Save ${done.length} files as a zip` : 'Save the file'}
              </button>
            </div>
          </div>
        </div>
      )}
      {shown?.result && <Compare before={shown.file} after={shown.result.blob} name={shown.file.name} onClose={() => setComparing(null)} />}
    </div>
  )
}
