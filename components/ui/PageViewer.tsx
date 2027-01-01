'use client'

import { useEffect, useState } from 'react'
import { useWords } from '@/components/shell/Language'
import { useDialog } from '@/hooks/useDialog'
import type { ImagePageSize } from '@/lib/pdf/build'
import { drawToUrl } from '@/lib/thumbs'
import { Act } from './Icon'

type Props = {
  file: File
  page: number
  turn?: number
  /** For a photo that becomes a page: how it will sit on the paper. */
  sheet?: ImagePageSize
  title: string
  onClose: () => void
  onStep?: (by: 1 | -1) => void
  /** Which page of how many this is, so the steps that lead nowhere look that way. */
  place?: [at: number, of: number]
  children?: React.ReactNode
}

/** One page, as big as the screen allows, looking the way it will be saved. */
export function PageViewer({ file, page, turn = 0, sheet = 'picture', title, onClose, onStep, place, children }: Props) {
  const { ui } = useWords()
  const dialog = useDialog()
  const [url, setUrl] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)
  const [wide, setWide] = useState(false)

  useEffect(() => {
    let gone = false
    let made: string | null = null
    const edge = Math.min(2400, Math.round(Math.max(window.innerWidth, window.innerHeight) * Math.min(2, window.devicePixelRatio || 1)))
    setFailed(false)
    drawToUrl(file, page, edge)
      .then((next) => {
        made = next
        if (gone) URL.revokeObjectURL(next)
        else setUrl(next)
      })
      .catch(() => !gone && setFailed(true))
    return () => {
      gone = true
      setUrl(null)
      if (made) URL.revokeObjectURL(made)
    }
  }, [file, page])

  const style = turn ? { transform: `rotate(${turn}deg)` } : undefined
  const picture = url && <img src={url} alt={title} style={sheet === 'picture' ? style : undefined} onLoad={(e) => setWide(e.currentTarget.naturalWidth > e.currentTarget.naturalHeight)} />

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
        <Act icon="close" onClick={onClose}>
          {ui.close}
        </Act>
      </div>
      <div className={turn % 180 ? 'viewer-page sideways' : 'viewer-page'}>
        {!picture ? (
          <p className="help">{failed ? ui.pageNoPreview : ui.openingPage}</p>
        ) : sheet === 'picture' ? (
          picture
        ) : (
          <div className={`sheet${wide ? ' wide' : ''}${sheet === 'a4-margin' ? ' margin' : ''}`} style={style}>
            {picture}
          </div>
        )}
      </div>
      <div className="viewer-row">
        <div className="acts">
          {onStep && (
            <>
              {/* Not really disabled, because then the arrow keys would stop working too. */}
              <Act icon="back" aria-disabled={place && place[0] <= 1} onClick={() => onStep(-1)}>
                {ui.previous}
              </Act>
              <Act icon="next" aria-disabled={place && place[0] >= place[1]} onClick={() => onStep(1)}>
                {ui.next}
              </Act>
            </>
          )}
        </div>
        {children}
      </div>
    </dialog>
  )
}
