import { useEffect, useRef, useState } from 'react'
import type { Place } from '@/lib/notebook/model'

type Drag = { id: string; place: Place | null }

/** Dragging rows by their dots, with a mouse, pen or finger. The rest of the row still scrolls the page. */
export function useTreeDrag(onDrop: (id: string, place: Place) => void) {
  const [drag, setDrag] = useState<Drag | null>(null)
  const live = useRef<{ id: string; pointer: number; x: number; y: number; place: Place | null; frame: number } | null>(null)

  const stop = () => {
    if (live.current) cancelAnimationFrame(live.current.frame)
    live.current = null
    setDrag(null)
  }

  const locate = () => {
    const now = live.current
    if (!now) return
    const row = document.elementsFromPoint?.(now.x, now.y).map((e) => e.closest<HTMLElement>('[data-row]')).find(Boolean)
    if (row) {
      const box = row.getBoundingClientRect()
      const part = (now.y - box.top) / box.height
      const edge = row.dataset.kind === 'section' ? 0.28 : 0.5
      now.place = row.dataset.row === now.id ? null : { id: row.dataset.row!, where: part < edge ? 'before' : part >= 1 - edge ? 'after' : 'into' }
    }
    setDrag((was) => (was?.id === now.id && was.place?.id === now.place?.id && was.place?.where === now.place?.where ? was : { id: now.id, place: now.place }))
  }

  // Near the top or bottom of the screen the list moves along.
  const scroll = () => {
    const now = live.current
    if (!now) return
    const edge = 90
    const by = now.y < edge ? now.y - edge : now.y > window.innerHeight - edge ? now.y - window.innerHeight + edge : 0
    if (by) {
      window.scrollBy({ top: by / 5, behavior: 'instant' })
      locate()
    }
    now.frame = requestAnimationFrame(scroll)
  }

  const on = drag !== null
  useEffect(() => {
    if (!on) return
    const escape = (e: KeyboardEvent) => e.key === 'Escape' && stop()
    window.addEventListener('keydown', escape)
    return () => window.removeEventListener('keydown', escape)
  }, [on])
  useEffect(() => () => cancelAnimationFrame(live.current?.frame ?? 0), [])

  const grip = (id: string) => ({
    onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
      if (e.button !== 0 || live.current) return
      e.preventDefault()
      e.currentTarget.setPointerCapture?.(e.pointerId)
      live.current = { id, pointer: e.pointerId, x: e.clientX, y: e.clientY, place: null, frame: requestAnimationFrame(scroll) }
      setDrag({ id, place: null })
    },
    onPointerMove: (e: React.PointerEvent) => {
      if (live.current?.pointer !== e.pointerId) return
      live.current.x = e.clientX
      live.current.y = e.clientY
      locate()
    },
    onPointerUp: (e: React.PointerEvent) => {
      if (live.current?.pointer !== e.pointerId) return
      const { id: moved, place } = live.current
      stop()
      if (place) onDrop(moved, place)
    },
    onPointerCancel: (e: React.PointerEvent) => live.current?.pointer === e.pointerId && stop(),
  })

  return { drag, grip }
}
