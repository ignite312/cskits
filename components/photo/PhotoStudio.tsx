'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useOpenTool, useSentFiles } from '@/components/shell/Handoff'
import { FileLink } from '@/components/ui/DropCircle'
import { Problem } from '@/components/ui/Feedback'
import { PageDrop } from '@/components/ui/PageDrop'
import { Start, ToolHead } from '@/components/ui/ToolPage'
import { useLeaveWarning } from '@/hooks/useLeaveWarning'
import { releaseCanvas, type AnyCanvas } from '@/lib/canvas'
import { downloadBlob } from '@/lib/download'
import { ACCEPT_IMAGE, baseName, formatBytes, isImageFile } from '@/lib/files'
import { largestBox, reshape, turnBox, turnPoint, type Box, type Turn } from '@/lib/image/crop'
import type { Method } from '@/lib/image/cutout'
import { decodeToCanvas } from '@/lib/image/decode'
import { encodePhoto, type Encoded, type PhotoFormat } from '@/lib/image/encode'
import { PRESETS } from '@/lib/image/presets'
import { isExact, lockedRatio, printDpi, readNumber, resultPixels, sizingFor, START_SIZE, type Sizing } from '@/lib/image/sizing'
import { findPerson, loadPersonWeights, makeMask, paintStrokes, renderPhoto, turnCanvas, type Background, type Stroke } from '@/lib/image/studio'
import { makeSheet, planSheet, type Paper } from '@/lib/pdf/sheet'
import { BackgroundPanel, type Brush, type Kind } from './BackgroundPanel'
import { SizePanel } from './SizePanel'
import { Stage } from './Stage'

type Photo = { name: string; source: AnyCanvas; /** Last box set by hand. */ anchor: Box | null; strokes: Stroke[] }
type Ready = Encoded & { url: string; width: number; height: number }

const nextFrame = () => new Promise((resolve) => setTimeout(resolve, 30))

