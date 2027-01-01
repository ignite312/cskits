'use client'

import { useEffect, useRef, useState } from 'react'
import { useWords } from '@/components/shell/Language'
import { FileAct } from '@/components/ui/DropCircle'
import { Trouble } from '@/components/ui/Feedback'
import { Act, Icon } from '@/components/ui/Icon'
import { TabPanel, Tabs } from '@/components/ui/Tabs'
import { useDialog } from '@/hooks/useDialog'
import { useMade } from '@/hooks/useMade'
import { context2d, type AnyCanvas } from '@/lib/canvas'
import { friendly } from '@/lib/errors'
import { ACCEPT_IMAGE } from '@/lib/files'
import { PAD_SHAPE, drawLines, openPaper, signByHand, signByName, signFromPaper, type Line } from '@/lib/image/sign'
import type { Said } from '@/lib/words'
import { InkActs } from './InkActs'
import { hand } from './hand'

type Way = 'draw' | 'type' | 'photo'

/** Makes a signature: drawn, typed, or lifted from a photo. `onUse` also hears whether a key was pressed instead of the mouse. */
export function SignDialog({ colour, onColour, onUse, onClose }: { colour: string; onColour: (colour: string) => void; onUse: (sign: File, byKey: boolean) => void; onClose: () => void }) {
  const w = useWords()
  const words = w.fill
  const dialog = useDialog()
  const [way, setWay] = useState<Way>('draw')
  const [lines, setLines] = useState<Line[]>([])
  const [name, setName] = useState('')
  const [paper, setPaper] = useState<{ canvas: AnyCanvas; id: number } | null>(null)
  const [strength, setStrength] = useState(0.5)
  const [problem, setProblem] = useState<Said | null>(null)
  const [url, setUrl] = useState<string | null>(null)
  const lifted = useMade(paper && `${paper.id} ${strength}`, () => signFromPaper(paper!.canvas, strength), 120)

  useEffect(() => {
    if (!lifted.value) return setUrl(null)
    const next = URL.createObjectURL(lifted.value)
    setUrl(next)
    return () => URL.revokeObjectURL(next)
  }, [lifted.value])

  const choose = async ([file]: File[]) => {
    setProblem(null)
    try {
      const canvas = await openPaper(file)
      setPaper((old) => ({ canvas, id: (old?.id ?? 0) + 1 }))
    } catch (error) {
      setProblem(friendly(error))
    }
  }

  const ready = way === 'draw' ? lines.length > 0 : way === 'type' ? Boolean(name.trim()) : Boolean(lifted.value && !lifted.stale)
  const use = async (e: React.MouseEvent) => {
    const byKey = e.detail === 0
    setProblem(null)
    try {
      onUse(way === 'draw' ? await signByHand(lines, colour) : way === 'type' ? await signByName(name.trim(), hand.style.fontFamily, colour) : lifted.value!, byKey)
    } catch (error) {
      setProblem(friendly(error))
    }
  }

  return (
    <dialog
      ref={dialog}
      className="viewer"
      aria-label={words.signTitle}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
    >
      <div className="sign-room stack tight">
        <div className="viewer-row">
          <h2>{words.signTitle}</h2>
          <Act icon="close" onClick={onClose}>
            {w.ui.close}
          </Act>
        </div>
        <Tabs
          id="sign"
          label={words.signTitle}
          tabs={[
            { value: 'draw', label: words.draw, icon: 'sign' },
            { value: 'type', label: words.type, icon: 'text' },
            { value: 'photo', label: words.photo, icon: 'photo' },
          ]}
          value={way}
          onChange={setWay}
        />
        <TabPanel id="sign" value="draw" open={way === 'draw'}>
          <Pad lines={lines} colour={colour} onLine={(line) => setLines((old) => [...old, line])} />
          <div className="acts">
            <InkActs value={colour} onChange={onColour} />
            <Act icon="undo" disabled={!lines.length} onClick={() => setLines(lines.slice(0, -1))}>
              {w.ui.undo}
            </Act>
            <Act icon="trash" disabled={!lines.length} onClick={() => setLines([])}>
              {words.again}
            </Act>
          </div>
        </TabPanel>
        <TabPanel id="sign" value="type" open={way === 'type'}>
          <div className="stack tight">
            <label className="field">
              <span>{words.yourName}</span>
              <input className="input" value={name} maxLength={60} autoComplete="name" onChange={(e) => setName(e.target.value)} />
            </label>
            {way === 'type' && (
              <p className="sign-name" style={{ ...hand.style, color: colour }} aria-hidden="true">
                {name.trim() || words.yourName}
              </p>
            )}
            <div className="acts">
              <InkActs value={colour} onChange={onColour} />
            </div>
          </div>
        </TabPanel>
        <TabPanel id="sign" value="photo" open={way === 'photo'}>
          <div className="stack tight">
            <p className="help">{words.photoHelp}</p>
            <FileAct accept={ACCEPT_IMAGE} multiple={false} onFiles={choose}>
              {paper ? words.otherPhoto : words.choosePhoto}
            </FileAct>
            {url && (
              <div className="sign-photo">
                <img src={url} alt={words.signature} className={lifted.stale ? 'stale' : undefined} />
              </div>
            )}
            {paper && (
              <label className="field">
                <span>{w.background.inkAmount}</span>
                <input className="range" type="range" min={0} max={1} step={0.05} value={strength} onChange={(e) => setStrength(Number(e.target.value))} />
              </label>
            )}
          </div>
        </TabPanel>
        <Trouble said={problem ?? (way === 'photo' && lifted.problem)} />
        <button type="button" className="main-button" disabled={!ready} onClick={use}>
          <Icon name="check" />
          {words.use}
        </button>
        <p className="help">{words.onlyPicture}</p>
      </div>
    </dialog>
  )
}

