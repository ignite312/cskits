'use client'

import { useEffect, useRef, useState } from 'react'
import { drawToUrl } from '@/lib/thumbs'

type Props = {
  file: File
  page: number
  turn?: number
  title: string
  onClose: () => void
  onStep?: (by: 1 | -1) => void
  children?: React.ReactNode
}

/** One page, as big as the screen allows. */
export function PageViewer({ file, page, turn = 0, title, onClose, onStep, children }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [url, setUrl] = useState<string | null>(null)

  useEffect(() => {
    const element = dialog.current!
    element.showModal?.()
    return () => element.close?.()
  }, [])

  useEffect(() => {
    let gone = false
    let made: string | null = null
    const edge = Math.min(2400, Math.round(Math.max(window.innerWidth, window.innerHeight) * Math.min(2, window.devicePixelRatio || 1)))
    drawToUrl(file, page, edge)
      .then((next) => {
        made = next
        if (gone) URL.revokeObjectURL(next)
        else setUrl(next)
      })
      .catch(() => {})
    return () => {
      gone = true
      setUrl(null)
      if (made) URL.revokeObjectURL(made)
    }
  }, [file, page])

  return (
    <dialog
      ref={dialog}
      className="viewer"
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight') onStep?.(1)
        if (e.key === 'ArrowLeft') onStep?.(-1)
      }}
    >
      <div className="viewer-row">
        <p role="status">{title}</p>
        <button type="button" className="link" onClick={onClose}>
          Close
        </button>
      </div>
      <div className="viewer-page">{url ? <img src={url} alt={title} style={turn ? { transform: `rotate(${turn}deg)` } : undefined} /> : <p className="help">Opening the page</p>}</div>
      <div className="viewer-row">
        <div className="links">
          {onStep && (
            <>
              <button type="button" className="link" onClick={() => onStep(-1)}>
                Previous
              </button>
              <button type="button" className="link" onClick={() => onStep(1)}>
                Next
              </button>
            </>
          )}
        </div>
        {children}
      </div>
    </dialog>
  )
}
