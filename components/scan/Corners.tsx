'use client'

import { useEffect, useRef, useState } from 'react'
import { useWords } from '@/components/shell/Language'
import { isPage, type Corners as Four, type Point } from '@/lib/image/corners'

const KEYS: Record<string, Point> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }
const keep = (v: number) => Math.min(1, Math.max(0, v))

type Props = {
  file: File
  corners: Four
  /** Called once before each move, so that it can be undone. */
  onStart: () => void
  onMove: (corners: Four) => void
}

/** The photo as it was taken, with a dot to drag on each corner of the paper. */
export function Corners({ file, corners, onStart, onMove }: Props) {
  const { scan } = useWords()
  const room = useRef<HTMLDivElement>(null)
  const held = useRef<{ at: number; pointer: number; dx: number; dy: number } | null>(null)
  const [holding, setHolding] = useState<number | null>(null)
  const [url, setUrl] = useState<string | null>(null)

  useEffect(() => {
    const next = URL.createObjectURL(file)
    setUrl(next)
    return () => URL.revokeObjectURL(next)
  }, [file])

  const place = (e: React.PointerEvent): Point => {
    const box = room.current!.getBoundingClientRect()
    return [(e.clientX - box.left) / box.width, (e.clientY - box.top) / box.height]
  }
  const move = (at: number, x: number, y: number) => {
    const next = corners.map((p, i) => (i === at ? [keep(x), keep(y)] : p)) as Four
    // Corners that cross over would turn the page inside out.
    if (isPage(next)) onMove(next)
  }
  const grab = (at: number) => (e: React.PointerEvent) => {
    if (e.button !== 0 || held.current) return
    e.currentTarget.setPointerCapture?.(e.pointerId)
    const [x, y] = place(e)
    // The dot keeps its distance from the finger, so it does not jump.
    held.current = { at, pointer: e.pointerId, dx: corners[at][0] - x, dy: corners[at][1] - y }
    onStart()
    setHolding(at)
  }
  const pull = (e: React.PointerEvent) => {
    const h = held.current
    if (!h || h.pointer !== e.pointerId) return
    const [x, y] = place(e)
    move(h.at, x + h.dx, y + h.dy)
  }
  const letGo = () => {
    held.current = null
    setHolding(null)
  }
  const keys = (at: number) => (e: React.KeyboardEvent) => {
    const way = KEYS[e.key]
    if (!way) return
    e.preventDefault()
    if (!e.repeat) onStart()
    const step = e.shiftKey ? 0.02 : 0.002
    move(at, corners[at][0] + way[0] * step, corners[at][1] + way[1] * step)
  }

  const line = corners.map(([x, y]) => `${x} ${y}`).join('L')
  const shown = holding === null ? null : corners[holding]
  return (
    <div className="corners" ref={room}>
      {url && <img src={url} alt="" draggable={false} />}
      <svg viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden="true">
        <path className="corners-out" fillRule="evenodd" d={`M0 0H1V1H0ZM${line}Z`} />
        <path className="corners-line" d={`M${line}Z`} />
      </svg>
      {corners.map(([x, y], i) => (
        <button
          key={i}
          type="button"
          className="grip"
          aria-label={scan.corner(i + 1)}
          style={{ left: `${x * 100}%`, top: `${y * 100}%` }}
          onPointerDown={grab(i)}
          onPointerMove={pull}
          onPointerUp={letGo}
          onPointerCancel={letGo}
          onKeyDown={keys(i)}
        />
      ))}
      {shown && url && (
        // A closer look at what is under the finger, on the side where the finger is not.
        <div className={shown[0] < 0.5 ? 'loupe right' : 'loupe'} aria-hidden="true">
          <img src={url} alt="" style={{ transform: `translate(${-shown[0] * 100}%, ${-shown[1] * 100}%)` }} />
        </div>
      )}
    </div>
  )
}
