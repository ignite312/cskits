import { useEffect, useRef, useState } from 'react'
import type { Pages } from '@/components/scan/usePages'
import { friendly } from '@/lib/errors'
import { joinLines } from '@/lib/text/tidy'
import { TextReader, type Reading, type ReadingStep } from '@/lib/text/reader'
import type { Said } from '@/lib/words'

export type Read = Partial<Reading> & {
  /** The picture that was read. */
  from: File
  text: string
  /** Typed by the person, so never replaced unless they ask. */
  typed?: boolean
  /** The text before its lines were joined. */
  apart?: string
  problem?: Said
}

/** Reads the photos one at a time, the one on screen first. Waits while a picture is still being changed. */
export function useReadings({ pages, page, scans }: Pages, resting: boolean) {
  const reader = useRef<TextReader | null>(null)
  const [reads, setReads] = useState<Map<string, Read>>(new Map())
  const [progress, setProgress] = useState<{ id: string; step: ReadingStep; fraction: number } | null>(null)
  const busy = progress !== null

  const pictureOf = (id: string) => {
    const p = pages.find((p) => p.id === id)
    return p && !scans.isStale(p) ? scans.seen.get(id)?.file : undefined
  }
  const isRead = (id: string) => {
    const read = reads.get(id)
    return !!read && (!!read.typed || read.from === pictureOf(id))
  }
  const put = (id: string, next: Read) => setReads((now) => new Map(now).set(id, next))

  useEffect(() => {
    if (resting || busy) return
    const next = [...(page ? [page] : []), ...pages].find(({ id }) => pictureOf(id) && !isRead(id))
    if (!next) return
    const { id } = next
    const from = pictureOf(id)!
    setProgress({ id, step: 'start', fraction: 0 })
    void reader
      .current!.read(from, (step, fraction) => setProgress({ id, step, fraction }))
      .then(
        (reading) => put(id, { ...reading, from }),
        (error) => put(id, { from, text: '', problem: friendly(error) })
      )
      .then(() => setProgress(null))
    // eslint-disable-next-line react-hooks/exhaustive-deps -- isRead and pictureOf only look at pages and scans.seen
  }, [pages, page, scans.seen, reads, resting, busy])

  // Made here and not during drawing, so a page that is opened twice still has a reader.
  reader.current ??= new TextReader()
  useEffect(() => () => reader.current?.stop(), [])

  const change = (id: string, part: Partial<Read>) => setReads((now) => (now.has(id) ? new Map(now).set(id, { ...now.get(id)!, ...part }) : now))
  return {
    reads,
    progress,
    isOld: (id: string) => !!reads.get(id)?.typed && reads.get(id)!.from !== (pictureOf(id) ?? reads.get(id)!.from),
    /** Nothing is left to read. */
    ready: !busy && pages.every(({ id }) => isRead(id) || !!scans.seen.get(id)?.problem),
    type: (id: string, text: string) => change(id, { text, typed: true, apart: undefined }),
    join: (id: string) => {
      const { text, apart } = reads.get(id)!
      change(id, apart === undefined ? { text: joinLines(text), typed: true, apart: text } : { text: apart, apart: undefined })
    },
    again: (id: string) =>
      setReads((now) => {
        const next = new Map(now)
        next.delete(id)
        return next
      }),
  }
}
