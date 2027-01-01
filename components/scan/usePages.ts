import { useEffect, useRef, useState } from 'react'
import { shift } from '@/components/merge/order'
import { useRecentFiles } from '@/components/shell/Handoff'
import { friendly } from '@/lib/errors'
import { isImageFile } from '@/lib/files'
import { turnCorners, type Corners } from '@/lib/image/corners'
import type { Look } from '@/lib/image/scan'
import type { Said } from '@/lib/words'
import { useScans } from './useScans'

/** `found` is where the paper was seen, or null when nothing stood out. */
export type Page = { id: string; file: File; corners: Corners; found: Corners | null }

let serial = 0

/** Photos of paper, one page each, with undo. `edge` is how big the pictures of the finished pages are. */
export function usePages(look: Look, edge: number, resting: boolean) {
  const [{ pages, history }, setWork] = useState<{ pages: Page[]; history: Page[][] }>({ pages: [], history: [] })
  const [chosen, setChosen] = useState<string>()
  const [opening, setOpening] = useState<[at: number, of: number] | null>(null)
  const [problems, setProblems] = useState<Said[]>([])
  const { remember } = useRecentFiles()
  const everyFile = useRef<File[]>([])

  const at = Math.max(0, pages.findIndex((p) => p.id === chosen))
  const page: Page | undefined = pages[at]
  const scans = useScans(pages, look, page?.id, edge, resting)

  const change = (next: (pages: Page[]) => Page[]) => setWork((now) => ({ pages: next(now.pages), history: [...now.history.slice(-29), now.pages] }))
  /** Remembers how things are, before a corner starts to move. */
  const mark = () => change((now) => now)
  const moveCorners = (corners: Corners) => setWork((now) => ({ ...now, pages: now.pages.map((p) => (p.id === page?.id ? { ...p, corners } : p)) }))
  const setCorners = (corners: Corners) => {
    mark()
    moveCorners(corners)
  }

  const gone = useRef(false)
  useEffect(() => {
    gone.current = false
    return () => {
      gone.current = true
    }
  }, [])

  const add = async (files: File[]) => {
    if (opening) return
    const photos = files.filter(isImageFile)
    const found: Said[] = photos.length < files.length ? [['notPicture']] : []
    for (const [i, file] of photos.entries()) {
      setOpening([i + 1, photos.length])
      try {
        const fresh = await scans.read(`s${++serial}`, file)
        if (gone.current) return
        everyFile.current.push(file)
        change((now) => [...now, fresh])
        if (i === 0) setChosen(fresh.id)
      } catch (error) {
        found.push(friendly(error))
      }
    }
    if (everyFile.current.length) remember([...new Set(everyFile.current)])
    setOpening(null)
    setProblems(found)
  }

  return {
    pages,
    page,
    at,
    choose: setChosen,
    /** Which photo is being opened, of how many. */
    opening,
    problems,
    setProblems,
    scans,
    add,
    change,
    mark,
    moveCorners,
    setCorners,
    turn: (way: 'left' | 'right') => setCorners(turnCorners(page!.corners, way)),
    move: (by: 1 | -1) => change((now) => shift(now, new Set([page!.id]), by)),
    remove: () => {
      setChosen((pages[at + 1] ?? pages[at - 1])?.id)
      change((now) => now.filter((p) => p !== page))
    },
    undo: () => setWork((now) => (now.history.length ? { pages: now.history.at(-1)!, history: now.history.slice(0, -1) } : now)),
    canUndo: history.length > 0,
    restart: () => {
      setWork({ pages: [], history: [] })
      setProblems([])
      everyFile.current = []
      scans.forget()
    },
  }
}

export type Pages = ReturnType<typeof usePages>
