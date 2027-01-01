'use client'

import { useEffect, useRef, useState } from 'react'
import { useWords } from '@/components/shell/Language'
import { getThumb } from '@/lib/thumbs'

/** A page picture that is only drawn once it is near the screen. */
export function Thumb({ file, page = 1, turn = 0 }: { file: File; page?: number; turn?: number }) {
  const { ui } = useWords()
  const ref = useRef<HTMLSpanElement>(null)
  const [url, setUrl] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let gone = false
    let near = false
    const load = () =>
      getThumb(file, page, () => gone || !near)
        .then((next) => !gone && setUrl(next))
        .catch(() => !gone && setFailed(true))
    if (typeof IntersectionObserver === 'undefined') {
      near = true
      void load()
      return () => {
        gone = true
      }
    }
    const watcher = new IntersectionObserver(
      ([entry]) => {
        const was = near
        near = entry.isIntersecting
        if (near && !was) void load()
      },
      { rootMargin: '400px' }
    )
    watcher.observe(ref.current!)
    return () => {
      gone = true
      watcher.disconnect()
    }
  }, [file, page])

  const sideways = turn % 180 !== 0
  return (
    <span ref={ref} className={sideways ? 'thumb sideways' : 'thumb'}>
      {url && <img src={url} alt="" draggable={false} style={turn ? { transform: `rotate(${turn}deg)` } : undefined} />}
      {failed && <small>{ui.noPreview}</small>}
    </span>
  )
}
