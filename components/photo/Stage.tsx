'use client'

import { useEffect, useRef, useState } from 'react'
import { context2d, drawScaled, type AnyCanvas } from '@/lib/canvas'
import { dragBox, type Box, type Grip } from '@/lib/image/crop'
import { renderPhoto, type Background, type Stroke } from '@/lib/image/studio'

const GRIPS: [Grip, number, number, string][] = [
  ['nw', 0, 0, 'nwse-resize'],
  ['n', 50, 0, 'ns-resize'],
  ['ne', 100, 0, 'nesw-resize'],
  ['e', 100, 50, 'ew-resize'],
  ['se', 100, 100, 'nwse-resize'],
  ['s', 50, 100, 'ns-resize'],
  ['sw', 0, 100, 'nesw-resize'],
  ['w', 0, 50, 'ew-resize'],
]

const KEYS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }

const EDGE = 1100

type Props = {
  source: AnyCanvas
  mask: AnyCanvas | null
  background: Background
  crop: Box
  ratio: number | null
  brush: { keep: boolean; size: number } | null
  onCrop: (box: Box) => void
  onStroke: (stroke: Stroke) => void
}

/** The photo with its crop box, or with the brush for fixing a cut-out. */
export function Stage({ source, mask, background, crop, ratio, brush, onCrop, onStroke }: Props) {
  const stage = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const ink = useRef<HTMLCanvasElement>(null)
  const start = useRef<{ grip: Grip; x: number; y: number; box: Box; pointer: number } | null>(null)
  const stroke = useRef<Stroke | null>(null)
  const [pointer, setPointer] = useState<[number, number] | null>(null)

  // Small pictures are shown bigger than they are, so the crop box can be held.
  const scale = EDGE / Math.max(source.width, source.height)
  const width = Math.max(1, Math.round(source.width * scale))
  const height = Math.max(1, Math.round(source.height * scale))
  const brushing = Boolean(brush)

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const view = canvas.current
      if (!view) return
      view.width = width
      view.height = height
      const ctx = context2d(view)
      const all = { x: 0, y: 0, w: source.width, h: source.height }
      if (!brushing) {
        ctx.drawImage(renderPhoto(source, mask, all, width, height, background) as CanvasImageSource, 0, 0)
        return
      }
      // While brushing, what was taken away stays faintly visible so it can be brought back.
      ctx.fillStyle = '#fff'
      ctx.fillRect(0, 0, width, height)
      ctx.globalAlpha = 0.28
      ctx.drawImage(drawScaled(source, 0, 0, source.width, source.height, width, height) as CanvasImageSource, 0, 0)
      ctx.globalAlpha = 1
      ctx.drawImage(renderPhoto(source, mask, all, width, height, { kind: 'clear' }) as CanvasImageSource, 0, 0)
    })
    return () => cancelAnimationFrame(frame)
  }, [source, mask, background, width, height, brushing])

  const place = (e: React.PointerEvent): [number, number] => {
    const box = stage.current!.getBoundingClientRect()
    return [(e.clientX - box.left) / box.width, (e.clientY - box.top) / box.height]
  }

  const grab = (grip: Grip) => (e: React.PointerEvent) => {
    if (e.button !== 0 || start.current) return
    e.stopPropagation()
    e.currentTarget.setPointerCapture?.(e.pointerId)
    const [x, y] = place(e)
    start.current = { grip, x, y, box: crop, pointer: e.pointerId }
  }
  const pull = (e: React.PointerEvent) => {
    const s = start.current
    if (!s || s.pointer !== e.pointerId) return
    const [x, y] = place(e)
    onCrop(dragBox(s.box, s.grip, (x - s.x) * source.width, (y - s.y) * source.height, source, ratio))
  }
  const letGo = () => (start.current = null)

  const keys = (e: React.KeyboardEvent) => {
    const way = KEYS[e.key]
    if (!way) return
    e.preventDefault()
    const step = Math.max(1, Math.max(source.width, source.height) / (e.altKey ? 1000 : 100))
    onCrop(dragBox(crop, e.shiftKey ? (way[0] ? 'e' : 's') : 'move', way[0] * step, way[1] * step, source, ratio))
  }

  const drawInk = () => {
    const view = ink.current
    const now = stroke.current
    if (!view) return
    view.width = width
    view.height = height
    if (!now || !brush) return
    const ctx = context2d(view)
    ctx.strokeStyle = now.keep ? 'rgba(15, 90, 78, 0.6)' : 'rgba(179, 38, 30, 0.6)'
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.lineWidth = now.size * Math.max(width, height)
    ctx.beginPath()
    now.points.forEach(([x, y], i) => (i ? ctx.lineTo(x * width, y * height) : ctx.moveTo(x * width, y * height)))
    if (now.points.length === 1) ctx.lineTo(now.points[0][0] * width + 0.01, now.points[0][1] * height)
    ctx.stroke()
  }
  const paint = {
    onPointerDown: (e: React.PointerEvent) => {
      if (e.button !== 0 || stroke.current || !brush) return
      e.currentTarget.setPointerCapture?.(e.pointerId)
      stroke.current = { keep: brush.keep, size: brush.size, points: [place(e)] }
      setPointer(place(e))
      drawInk()
    },
    onPointerMove: (e: React.PointerEvent) => {
      setPointer(place(e))
      if (!stroke.current) return
      stroke.current.points.push(place(e))
      drawInk()
    },
    onPointerUp: () => {
      if (stroke.current) onStroke(stroke.current)
      stroke.current = null
      drawInk()
    },
    onPointerCancel: () => {
      stroke.current = null
      drawInk()
    },
    onPointerLeave: () => setPointer(null),
  }

  const left = (crop.x / source.width) * 100
  const top = (crop.y / source.height) * 100
  const w = (crop.w / source.width) * 100
  const h = (crop.h / source.height) * 100

  return (
    <div
      ref={stage}
      className={!brush && mask && background.kind === 'clear' ? 'stage checks' : 'stage'}
      style={{ width: `min(100%, calc(var(--stage-tall) * ${source.width / source.height}))`, aspectRatio: `${source.width} / ${source.height}` }}
    >
      <canvas ref={canvas} role="img" aria-label="Your photo" />
      {brush ? (
        <>
          <canvas ref={ink} className="ink" aria-label="Paint here to fix the cut-out" {...paint} />
          {pointer && (
            <span
              className="brush-dot"
              style={{
                left: `${pointer[0] * 100}%`,
                top: `${pointer[1] * 100}%`,
                width: `${(brush.size * Math.max(source.width, source.height) * 100) / source.width}%`,
                aspectRatio: '1',
              }}
            />
          )}
        </>
      ) : (
        <>
          <span className="crop-out" style={{ left: 0, top: 0, width: '100%', height: `${top}%` }} />
          <span className="crop-out" style={{ left: 0, top: `${top + h}%`, width: '100%', bottom: 0 }} />
          <span className="crop-out" style={{ left: 0, top: `${top}%`, width: `${left}%`, height: `${h}%` }} />
          <span className="crop-out" style={{ left: `${left + w}%`, right: 0, top: `${top}%`, height: `${h}%` }} />
          <div
            className="crop"
            role="application"
            tabIndex={0}
            aria-label="Crop area. Arrow keys move it. Hold Shift with the arrow keys to change its size."
            style={{ left: `${left}%`, top: `${top}%`, width: `${w}%`, height: `${h}%` }}
            onPointerDown={grab('move')}
            onPointerMove={pull}
            onPointerUp={letGo}
            onPointerCancel={letGo}
            onKeyDown={keys}
          >
            <span className="thirds" />
            {GRIPS.map(([grip, x, y, cursor]) => (
              <span
                key={grip}
                className="grip"
                data-grip={grip}
                style={{ left: `${x}%`, top: `${y}%`, cursor }}
                onPointerDown={grab(grip)}
                onPointerMove={pull}
                onPointerUp={letGo}
                onPointerCancel={letGo}
              />
            ))}
          </div>
        </>
      )}
    </div>
  )
}
