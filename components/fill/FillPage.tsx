'use client'

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useWords } from '@/components/shell/Language'
import { OFF, type Answers, type Box } from '@/lib/pdf/fields'
import { SHAPES, SHAPE_LINE, isBlank, moveItem, resizeItem, type Item } from '@/lib/pdf/items'
import { LINE, familyFor, fitText, lettersOf } from '@/lib/pdf/letters'
import { drawToUrl } from '@/lib/thumbs'

type Props = {
  file: File
  page: number
  size: { width: number; height: number }
  close: boolean
  boxes: Box[]
  answers: Answers
  onAnswer: (name: string, answer: string) => void
  items: Item[]
  chosen: number | null
  onChoose: (id: number | null) => void
  onItem: (item: Item) => void
  onRemove: (id: number) => void
  /** Something is waiting to be put on the page by the next press. */
  placing: boolean
  onPlace: (x: number, y: number) => void
  /** An address for an <img> of a signature. */
  urlOf: (picture: File) => string
}

/** One point of the page, as long as it is on screen now. */
const pt = (points: number) => `calc(var(--pt) * ${points})`

/** One page of the PDF, with its boxes to type in and everything that was put on it. */
export function FillPage({ file, page, size, close, boxes, answers, onAnswer, items, chosen, onChoose, onItem, onRemove, placing, onPlace, urlOf }: Props) {
  const w = useWords()
  const paper = useRef<HTMLDivElement>(null)
  const [drawn, setDrawn] = useState<{ page: number; url: string } | null>(null)
  const edge = close ? 3200 : 1900

  useEffect(() => {
    let gone = false
    let made: string | null = null
    drawToUrl(file, page, edge, true)
      .then((url) => {
        made = url
        if (gone) return URL.revokeObjectURL(url)
        setDrawn({ page, url })
      })
      .catch(() => {})
    return () => {
      gone = true
      if (made) URL.revokeObjectURL(made)
    }
  }, [file, page, edge])

  const perPixel = () => size.width / (paper.current?.getBoundingClientRect().width || size.width)
  const press = (e: React.MouseEvent) => {
    if (!placing) return onChoose(null)
    const at = paper.current!.getBoundingClientRect()
    onPlace((e.clientX - at.left) * perPixel(), (e.clientY - at.top) * perPixel())
  }

  return (
    <div className={close ? 'fill-frame close' : 'fill-frame'}>
      {/* Keys reach everything here through the buttons above and the things on the page. */}
      <div
        ref={paper}
        className={placing ? 'paper placing' : 'paper'}
        style={{ aspectRatio: `${size.width} / ${size.height}`, '--pt': `calc(100cqw / ${size.width})`, '--shape': size.width / size.height } as React.CSSProperties}
        onClick={press}
      >
        {drawn?.page === page ? <img src={drawn.url} alt={w.ui.page(page)} /> : <p className="help">{w.ui.openingPage}</p>}
        {boxes.map((box, i) => (
          <FormBox key={i} box={box} answer={answers[box.name] ?? ''} onAnswer={(answer) => onAnswer(box.name, answer)} />
        ))}
        {items.map((item) => (
          <Thing
            key={item.id}
            item={item}
            chosen={item.id === chosen}
            onChoose={() => onChoose(item.id)}
            onLeave={() => onChoose(null)}
            onMove={(x, y) => onItem(moveItem(item, x, y, size))}
            onItem={onItem}
            onRemove={() => onRemove(item.id)}
            perPixel={perPixel}
            urlOf={urlOf}
          />
        ))}
      </div>
    </div>
  )
}

/* ---------- The boxes that came with the form ---------- */

function FormBox({ box, answer, onAnswer }: { box: Box; answer: string; onAnswer: (answer: string) => void }) {
  const place = { left: pt(box.left), top: pt(box.top), width: pt(box.width), height: pt(box.height) }
  const stop = (e: React.MouseEvent) => e.stopPropagation()

  if (box.kind === 'tick' || box.kind === 'pick') {
    return (
      <input
        type={box.kind === 'tick' ? 'checkbox' : 'radio'}
        className="form-box form-tick"
        style={place}
        aria-label={box.kind === 'pick' ? `${box.label}: ${box.on}` : box.label}
        title={box.label}
        // No shared name here, so a pick can be taken back by pressing it again.
        checked={answer === box.on}
        onChange={(e) => onAnswer(e.target.checked ? box.on : OFF)}
        onClick={(e) => {
          e.stopPropagation()
          if (box.kind === 'pick' && answer === box.on) onAnswer(OFF)
        }}
      />
    )
  }

  const shown = box.kind === 'list' ? (box.options.find((o) => o.value === answer)?.label ?? answer) : answer
  const { size } = fitText(shown, box)
  const letters = { ...place, fontSize: pt(size), fontFamily: familyFor(shown), color: box.colour, textAlign: box.align }
  const common = { 'aria-label': box.label, title: box.label, value: answer, onClick: stop }

  if (box.kind === 'list') {
    return (
      <select className="form-box" style={letters} {...common} onChange={(e) => onAnswer(e.target.value)}>
        {!box.options.some((o) => o.value === answer) && <option value={answer}>{answer}</option>}
        {box.options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    )
  }
  if (box.lines) return <textarea className="form-box" style={{ ...letters, lineHeight: LINE }} {...common} maxLength={box.most || undefined} onChange={(e) => onAnswer(e.target.value)} />
  const input = <input type="text" className="form-box" style={box.cells ? { ...letters, ...FULL } : letters} {...common} maxLength={box.most || undefined} onChange={(e) => onAnswer(e.target.value)} />
  if (!box.cells) return input
  // One letter to a cell, as on paper. While typing it is an ordinary box.
  const list = lettersOf(answer).slice(0, box.most)
  const skip = box.align === 'right' ? box.most - list.length : box.align === 'center' ? Math.floor((box.most - list.length) / 2) : 0
  return (
    <div className="form-cells" style={place}>
      {input}
      <div aria-hidden="true" style={{ gridTemplateColumns: `repeat(${box.most}, 1fr)`, fontSize: pt(size), fontFamily: letters.fontFamily, color: box.colour }}>
        {list.map((letter, i) => (
          <span key={i} style={i ? undefined : { gridColumnStart: skip + 1 }}>
            {letter}
          </span>
        ))}
      </div>
    </div>
  )
}
const FULL = { left: 0, top: 0, width: '100%', height: '100%' }

/* ---------- What people put on the page ---------- */

const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }

