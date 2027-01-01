'use client'

import { useEffect, useRef, useState } from 'react'
import { useWords } from '@/components/shell/Language'
import { Act } from '@/components/ui/Icon'
import { PageViewer } from '@/components/ui/PageViewer'
import type { Look } from '@/lib/notebook/model'
import { drawToUrl } from '@/lib/thumbs'
import type { Ready } from './useMade'

const PAPER = { a4: [297, 210], letter: [279.4, 215.9] } as const

/** The real page of the real PDF. The last picture stays until the next one is drawn, so nothing flashes. */
export function Preview({ ready, look, stale, page, onPage }: { ready: Ready | null; look: Look; stale: boolean; page: number; onPage: (page: number) => void }) {
  const w = useWords()
  const t = w.notebook
  const [url, setUrl] = useState<string | null>(null)
  const [viewing, setViewing] = useState(false)
  const shown = useRef<string | null>(null)
  const frame = useRef<HTMLButtonElement>(null)
  const pages = ready?.pages ?? 0
  const at = Math.min(Math.max(1, page), Math.max(1, pages))

  useEffect(() => {
    if (!ready) return
    let gone = false
    const wide = (frame.current?.clientWidth || 800) * Math.min(2.5, window.devicePixelRatio || 1)
    drawToUrl(ready.file, at, Math.round(Math.min(2400, Math.max(1100, wide))))
      .then((next) => {
        if (gone) return URL.revokeObjectURL(next)
        if (shown.current) URL.revokeObjectURL(shown.current)
        shown.current = next
        setUrl(next)
      })
      // Most often a newer version took its place. Its own picture follows.
      .catch(() => undefined)
    return () => {
      gone = true
    }
  }, [ready, at])
  useEffect(
    () => () => {
      if (shown.current) URL.revokeObjectURL(shown.current)
    },
    []
  )

  const [long, short] = PAPER[look.paper]
  const step = (by: 1 | -1) => onPage(Math.min(pages, Math.max(1, at + by)))
  return (
    <>
      <button
        ref={frame}
        type="button"
        className={stale ? 'paper stale' : 'paper'}
        style={{ '--ratio': look.wide ? long / short : short / long } as React.CSSProperties}
        disabled={!ready}
        aria-label={ready ? t.big(at) : t.soon}
        onClick={() => setViewing(true)}
      >
        {ready && url ? <img src={url} alt="" /> : <span className="help">{t.soon}</span>}
      </button>
      <div className="acts centre">
        <Act icon="back" disabled={at <= 1} onClick={() => step(-1)}>
          {w.ui.previous}
        </Act>
        <p role="status">{pages ? w.ui.pageOf(at, pages) : ''}</p>
        <Act icon="next" disabled={at >= pages} onClick={() => step(1)}>
          {w.ui.next}
        </Act>
      </div>
      {viewing && ready && <PageViewer file={ready.file} page={at} title={w.ui.pageOf(at, pages)} onClose={() => setViewing(false)} onStep={step} place={[at, pages]} />}
    </>
  )
}
