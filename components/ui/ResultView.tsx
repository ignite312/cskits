'use client'

import { useEffect, useRef, useState } from 'react'
import { useWords } from '@/components/shell/Language'
import { closePdf } from '@/lib/pdf/engine'
import { drawToUrl } from '@/lib/thumbs'
import { Act } from './Icon'
import { PageViewer } from './PageViewer'

type Props = {
  /** One page of the finished file, made by the same code that saves it. */
  file: File | undefined
  stale: boolean
  page: number
  count: number
  onPage: (page: number) => void
  /** What to call page `n`. */
  name: (n: number, count: number) => string
  children?: React.ReactNode
}

/** How a page will look once it is saved. The last one stays on screen until the next is drawn, so nothing flickers. */
export function ResultView({ file, stale, page, count, onPage, name, children }: Props) {
  const w = useWords()
  const [url, setUrl] = useState<string | null>(null)
  const [drawn, setDrawn] = useState<File | null>(null)
  const [big, setBig] = useState(false)
  const shown = useRef<string | null>(null)

  useEffect(() => {
    if (!file) return
    let gone = false
    drawToUrl(file, 1, 1400)
      .then((next) => {
        if (gone) return URL.revokeObjectURL(next)
        if (shown.current) URL.revokeObjectURL(shown.current)
        shown.current = next
        setUrl(next)
        setDrawn(file)
      })
      .catch(() => {})
    return () => {
      gone = true
      closePdf(file)
    }
  }, [file])
  useEffect(
    () => () => {
      if (shown.current) URL.revokeObjectURL(shown.current)
    },
    []
  )

  const title = name(page, count)
  return (
    <section className="preview-side" aria-label={w.ui.preview}>
      <div className={stale || (url && drawn !== file) ? 'preview stale' : 'preview'}>
        <div className="preview-frame result-frame">{url ? <img src={url} alt={title} /> : <p className="help">{w.compress.drawing}</p>}</div>
        <div className="acts centre">
          {count > 1 && (
            <>
              <Act icon="back" disabled={page <= 1} onClick={() => onPage(page - 1)}>
                {w.ui.previous}
              </Act>
              <p role="status">{title}</p>
              <Act icon="next" disabled={page >= count} onClick={() => onPage(page + 1)}>
                {w.ui.next}
              </Act>
            </>
          )}
          {url && (
            <Act icon="zoomIn" onClick={() => setBig(true)}>
              {w.compress.fullScreen}
            </Act>
          )}
        </div>
        {children}
      </div>
      {big && file && (
        <PageViewer
          file={file}
          page={1}
          title={title}
          onClose={() => setBig(false)}
          place={[page, count]}
          onStep={count > 1 ? (by) => onPage(Math.min(count, Math.max(1, page + by))) : undefined}
        />
      )}
    </section>
  )
}
