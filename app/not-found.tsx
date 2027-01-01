'use client'

import { ToolLists } from '@/components/home/ToolLists'
import { useWords } from '@/components/shell/Language'

export default function NotFound() {
  const { site } = useWords()
  return (
    <div className="wrap tool stack">
      <h1>{site.lost}</h1>
      <p>{site.lostHelp}</p>
      <ToolLists />
    </div>
  )
}
