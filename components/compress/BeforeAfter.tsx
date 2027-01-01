'use client'

import { useEffect, useRef, useState } from 'react'
import { Act } from '@/components/ui/Icon'
import { useDialog } from '@/hooks/useDialog'
import { formatBytes, isPdfFile } from '@/lib/files'
import { closePdf, openPdf } from '@/lib/pdf/engine'
import { drawToUrl } from '@/lib/thumbs'

type Props = {
  before: File
  after: Blob
  /** A new result is on its way, so this one is about to change. */
  stale?: boolean
  page: number
  onPage: (page: number) => void
  big?: boolean
  onBig: () => void
}

/** The same page before and after, with a line to slide between them. This is the preview before saving. */
export function BeforeAfter({ before, after, stale, page, onPage, big, onBig }: Props) {
  const [urls, setUrls] = useState<[string, string] | null>(null)
  const [split, setSplit] = useState(50)
  const [failed, setFailed] = useState(false)
  const [count, setCount] = useState(1)
  const [close, setClose] = useState(false)
  const same = after.size >= before.size && after.type === before.type
  const shown = useRef<[string, string] | null>(null)

  useEffect(() => {
    let gone = false
    const made: string[] = []
    const next = new File([after], before.name, { type: after.type })
    const draw = async () => {
      if (isPdfFile(before)) setCount((await openPdf(before)).numPages)
      for (const file of [before, next]) {
        made.push(await drawToUrl(file, page, big ? 2200 : 1400))
        if (gone) break
      }
      if (gone) return made.forEach((url) => URL.revokeObjectURL(url))
      // The old pair stays on screen until the new one is drawn, so nothing flickers.
      shown.current?.forEach((url) => URL.revokeObjectURL(url))
      shown.current = [made[0], made[1]]
      setUrls(shown.current)
      setFailed(false)
    }
    draw()
      .catch(() => !gone && setFailed(true))
      .finally(() => isPdfFile(next) && closePdf(next))
    return () => {
      gone = true
    }
  }, [before, after, page, big])

  useEffect(
    () => () => {
      shown.current?.forEach((url) => URL.revokeObjectURL(url))
      if (isPdfFile(before)) closePdf(before)
    },
    [before]
  )

  const follow = (e: React.PointerEvent<HTMLDivElement>) => {
    if (close || (e.type === 'pointermove' && !e.buttons)) return
    const box = e.currentTarget.getBoundingClientRect()
    setSplit(Math.min(100, Math.max(0, ((e.clientX - box.left) / box.width) * 100)))
  }

  return (
    <div className={`preview${stale ? ' stale' : ''}${big ? ' big' : ''}`}>
      <div className="preview-frame">
        {urls ? (
          <div className={close ? 'compare close' : 'compare'} onPointerDown={follow} onPointerMove={follow}>
            <img src={urls[1]} alt={same ? 'The file as it is' : 'After'} draggable={false} />
            {!same && (
              <>
                <img src={urls[0]} alt="Before" draggable={false} style={{ clipPath: `inset(0 ${100 - split}% 0 0)` }} />
                <i style={{ left: `calc(${split}% - 1px)` }}>
                  <b />
                </i>
              </>
            )}
          </div>
        ) : (
          <p className="help">{failed ? 'This file has no preview here. It can still be saved.' : 'Drawing the preview'}</p>
        )}
      </div>
      {urls && !same && (
        <>
          <div className="compare-sizes">
            <p>
              <strong>Before</strong> {formatBytes(before.size)}
            </p>
            <p>
              <strong>After</strong> {formatBytes(after.size)}
            </p>
          </div>
          <input className="range" type="range" min={0} max={100} value={split} aria-label="Move the line between before and after" onChange={(e) => setSplit(Number(e.target.value))} />
        </>
      )}
      <div className="acts centre">
        {count > 1 && (
          <>
            <Act icon="back" disabled={page <= 1} aria-label="Previous page" onClick={() => onPage(page - 1)}>
              Previous
            </Act>
            <p role="status">
              Page {page} of {count}
            </p>
            <Act icon="next" disabled={page >= count} aria-label="Next page" onClick={() => onPage(page + 1)}>
              Next
            </Act>
          </>
        )}
        {big && urls && (
          <Act icon={close ? 'zoomOut' : 'zoomIn'} onClick={() => setClose(!close)}>
            {close ? 'Fit the screen' : 'Look closer'}
          </Act>
        )}
        {!big && urls && (
          <Act icon="zoomIn" onClick={onBig}>
            Full screen
          </Act>
        )}
      </div>
    </div>
  )
}

/** The same preview on the whole screen. */
export function BeforeAfterDialog({ name, onClose, ...rest }: Omit<Props, 'big' | 'onBig'> & { name: string; onClose: () => void }) {
  const dialog = useDialog()
  return (
    <dialog
      ref={dialog}
      className="viewer"
      aria-label={`${name} before and after`}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
    >
      <div className="viewer-row">
        <p>{name}</p>
        <Act icon="close" onClick={onClose}>
          Close
        </Act>
      </div>
      <BeforeAfter {...rest} big onBig={onClose} />
    </dialog>
  )
}
