import { useEffect, useRef, useState } from 'react'
import { useRecentFiles, useSentFiles } from '@/components/shell/Handoff'
import { friendly } from '@/lib/errors'
import { isPdfFile } from '@/lib/files'
import { openPdf } from '@/lib/pdf/engine'
import { LockedPdfError } from '@/lib/pdf/errors'
import { forgetFiles } from '@/lib/thumbs'
import type { ToolId } from '@/lib/tools'
import type { Said } from '@/lib/words'

/** `lock` says how a PDF is protected: by a password to open it, or by limits on what readers may do. Its pages cannot be counted. */
export type Book = { file: File; count: number; lock?: 'password' | 'limits' }

/** The start of every tool that works on one PDF: opening it, saying what is wrong with it, and letting go of it. Only a tool that can deal with a locked PDF asks for `locked`. */
export function useOnePdf(tool: ToolId, onOpen?: (book: Book) => void, locked = false) {
  const [book, setBook] = useState<Book | null>(null)
  const [opening, setOpening] = useState(false)
  const [problem, setProblem] = useState<Said | null>(null)
  const { remember } = useRecentFiles()
  const current = useRef<File | null>(null)

  const open = async (files: File[]) => {
    const file = files.find(isPdfFile)
    if (!file) return setProblem(['notPdf'])
    setProblem(files.length > 1 ? ['onePdfOnly'] : null)
    setOpening(true)
    try {
      const next: Book = await openPdf(file).then(
        (doc) => ({ file, count: doc.numPages }),
        (error) => {
          if (locked && error instanceof LockedPdfError) return { file, count: 0, lock: error.limits ? 'limits' : 'password' }
          throw error
        }
      )
      if (current.current && current.current !== file) forgetFiles([current.current])
      current.current = file
      setBook(next)
      remember([file])
      onOpen?.(next)
    } catch (error) {
      setProblem(friendly(error))
    } finally {
      setOpening(false)
    }
  }
  useSentFiles(tool, open)
  useEffect(() => () => {
    if (current.current) forgetFiles([current.current])
  }, [])

  const close = () => {
    if (current.current) forgetFiles([current.current])
    current.current = null
    setBook(null)
    setProblem(null)
  }
  return { book, opening, problem, setProblem, open, close }
}