export function PhotoStudio() {
  const [photo, setPhoto] = useState<Photo | null>(null)
  const [size, setSize] = useState<Sizing>(START_SIZE)
  const [kind, setKind] = useState<Kind>('keep')
  const [colour, setColour] = useState('#ffffff')
  const [picture, setPicture] = useState<AnyCanvas | null>(null)
  const [method, setMethod] = useState<Method>('person')
  const [amount, setAmount] = useState(0.5)
  const [mask, setMask] = useState<AnyCanvas | null>(null)
  const [finding, setFinding] = useState(false)
  const [cutProblem, setCutProblem] = useState<string | null>(null)
  const [brush, setBrush] = useState<Brush | null>(null)
  const [format, setFormat] = useState<PhotoFormat>('jpg')
  const [limit, setLimit] = useState('')
  const [ready, setReady] = useState<Ready | null>(null)
  const [working, setWorking] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const [saved, setSaved] = useState<{ blob: Blob; name: string } | null>(null)
  const person = useRef<{ source: AnyCanvas; map: Float32Array; found: boolean } | null>(null)
  const openTool = useOpenTool()

  useLeaveWarning(Boolean(photo && (photo.anchor || photo.strokes.length) && !saved))

  const add = async (files: File[]) => {
    const file = files.find(isImageFile)
    if (!file) return setProblem('That is not a picture. This tool opens JPG, PNG, WebP and other photos.')
    try {
      const source = await decodeToCanvas(file, file.name)
      setPhoto({ name: file.name, source, anchor: null, strokes: [] })
      setMask(null)
      setBrush(null)
      setSaved(null)
      setProblem(files.length > 1 ? `This tool works on one picture at a time, so only ${file.name} was opened.` : null)
    } catch (error) {
      setProblem((error as Error).message)
    }
  }
  useSentFiles('photo', add)

  const source = photo?.source ?? null
  const ratio = lockedRatio(size)
  const anchor = photo?.anchor
  const crop = useMemo<Box | null>(() => {
    if (!source) return null
    return anchor ? reshape(anchor, source, ratio) : largestBox(source, ratio)
  }, [source, anchor, ratio])
  const pixels = crop && resultPixels(size, crop)
  const wide = pixels?.width
  const tall = pixels?.height

  // Find the outline again whenever the photo or the way of finding it changes.
  const cutting = kind !== 'keep'
  useEffect(() => {
    if (!source || !cutting) return
    let gone = false
    const find = async () => {
      setFinding(true)
      setCutProblem(null)
      try {
        let map: Float32Array | null = null
        if (method === 'person') {
          const net = await loadPersonWeights()
          await nextFrame()
          if (gone) return
          if (person.current?.source !== source) person.current = { source, ...findPerson(source, net) }
          map = person.current.map
          if (!person.current.found) setCutProblem('No person was found here. Try “Something on a plain background”.')
        }
        const next = await makeMask(source, method, amount, map)
        if (!gone) setMask(next)
      } catch (error) {
        if (!gone) setCutProblem((error as Error).message)
      } finally {
        if (!gone) setFinding(false)
      }
    }
    const timer = setTimeout(find, 120)
    return () => {
      gone = true
      clearTimeout(timer)
    }
  }, [source, cutting, method, amount])

  const strokes = photo?.strokes
  const cut = useMemo(() => (mask && cutting ? (strokes?.length ? paintStrokes(mask, strokes) : mask) : null), [mask, cutting, strokes])
  const background = useMemo<Background>(() => {
    if (kind === 'colour') return { kind, colour }
    if (kind === 'picture') return picture ? { kind, picture } : { kind: 'clear' }
    return { kind }
  }, [kind, colour, picture])

  const maxBytes = readNumber(limit) > 0 ? readNumber(limit) * 1000 : null
  const dpi = printDpi(size)
  // Very large pictures take a while to pack, so those wait for the Save button.
  const heavy = Boolean(wide && tall && wide * tall > 4_000_000 && (format === 'png' || maxBytes))
  const waitingForCut = cutting && (finding || !cut)

  const make = useCallback(async (): Promise<Encoded> => {
    const canvas = renderPhoto(source!, cut, crop!, wide!, tall!, background)
    try {
      return await encodePhoto(canvas, format, maxBytes, dpi)
    } finally {
      releaseCanvas(canvas)
    }
  }, [source, cut, crop, wide, tall, background, format, maxBytes, dpi])

  // The size shown is the size of the real file, so make it each time something changes.
  useEffect(() => {
    setReady(null)
    setSaved(null)
    if (!source || !wide || !tall || waitingForCut || heavy) return
    let gone = false
    let url = ''
    const timer = setTimeout(async () => {
      try {
        const result = await make()
        if (gone) return
        url = URL.createObjectURL(result.blob)
        setReady({ ...result, url, width: wide, height: tall })
        setProblem(null)
      } catch (error) {
        if (!gone) setProblem((error as Error).message)
      }
    }, 300)
    return () => {
      gone = true
      clearTimeout(timer)
      if (url) URL.revokeObjectURL(url)
    }
  }, [make, source, wide, tall, waitingForCut, heavy])

  const choose = (choice: string) => {
    setSize((now) => {
      const next = sizingFor(choice, now)
      // Starting to type a size is easier from the size the crop has now.
      if (choice === 'own' && !isExact(now) && wide && tall) return { ...next, width: String(wide), height: String(tall) }
      return next
    })
    const preset = PRESETS.find((p) => p.id === choice)
    if (!preset) return
    setLimit(preset.maxKB ? String(preset.maxKB) : '')
    if (preset.format) setFormat(preset.format)
    setMethod(choice === 'bd-sign' ? 'ink' : 'person')
  }
  const chooseKind = (next: Kind) => {
    setKind(next)
    if (next === 'keep') setBrush(null)
    if (next === 'clear' && format === 'jpg') setFormat('png')
  }
  const turn = (way: Turn) =>
    setPhoto((now) => {
      if (!now) return now
      return {
        ...now,
        source: turnCanvas(now.source, way),
        anchor: now.anchor && turnBox(now.anchor, now.source, way),
        strokes: now.strokes.map((s) => ({ ...s, points: s.points.map((p) => turnPoint(p, way)) })),
      }
    })
  const turnPhoto = (way: Turn) => {
    setMask(null)
    turn(way)
  }

  const fileName = `${baseName(photo?.name ?? 'photo')}-${wide}x${tall}.${format}`
  const save = async () => {
    setWorking(true)
    await nextFrame()
    try {
      const result = ready ?? (await make())
      downloadBlob(result.blob, fileName)
      setSaved({ blob: result.blob, name: fileName })
      setProblem(result.fits ? null : 'This is the smallest this picture can be at this size. It is still over your limit.')
    } catch (error) {
      setProblem((error as Error).message)
    } finally {
      setWorking(false)
    }
  }

  const points = (px: number) => (px / dpi) * 72
  const sheets = (['a4', '4x6'] as Paper[])
    .map((paper) => ({ paper, count: wide && tall ? planSheet(paper, points(wide), points(tall)).count : 0 }))
    .filter((s) => s.count > 1)
  const printable = isExact(size) && dpi >= 200 && method !== 'ink' && sheets.length > 0
  const saveSheet = async (paper: Paper) => {
    setWorking(true)
    await nextFrame()
    try {
      const canvas = renderPhoto(source!, cut, crop!, wide!, tall!, background)
      const { blob } = await encodePhoto(canvas, 'jpg', null, dpi)
      releaseCanvas(canvas)
      const sheet = await makeSheet(new Uint8Array(await blob.arrayBuffer()), paper, points(wide!), points(tall!))
      downloadBlob(sheet.blob, `${baseName(photo!.name)}-${paper}-sheet.pdf`)
    } catch (error) {
      setProblem((error as Error).message)
    } finally {
      setWorking(false)
    }
  }

  if (!photo || !crop) {
    return (
      <div className="wrap tool">
        <PageDrop onFiles={add}>Drop to open</PageDrop>
        <ToolHead title="Photo studio">Get a photo ready for a form, a profile or print.</ToolHead>
        <Start
          drop={{ title: 'Choose a photo', hint: 'JPG, PNG, WebP. You can paste one too.', accept: ACCEPT_IMAGE, multiple: false, onFiles: add }}
          problem={<Problem>{problem}</Problem>}
          points={[
            ['Exact size', 'in pixels, mm or inches, with ready sizes for job forms, passports and visas.'],
            ['New background', 'white, any colour, blurred, your own picture, or nothing at all.'],
            ['Under the limit', 'type the KB a form allows and get the best quality that fits.'],
          ]}
        />
      </div>
    )
  }

  return (
    <div className="wrap tool">
      <PageDrop onFiles={add}>Drop to open instead</PageDrop>
      <ToolHead title="Photo studio">
        {photo.source.width} × {photo.source.height} pixels in {photo.name}
      </ToolHead>
      <div className="studio">
        <div className="stage-side stack">
          <Stage
            source={photo.source}
            mask={cut}
            background={background}
            crop={crop}
            ratio={ratio}
            brush={cut ? brush : null}
            onCrop={(box) => setPhoto((now) => now && { ...now, anchor: box })}
            onStroke={(stroke) => setPhoto((now) => now && { ...now, strokes: [...now.strokes, stroke] })}
          />
          <div className="links centre">
            <button type="button" className="link" onClick={() => turnPhoto('left')}>
              Turn left
            </button>
            <button type="button" className="link" onClick={() => turnPhoto('right')}>
              Turn right
            </button>
            <button type="button" className="link" onClick={() => turnPhoto('mirror')}>
              Mirror
            </button>
            <button type="button" className="link" disabled={!photo.anchor} onClick={() => setPhoto({ ...photo, anchor: null })}>
              Biggest crop
            </button>
            <FileLink accept={ACCEPT_IMAGE} multiple={false} onFiles={add}>
              Open another photo
            </FileLink>
          </div>
        </div>

        <div className="panel">
          <SizePanel size={size} result={pixels} crop={crop} onChoose={choose} onChange={setSize} />
          <BackgroundPanel
            kind={kind}
            colour={colour}
            hasPicture={Boolean(picture)}
            method={method}
            amount={amount}
            busy={finding}
            problem={cutProblem}
            brush={brush}
            strokes={photo.strokes.length}
            onKind={chooseKind}
            onColour={setColour}
            onPicture={async (file) => {
              try {
                setPicture(await decodeToCanvas(file, file.name))
              } catch (error) {
                setCutProblem((error as Error).message)
              }
            }}
            onMethod={setMethod}
            onAmount={setAmount}
            onBrush={setBrush}
            onUndo={() => setPhoto({ ...photo, strokes: photo.strokes.slice(0, -1) })}
          />
          <section className="stack">
            <h2>File</h2>
            <div className="pair two-up">
              <label className="field">
                <span>Kind of file</span>
                <select className="input" value={format} onChange={(e) => setFormat(e.target.value as PhotoFormat)}>
                  <option value="jpg">JPG</option>
                  <option value="png">PNG</option>
                  <option value="webp">WebP</option>
                </select>
              </label>
              <label className="field">
                <span>No bigger than, in KB</span>
                <input className="input" inputMode="numeric" placeholder="No limit" value={limit} onChange={(e) => setLimit(e.target.value)} />
              </label>
            </div>
            {kind === 'clear' && format === 'jpg' && <p className="notice">JPG can’t hold an empty background, so it turns white. Choose PNG to keep it empty.</p>}
            {cutting && isExact(size) && method === 'person' && (
              <p className="help">Some offices, the US State Department among them, refuse photos that were edited. For those, retake the photo in front of a plain wall.</p>
            )}
            {ready && (
              <div className="result">
                {/* A made file, not a site picture, so next/image has nothing to add. */}
                <img src={ready.url} alt="The finished picture" className={kind === 'clear' && format !== 'jpg' ? 'checks' : undefined} />
                <div>
                  <p className="big">{formatBytes(ready.blob.size)}</p>
                  <p className="help">
                    {ready.width} × {ready.height} pixels
                  </p>
                </div>
              </div>
            )}
            {ready && !ready.fits && <Problem>This is the smallest this picture can be at this size. Make the width and height smaller to fit your limit.</Problem>}
            {printable && (
              <div>
                <p className="help">Need prints? Save a sheet to print at full size:</p>
                <div className="links">
                  {sheets.map(({ paper, count }) => (
                    <button key={paper} type="button" className="link" disabled={working || waitingForCut} onClick={() => saveSheet(paper)}>
                      {count} on {paper === 'a4' ? 'A4' : '4 × 6 inch paper'}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </section>
        </div>
      </div>

      <div className="bar">
        <div className="grow">
          <Problem>{problem}</Problem>
          {saved ? (
            <p role="status">
              Saved {saved.name}.{' '}
              <button type="button" className="link" onClick={() => openTool('merge', [new File([saved.blob], saved.name, { type: saved.blob.type })])}>
                Put it in a PDF
              </button>
            </p>
          ) : (
            !problem && <p role="status">{ready ? `${ready.width} × ${ready.height} pixels, ${formatBytes(ready.blob.size)}` : heavy ? 'The file size shows after you save.' : pixels ? 'Getting the picture ready' : ''}</p>
          )}
        </div>
        <button type="button" className="main-button" disabled={!pixels || working || waitingForCut || (!ready && !heavy)} onClick={save}>
          {working ? 'Saving' : 'Save the picture'}
        </button>
      </div>
    </div>
  )
}
