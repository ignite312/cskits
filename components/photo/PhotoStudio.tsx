'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useOpenTool, useRecentFiles, useSentFiles } from '@/components/shell/Handoff'
import { FileAct } from '@/components/ui/DropCircle'
import { Problem } from '@/components/ui/Feedback'
import { Act, Icon } from '@/components/ui/Icon'
import { PageDrop } from '@/components/ui/PageDrop'
import { SaveBar } from '@/components/ui/SaveBar'
import { TabPanel, Tabs } from '@/components/ui/Tabs'
import { Start, ToolHead } from '@/components/ui/ToolPage'
import { useLeaveWarning } from '@/hooks/useLeaveWarning'
import { releaseCanvas, type AnyCanvas } from '@/lib/canvas'
import { downloadBlob } from '@/lib/download'
import { friendly } from '@/lib/errors'
import { ACCEPT_IMAGE, baseName, formatBytes, isImageFile } from '@/lib/files'
import { largestBox, reshape, turnBox, turnPoint, type Box, type Turn } from '@/lib/image/crop'
import type { Method } from '@/lib/image/cutout'
import { decodeToCanvas } from '@/lib/image/decode'
import { encodePhoto, type Encoded, type PhotoFormat } from '@/lib/image/encode'
import { PRESETS } from '@/lib/image/presets'
import { isExact, lockedRatio, printDpi, readNumber, resultPixels, sizingFor, START_SIZE, type Sizing } from '@/lib/image/sizing'
import { findPerson, loadPersonWeights, makeMask, paintStrokes, renderPhoto, turnCanvas, type Background, type CutOut, type Stroke } from '@/lib/image/studio'
import { makeSheet, planSheet, type Paper } from '@/lib/pdf/sheet'
import { TOOLS } from '@/lib/tools'
import { BackgroundPanel, type Brush, type Kind } from './BackgroundPanel'
import { Finished, type Ready } from './Finished'
import { SizePanel, type Way } from './SizePanel'
import { Stage } from './Stage'

type Photo = { name: string; source: AnyCanvas; /** Last box set by hand. */ anchor: Box | null; strokes: Stroke[] }
type Tab = 'size' | 'background' | 'file'
type Door = 'photo' | 'form' | 'background'

const WAY: Record<Door, Way> = { photo: 'resize', form: 'ready', background: 'resize' }

const nextFrame = () => new Promise((resolve) => setTimeout(resolve, 30))

