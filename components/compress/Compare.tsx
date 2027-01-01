'use client'

import { useEffect, useRef, useState } from 'react'
import { isPdfFile } from '@/lib/files'
import { closePdf } from '@/lib/pdf/engine'
import { drawToUrl } from '@/lib/thumbs'

/** Slide across the same page before and after. The fairest way to judge "looks the same". */
export function Compare({ before, after, name, onClose }: { before: File; after: Blob; name: string; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [urls, setUrls] = useState<[string, string] | null>(null)
  const [split, setSplit] = useState(50)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    const element = dialog.current!
    element.showModal?.()
    let gone = false
    const made: string[] = []
    const next = new File([after], name, { type: after.type })
    const draw = async () => {
      try {
        for (const file of [before, next]) {
          made.push(await drawToUrl(file, 1, 2000))
          if (isPdfFile(file)) closePdf(file)
        }
        if (gone) made.forEach((url) => URL.revokeObjectURL(url))
        else setUrls([made[0], made[1]])
      } catch {
        setFailed(true)
      }
    }
    void draw()
    return () => {
      gone = true
      made.forEach((url) => URL.revokeObjectURL(url))
      element.close?.()
    }
  }, [before, after, name])

  const follow = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.type === 'pointermove' && !e.buttons) return
    const box = e.currentTarget.getBoundingClientRect()
    setSplit(Math.min(100, Math.max(0, ((e.clientX - box.left) / box.width) * 100)))
  }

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
        <p>{isPdfFile(before) ? 'First page, before on the left and after on the right' : 'Before on the left, after on the right'}</p>
        <button type="button" className="link" onClick={onClose}>
          Close
        </button>
      </div>
      <label className="field">
        <span className="hidden">Move the line between before and after</span>
        <input className="range" type="range" min={0} max={100} value={split} onChange={(e) => setSplit(Number(e.target.value))} />
      </label>
      <div style={{ flex: 1, minHeight: 0, overflow: 'auto' }}>
        {urls ? (
          <div className="compare" onPointerDown={follow} onPointerMove={follow}>
            <img src={urls[1]} alt="After" draggable={false} />
            <img src={urls[0]} alt="Before" draggable={false} style={{ clipPath: `inset(0 ${100 - split}% 0 0)` }} />
            <i style={{ left: `calc(${split}% - 1px)` }} />
          </div>
        ) : (
          <p className="help">{failed ? 'This file has no preview here.' : 'Opening both files'}</p>
        )}
      </div>
    </dialog>
  )
}