type ThingProps = {
  item: Item
  chosen: boolean
  onChoose: () => void
  onLeave: () => void
  onMove: (x: number, y: number) => void
  onItem: (item: Item) => void
  onRemove: () => void
  perPixel: () => number
  urlOf: (picture: File) => string
}

/** Drag to move, pull the dot to resize. Arrow keys move it too. */
function Thing({ item, chosen, onChoose, onLeave, onMove, onItem, onRemove, perPixel, urlOf }: ThingProps) {
  const words = useWords().fill
  const [typing, setTyping] = useState(isBlank(item))
  const frame = useRef<HTMLDivElement>(null)
  const text = useRef<HTMLTextAreaElement>(null)
  const held = useRef<{ x: number; y: number; item: Item; size: boolean; moved: boolean; pointer: number } | null>(null)
  const open = typing && chosen

  // At once, and not a moment later, or a phone does not bring up its keyboard.
  useLayoutEffect(() => {
    if (open) text.current?.focus({ preventScroll: true })
  }, [open])

  const grab = (size: boolean) => (e: React.PointerEvent) => {
    if (e.button !== 0 || held.current) return
    e.stopPropagation()
    if (!size && e.target === text.current && open) return
    e.currentTarget.setPointerCapture?.(e.pointerId)
    held.current = { x: e.clientX, y: e.clientY, item, size, moved: false, pointer: e.pointerId }
    onChoose()
  }
  const pull = (e: React.PointerEvent) => {
    const h = held.current
    if (!h || h.pointer !== e.pointerId) return
    const [dx, dy] = [e.clientX - h.x, e.clientY - h.y]
    if (!h.moved && Math.hypot(dx, dy) < 4) return
    h.moved = true
    const scale = perPixel()
    if (!h.size) return onMove(h.item.x + dx * scale, h.item.y + dy * scale)
    const box = frame.current!.getBoundingClientRect()
    const reach = (x: number, y: number) => Math.max(1, x - box.left + y - box.top)
    onItem(resizeItem(h.item, reach(e.clientX, e.clientY) / reach(h.x, h.y)))
  }
  const letGo = () => {
    const h = held.current
    held.current = null
    if (h && !h.moved && !h.size) setTyping(true)
  }
  const keys = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      if (open) setTyping(false)
      else onLeave()
      return frame.current?.focus({ preventScroll: true })
    }
    if (open) return
    const way = ARROWS[e.key]
    if (way) onMove(item.x + way[0] * (e.shiftKey ? 10 : 1), item.y + way[1] * (e.shiftKey ? 10 : 1))
    else if (e.key === '+' || e.key === '=') onItem(resizeItem(item, 1.1))
    else if (e.key === '-') onItem(resizeItem(item, 1 / 1.1))
    else if (e.key === 'Delete' || e.key === 'Backspace') onRemove()
    else if (e.key === 'Enter') setTyping(true)
    else return
    e.preventDefault()
  }
  const drag = { onPointerMove: pull, onPointerUp: letGo, onPointerCancel: () => (held.current = null) }

  const name = item.kind === 'text' ? `${words.text}: ${item.text}` : item.kind === 'picture' ? words.signature : words[item.kind]
  const box = item.kind === 'text' ? {} : item.kind === 'picture' ? { width: pt(item.width), height: pt(item.height) } : { width: pt(item.size), height: pt(item.size) }
  return (
    <div
      ref={frame}
      className={chosen ? 'thing on' : 'thing'}
      role="group"
      tabIndex={0}
      aria-label={name}
      aria-roledescription={words.movable}
      style={{ left: pt(item.x), top: pt(item.y), ...box }}
      onPointerDown={grab(false)}
      {...drag}
      onClick={(e) => e.stopPropagation()}
      onFocus={() => !chosen && onChoose()}
      onKeyDown={keys}
    >
      {item.kind === 'text' ? (
        // The hidden copy gives the box its size, so it grows while someone types.
        <div className={open ? 'thing-text open' : 'thing-text'} style={{ fontSize: pt(item.size), fontFamily: familyFor(item.text), color: item.colour, lineHeight: LINE }}>
          <span aria-hidden="true">{`${item.text}\u200b`}</span>
          <textarea
            ref={text}
            aria-label={words.typeHere}
            tabIndex={-1}
            rows={1}
            value={item.text}
            onChange={(e) => onItem({ ...item, text: e.target.value })}
            onBlur={() => setTyping(false)}
          />
        </div>
      ) : item.kind === 'picture' ? (
        <img src={urlOf(item.picture)} alt="" draggable={false} />
      ) : (
        <svg viewBox="0 0 24 24" fill="none" stroke={item.colour} strokeWidth={SHAPE_LINE} strokeLinecap="round" aria-hidden="true">
          <path d={SHAPES[item.kind]} />
        </svg>
      )}
      {chosen && <span className="grip" onPointerDown={grab(true)} {...drag} />}
    </div>
  )
}