/** One studio behind three doors. Each opens it at the part people came for. */
export function PhotoStudio({ door = 'photo' }: { door?: Door }) {
  const tool = TOOLS[door]
  const [tab, setTab] = useState<Tab>(door === 'background' ? 'background' : 'size')
  const [view, setView] = useState<'edit' | 'preview'>('edit')
  const [photo, setPhoto] = useState<Photo | null>(null)
  const [size, setSize] = useState<Sizing>(START_SIZE)
  const [kind, setKind] = useState<Kind>(door === 'background' ? 'colour' : 'keep')
  const [colour, setColour] = useState('#ffffff')
  const [picture, setPicture] = useState<AnyCanvas | null>(null)
  const [method, setMethod] = useState<Method>('person')
  /** Null until the slider is moved by hand, so each photo gets the amount that suits it. */
  const [amount, setAmount] = useState<number | null>(null)
  const [cutOut, setCutOut] = useState<CutOut | null>(null)
  /** Nobody was in this photo, so it is cut out as a thing on a plain background. The next photo starts fresh. */
  const [nobody, setNobody] = useState(false)
  const [finding, setFinding] = useState(false)
  const [cutProblem, setCutProblem] = useState<string | null>(null)
  const [brush, setBrush] = useState<Brush | null>(null)
  const [format, setFormat] = useState<PhotoFormat>('jpg')
  const [limit, setLimit] = useState('')
  const [ready, setReady] = useState<Ready | null>(null)
  /** The finished picture on screen no longer matches the settings. */
  const [stale, setStale] = useState(true)
  const [working, setWorking] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const [saved, setSaved] = useState<{ blob: Blob; name: string } | null>(null)
  /** PNG was picked for an empty background, not by hand, so it goes back to JPG afterwards. */
  const lentPng = useRef(false)
  const person = useRef<{ source: AnyCanvas; map: Float32Array; found: boolean } | null>(null)
  const openTool = useOpenTool()
  const { remember } = useRecentFiles()

  useLeaveWarning(Boolean(photo && (photo.anchor || photo.strokes.length) && !saved))

  const chooseMethod = (next: Method) => {
    setMethod(next)
    setNobody(false)
    setAmount(null)
  }

  const add = async (files: File[]) => {
    const file = files.find(isImageFile)
    if (!file) return setProblem('That is not a picture. This opens JPG, PNG, WebP and other photos.')
    try {
      const source = await decodeToCanvas(file, file.name)
      setPhoto({ name: file.name, source, anchor: null, strokes: [] })
      remember([file])
      setCutOut(null)
      setBrush(null)
      setAmount(null)
      if (nobody) chooseMethod('person')
      setReady(null)
      setView('edit')
      setSaved(null)
      setProblem(files.length > 1 ? `This works on one photo at a time, so only ${file.name} was opened.` : null)
    } catch (error) {
      setProblem(friendly(error))
    }
  }
  useSentFiles(door, add)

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
          if (!person.current.found) {
            setMethod('plain')
            setNobody(true)
            setAmount(null)
            return
          }
        }
        const next = await makeMask(source, method, amount, map)
        if (!gone) setCutOut(next)
      } catch (error) {
        if (!gone) setCutProblem(friendly(error))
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

  const mask = cutOut?.mask ?? null
  const strokes = photo?.strokes
  const cut = useMemo(() => (mask && cutting ? (strokes?.length ? paintStrokes(mask, strokes) : mask) : null), [mask, cutting, strokes])
  const background = useMemo<Background>(() => {
    if (kind === 'colour') return { kind, colour }
    if (kind === 'picture') return picture ? { kind, picture } : { kind: 'clear' }
    return { kind }
  }, [kind, colour, picture])

  const cutNote =
    cutOut && !cutOut.plain
      ? `${nobody ? 'No person was found, and this' : 'This'} background is not plain enough to take away by itself. Move the slider, or rub the background out by hand.`
      : nobody
        ? 'No person was found here, so the plain background is taken away instead.'
        : null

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

  // The preview and its size come from the real file, so make it each time something changes.
  const waitForSave = heavy && view === 'edit'
  useEffect(() => {
    setStale(true)
    setSaved(null)
    if (!source || !wide || !tall || waitingForCut || waitForSave) return
    let gone = false
    const timer = setTimeout(async () => {
      try {
        const { blob, fits } = await make()
        if (gone) return
        setReady({ blob, fits, url: URL.createObjectURL(blob), width: wide, height: tall })
        setStale(false)
        setProblem(null)
      } catch (error) {
        if (!gone) setProblem(friendly(error))
      }
    }, 300)
    return () => {
      gone = true
      clearTimeout(timer)
    }
  }, [make, source, wide, tall, waitingForCut, waitForSave])
  useEffect(() => () => void (ready && URL.revokeObjectURL(ready.url)), [ready])
  const fresh = ready && !stale ? ready : null

  const chooseFormat = (next: PhotoFormat) => {
    lentPng.current = false
    setFormat(next)
  }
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
    if (preset.format) chooseFormat(preset.format)
    chooseMethod(choice === 'bd-sign' ? 'ink' : 'person')
  }
  const chooseKind = (next: Kind) => {
    setKind(next)
    setBrush(null)
    if (next === 'clear' && format === 'jpg') {
      setFormat('png')
      lentPng.current = true
    } else if (next !== 'clear' && lentPng.current) {
      chooseFormat('jpg')
    }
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
    setCutOut(null)
    turn(way)
  }

  const fileName = `${baseName(photo?.name ?? 'photo')}-${wide}x${tall}.${format}`
  const save = async () => {
    setWorking(true)
    await nextFrame()
    try {
      const result = fresh ?? (await make())
      downloadBlob(result.blob, fileName)
      setSaved({ blob: result.blob, name: fileName })
      setProblem(result.fits ? null : 'This is the smallest this picture can be at this size. It is still over your limit.')
    } catch (error) {
      setProblem(friendly(error))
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
      setProblem(friendly(error))
    } finally {
      setWorking(false)
    }
  }

  if (!photo || !crop) {
    return (
      <div className="wrap tool">
        <PageDrop onFiles={add}>Drop to open</PageDrop>
        <ToolHead tool={tool}>{tool.line}.</ToolHead>
        <Start
          drop={{ title: 'Choose a photo', hint: 'JPG, PNG, WebP. You can paste one too.', accept: ACCEPT_IMAGE, multiple: false, onFiles: add }}
          fits={isImageFile}
          problem={<Problem>{problem}</Problem>}
          points={[
            ['Exact size', 'in pixels, mm, inches or percent, with ready sizes for job forms, passports and visas.'],
            ['New background', 'white, any colour, blurred, your own photo, or none at all.'],
            ['See it first', 'with its real size in KB, before you save.'],
          ]}
        />
      </div>
    )
  }

  const summary = fresh ? `${fresh.width} × ${fresh.height} pixels, ${formatBytes(fresh.blob.size)}` : waitForSave ? 'Open the preview to see the file size.' : pixels ? 'Getting the picture ready' : ''

  return (
    <div className="wrap tool">
      <PageDrop onFiles={add}>Drop to open instead</PageDrop>
      <ToolHead tool={tool}>
        {photo.name}, {photo.source.width} × {photo.source.height} pixels
      </ToolHead>
      <div className="studio">
        <div className="stage-side">
          <Tabs
            id="view"
            label="Edit or preview"
            plain
            value={view}
            onChange={setView}
            tabs={[
              { value: 'edit', label: 'Edit', icon: 'edit' },
              { value: 'preview', label: 'Preview', icon: 'eye' },
            ]}
          />
          <TabPanel id="view" value="preview" open={view === 'preview'}>
            {view === 'preview' && <Finished ready={ready} stale={stale} clear={kind === 'clear' && format !== 'jpg'} />}
          </TabPanel>
          <TabPanel id="view" value="edit" open={view === 'edit'}>
            <div className="stage-room">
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
            </div>
            <div className="acts centre packed">
              <Act icon="left" onClick={() => turnPhoto('left')}>
                Turn left
              </Act>
              <Act icon="right" onClick={() => turnPhoto('right')}>
                Turn right
              </Act>
              <Act icon="mirror" onClick={() => turnPhoto('mirror')}>
                Mirror
              </Act>
              <Act icon="reset" disabled={!photo.anchor} onClick={() => setPhoto({ ...photo, anchor: null })}>
                Whole photo
              </Act>
              <FileAct icon="shrink" accept={ACCEPT_IMAGE} multiple={false} onFiles={add}>
                New photo
              </FileAct>
            </div>
          </TabPanel>
        </div>

        <div className="panel">
          <Tabs
            id="set"
            label="Settings"
            value={tab}
            onChange={setTab}
            tabs={[
              { value: 'size', label: 'Size', icon: 'size' },
              { value: 'background', label: 'Background', icon: 'background' },
              { value: 'file', label: 'File', icon: 'file' },
            ]}
          />
          <TabPanel id="set" value="size" open={tab === 'size'}>
            <SizePanel size={size} result={pixels} crop={crop} start={WAY[door]} onChoose={choose} onChange={setSize} />
          </TabPanel>
          <TabPanel id="set" value="background" open={tab === 'background'}>
            <BackgroundPanel
              kind={kind}
              colour={colour}
              hasPicture={Boolean(picture)}
              method={method}
              amount={amount ?? cutOut?.amount ?? 0.5}
              busy={finding}
              problem={cutProblem}
              note={cutNote}
              brush={brush}
              strokes={photo.strokes.length}
              onKind={chooseKind}
              onColour={(next) => {
                setColour(next)
                // While brushing, the old background shows faintly, so a new colour would seem to do nothing.
                setBrush(null)
              }}
              onPicture={async (file) => {
                try {
                  setPicture(await decodeToCanvas(file, file.name))
                } catch (error) {
                  setCutProblem(friendly(error))
                }
              }}
              onMethod={chooseMethod}
              onAmount={setAmount}
              onBrush={(next) => {
                setBrush(next)
                if (next) setView('edit')
              }}
              onUndo={() => setPhoto({ ...photo, strokes: photo.strokes.slice(0, -1) })}
            />
            {cutting && isExact(size) && method === 'person' && (
              <p className="help after">Some offices, the US State Department among them, refuse photos that were edited. For those, retake the photo in front of a plain wall.</p>
            )}
          </TabPanel>
          <TabPanel id="set" value="file" open={tab === 'file'}>
            <div className="stack">
              <div className="pair two-up">
                <label className="field">
                  <span>Kind of file</span>
                  <select className="input" value={format} onChange={(e) => chooseFormat(e.target.value as PhotoFormat)}>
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
              <div className="chips" role="group" aria-label="Common limits">
                {['', '50', '100', '200', '500'].map((kb) => (
                  <button key={kb} type="button" className="chip" aria-pressed={limit === kb} onClick={() => setLimit(kb)}>
                    {kb ? `${kb} KB` : 'No limit'}
                  </button>
                ))}
              </div>
              {kind === 'clear' && format === 'jpg' && <p className="notice">JPG can’t hold an empty background, so it turns white. Choose PNG to keep it empty.</p>}
              {printable && (
                <div>
                  <h3>A sheet to print</h3>
                  <p className="help">Copies at their true size, with lines to cut along.</p>
                  <div className="acts">
                    {sheets.map(({ paper, count }) => (
                      <Act key={paper} icon="print" disabled={working || waitingForCut} onClick={() => saveSheet(paper)}>
                        {`${count} on ${paper === 'a4' ? 'A4' : '4 × 6 inch paper'}`}
                      </Act>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </TabPanel>
          {fresh && !fresh.fits && <Problem>This is the smallest this picture can be at this size. Make the width and height smaller to fit your limit.</Problem>}
        </div>
      </div>

      <SaveBar>
        <button type="button" className="mini" aria-label={view === 'preview' ? 'Back to editing' : 'Preview the finished picture'} onClick={() => setView(view === 'preview' ? 'edit' : 'preview')}>
          {ready ? <img src={ready.url} alt="" className={stale ? 'stale' : undefined} /> : <Icon name="eye" />}
        </button>
        <div className="grow">
          <Problem>{problem}</Problem>
          {saved ? (
            <p role="status">Saved {saved.name}.</p>
          ) : (
            !problem && <p role="status">{summary}</p>
          )}
        </div>
        {saved && (
          <Act icon="merge" onClick={() => openTool('merge', [new File([saved.blob], saved.name, { type: saved.blob.type })])}>
            Put it in a PDF
          </Act>
        )}
        <button type="button" className="main-button" disabled={!pixels || working || waitingForCut || (!fresh && !waitForSave)} onClick={save}>
          <Icon name="save" />
          {working ? 'Saving' : 'Save the picture'}
        </button>
      </SaveBar>
    </div>
  )
}
