import { useCallback, useEffect, useRef, useState } from 'react'
import { friendly } from '@/lib/errors'
import { WHOLE, type Corners } from '@/lib/image/corners'
import type { Look } from '@/lib/image/scan'
import { Scanner } from '@/lib/scanClient'
import type { Said } from '@/lib/words'

export type Seen = { key: string; file?: File; url?: string; problem?: Said }
type Page = { id: string; file: File; corners: Corners }

const keyOf = (page: Page, look: Look) => JSON.stringify([page.corners, look])

/** Keeps a picture of every finished page up to date: the page on screen first, then the others. */
export function useScans(pages: Page[], look: Look, current: string | undefined, edge: number, resting: boolean) {
  const scanner = useRef<Scanner | null>(null)
  const [seen, setSeen] = useState<Map<string, Seen>>(new Map())
  const urls = useRef(new Set<string>())
  const working = useRef(false)

  const put = useCallback((id: string, key: string, blob: Blob | null, problem?: Said) => {
    const url = blob ? URL.createObjectURL(blob) : undefined
    if (url) urls.current.add(url)
    const file = blob ? new File([blob], 'page.jpg', { type: blob.type }) : undefined
    setSeen((now) => {
      const before = now.get(id)?.url
      if (before) {
        URL.revokeObjectURL(before)
        urls.current.delete(before)
      }
      return new Map(now).set(id, { key, url, file, problem })
    })
  }, [])

  useEffect(() => {
    if (resting || working.current) return
    const next = [...pages.filter((p) => p.id === current), ...pages].find((p) => seen.get(p.id)?.key !== keyOf(p, look))
    if (!next) return
    working.current = true
    const key = keyOf(next, look)
    void scanner
      .current!.run(next.file, next.corners, look, edge)
      .then(
        ({ blob }) => () => put(next.id, key, blob),
        (error) => () => put(next.id, key, null, friendly(error))
      )
      .then((tell) => {
        working.current = false
        tell()
      })
  }, [pages, look, current, edge, resting, seen, put])

  // Made here and not during drawing, so a page that is opened twice still has a worker.
  scanner.current ??= new Scanner()
  useEffect(
    () => () => {
      scanner.current?.stop()
      urls.current.forEach((url) => URL.revokeObjectURL(url))
      urls.current.clear()
    },
    []
  )

  return {
    seen,
    isStale: (page: Page) => seen.get(page.id)?.key !== keyOf(page, look),
    /** Looks for the paper in a new photo. Its first picture comes with it. */
    read: async (id: string, file: File) => {
      const { blob, corners, found } = await scanner.current!.run(file, null, look, edge)
      const page = { id, file, corners: found ? corners : WHOLE }
      put(id, keyOf(page, look), blob)
      return { ...page, found: found ? corners : null }
    },
    finish: (page: Page, edge: number) => scanner.current!.run(page.file, page.corners, look, edge),
    forget: () => {
      urls.current.forEach((url) => URL.revokeObjectURL(url))
      urls.current.clear()
      setSeen(new Map())
    },
  }
}
