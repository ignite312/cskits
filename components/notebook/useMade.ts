'use client'

import { useEffect, useRef, useState } from 'react'
import { friendly } from '@/lib/errors'
import { bytesToBlob } from '@/lib/files'
import type { Made } from '@/lib/notebook/make'
import { printedOf, type Notebook } from '@/lib/notebook/model'
import { NotebookMaker } from '@/lib/notebookClient'
import { forgetFiles } from '@/lib/thumbs'
import type { Said } from '@/lib/words'

export type Ready = Omit<Made, 'bytes'> & { file: File; /** The notebook these pages were made from. */ book: Notebook }

/** Keeps a finished PDF of the notebook at hand. While one is being made, only the latest change waits for its turn. */
export function useMade(book: Notebook | null) {
  const [ready, setReady] = useState<Ready | null>(null)
  const [problem, setProblem] = useState<Said | null>(null)
  const maker = useRef<NotebookMaker | null>(null)
  const state = useRef<{ wanted: Notebook | null; busy: boolean; shown: File | null }>({ wanted: null, busy: false, shown: null })

  useEffect(() => {
    const now = state.current
    now.wanted = book
    if (!book) return
    const run = async () => {
      if (now.busy) return
      now.busy = true
      while (now.wanted) {
        const next = now.wanted
        now.wanted = null
        try {
          if (!printedOf(next.items).length) {
            setReady(null)
            setProblem(null)
            continue
          }
          const { bytes, ...rest } = await (maker.current ??= new NotebookMaker()).make(next)
          // Something changed meanwhile, but pages that are a moment old are better than none.
          const file = new File([bytesToBlob(bytes, 'application/pdf')], 'notebook.pdf', { type: 'application/pdf' })
          const old = now.shown
          now.shown = file
          setReady({ ...rest, file, book: next })
          setProblem(null)
          if (old) forgetFiles([old])
        } catch (error) {
          setProblem(friendly(error))
        }
      }
      now.busy = false
    }
    const timer = setTimeout(run, 120)
    return () => clearTimeout(timer)
  }, [book])

  useEffect(() => {
    const now = state.current
    return () => {
      now.wanted = null
      maker.current?.stop()
      maker.current = null
      if (now.shown) forgetFiles([now.shown])
    }
  }, [])

  return { ready: book ? ready : null, problem, fit: (limit: number) => (maker.current ??= new NotebookMaker()).fit(book!, limit) }
}
