'use client'

import { useRouter } from 'next/navigation'
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { TOOLS, type ToolId } from '@/lib/tools'

type Handoff = {
  /** Open a tool with these files already in it. */
  open: (tool: ToolId, files: File[]) => void
  take: (tool: ToolId) => File[]
  /** The files opened last, in any tool. Kept only while this tab is open. */
  recent: File[]
  remember: (files: File[]) => void
}

const Context = createContext<Handoff>({ open: () => {}, take: () => [], recent: [], remember: () => {} })

export function HandoffProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter()
  const waiting = useRef<{ tool: ToolId; files: File[] } | null>(null)
  const [recent, setRecent] = useState<File[]>([])
  const open = useCallback(
    (tool: ToolId, files: File[]) => {
      waiting.current = { tool, files }
      router.push(TOOLS[tool].href)
    },
    [router]
  )
  const take = useCallback((tool: ToolId) => {
    const found = waiting.current?.tool === tool ? waiting.current.files : []
    waiting.current = null
    return found
  }, [])
  const value = useMemo(() => ({ open, take, recent, remember: setRecent }), [open, take, recent])
  return <Context.Provider value={value}>{children}</Context.Provider>
}

export function useOpenTool() {
  return useContext(Context).open
}

/** The last files opened, so the next tool can offer them without another trip to the file chooser. */
export function useRecentFiles() {
  const { recent, remember } = useContext(Context)
  return { recent, remember }
}

/** Runs once with any files another screen sent here. */
export function useSentFiles(tool: ToolId, onFiles: (files: File[]) => void) {
  const { take } = useContext(Context)
  const handler = useRef(onFiles)
  handler.current = onFiles
  useEffect(() => {
    const files = take(tool)
    if (files.length) handler.current(files)
  }, [take, tool])
}