/** The place to draw with a finger, a pen or the mouse. */
function Pad({ lines, colour, onLine }: { lines: Line[]; colour: string; onLine: (line: Line) => void }) {
  const { fill } = useWords()
  const view = useRef<HTMLCanvasElement>(null)
  const now = useRef<{ line: Line; pointer: number } | null>(null)
  const all = useRef(() => {})

  all.current = () => {
    const canvas = view.current
    if (!canvas) return
    const wide = Math.round((canvas.clientWidth || 600) * Math.min(3, window.devicePixelRatio || 1))
    canvas.width = wide
    canvas.height = Math.round(wide / PAD_SHAPE)
    drawLines(context2d(canvas), now.current ? [...lines, now.current.line] : lines, wide, colour)
  }
  useEffect(() => all.current(), [lines, colour])
  useEffect(() => {
    const again = () => all.current()
    window.addEventListener('resize', again)
    return () => window.removeEventListener('resize', again)
  }, [])

  const add = (e: React.PointerEvent) => {
    const box = view.current!.getBoundingClientRect()
    const steps = e.nativeEvent.getCoalescedEvents?.() ?? []
    for (const step of steps.length ? steps : [e]) now.current!.line.push([(step.clientX - box.left) / box.width, (step.clientY - box.top) / box.width])
    all.current()
  }
  const end = () => {
    if (now.current) onLine(now.current.line)
    now.current = null
  }
  return (
    <div className="pad" style={{ aspectRatio: PAD_SHAPE }}>
      <canvas
        ref={view}
        role="img"
        aria-label={fill.pad}
        onPointerDown={(e) => {
          if (e.button !== 0 || now.current) return
          e.currentTarget.setPointerCapture?.(e.pointerId)
          now.current = { line: [], pointer: e.pointerId }
          add(e)
        }}
        onPointerMove={(e) => now.current?.pointer === e.pointerId && add(e)}
        onPointerUp={end}
        onPointerCancel={end}
      />
      {!lines.length && <p className="help">{fill.pad}</p>}
    </div>
  )
}
