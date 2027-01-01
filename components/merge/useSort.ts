import { useEffect, useRef, useState } from 'react'

export type Drag = { ids: string[]; x: number; y: number; over: { id: string; side: 'before' | 'after' } | null }

type Options = {
  /** The ids that move together when this one is dragged. */
  group: (id: string) => string[]
  onDrop: (ids: string[], overId: string, side: 'before' | 'after') => void
  onPress: (id: string, shift: boolean) => void
}

const HOLD = 260

/**
 * Drag to reorder with a mouse, pen or finger. A mouse drags after moving a little. A finger
 * must hold first, so that swiping over the pages still scrolls.
 */
export function useSort({ group, onDrop, onPress }: Options) {
  const [drag, setDrag] = useState<Drag | null>(null)
  const live = useRef<{ id: string; pointer: number; touch: boolean; x: number; y: number; nowX: number; nowY: number; on: boolean; timer?: ReturnType<typeof setTimeout> } | null>(null)
  const overRef = useRef<Drag['over']>(null)
  const options = useRef({ group, onDrop, onPress })
  options.current = { group, onDrop, onPress }
  const suppressClick = useRef(false)

  useEffect(() => {
    let frame = 0

    const locate = () => {
      const s = live.current
      if (!s?.on) return
      const ids = options.current.group(s.id)
      const hit = document.elementsFromPoint?.(s.nowX, s.nowY).find((e) => e instanceof HTMLElement && e.dataset.sortId) as HTMLElement | undefined
      if (hit) {
        const box = hit.getBoundingClientRect()
        overRef.current = { id: hit.dataset.sortId!, side: s.nowX < box.left + box.width / 2 ? 'before' : 'after' }
      }
      setDrag({ ids, x: s.nowX, y: s.nowY, over: overRef.current })
    }

    const scroll = () => {
      const s = live.current
      if (!s?.on) return
      const edge = 90
      const by = s.nowY < edge ? s.nowY - edge : s.nowY > window.innerHeight - edge ? s.nowY - (window.innerHeight - edge) : 0
      if (by) {
        window.scrollBy(0, by / 5)
        locate()
      }
      frame = requestAnimationFrame(scroll)
    }

    const begin = () => {
      const s = live.current
      if (!s || s.on) return
      s.on = true
      overRef.current = null
      if (s.touch) navigator.vibrate?.(15)
      locate()
      frame = requestAnimationFrame(scroll)
    }

    const end = (drop: boolean) => {
      const s = live.current
      live.current = null
      cancelAnimationFrame(frame)
      if (!s) return
      clearTimeout(s.timer)
      if (!s.on) return
      suppressClick.current = true
      setTimeout(() => (suppressClick.current = false), 50)
      const over = overRef.current
      setDrag(null)
      if (drop && over) options.current.onDrop(options.current.group(s.id), over.id, over.side)
    }

    const move = (e: PointerEvent) => {
      const s = live.current
      if (!s || e.pointerId !== s.pointer) return
      s.nowX = e.clientX
      s.nowY = e.clientY
      const far = Math.hypot(e.clientX - s.x, e.clientY - s.y) > 6
      if (s.on) locate()
      else if (far && s.touch) end(false)
      else if (far) begin()
    }
    const up = (e: PointerEvent) => live.current?.pointer === e.pointerId && end(true)
    const cancel = (e: PointerEvent) => live.current?.pointer === e.pointerId && end(false)
    // Stops the page from scrolling once a finger has picked something up.
    const hold = (e: TouchEvent) => live.current?.on && e.cancelable && e.preventDefault()
    const escape = (e: KeyboardEvent) => e.key === 'Escape' && live.current?.on && end(false)
    const startTimer = (e: Event) => {
      const s = live.current
      if (s?.touch) s.timer = setTimeout(begin, HOLD)
      void e
    }

    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', cancel)
    window.addEventListener('touchmove', hold, { passive: false })
    window.addEventListener('keydown', escape)
    window.addEventListener('pointerdown', startTimer)
    return () => {
      cancelAnimationFrame(frame)
      clearTimeout(live.current?.timer)
      live.current = null
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', cancel)
      window.removeEventListener('touchmove', hold)
      window.removeEventListener('keydown', escape)
      window.removeEventListener('pointerdown', startTimer)
    }
  }, [])

  const bind = (id: string) => ({
    'data-sort-id': id,
    onPointerDown: (e: React.PointerEvent) => {
      if (e.button !== 0 || live.current) return
      live.current = {
        id,
        pointer: e.pointerId,
        touch: e.pointerType === 'touch',
        x: e.clientX,
        y: e.clientY,
        nowX: e.clientX,
        nowY: e.clientY,
        on: false,
      }
    },
    onContextMenu: (e: React.MouseEvent) => live.current?.touch && e.preventDefault(),
    onDragStart: (e: React.DragEvent) => e.preventDefault(),
    onClick: (e: React.MouseEvent) => {
      if (suppressClick.current) return
      options.current.onPress(id, e.shiftKey)
    },
  })

  return { drag, bind }
}
