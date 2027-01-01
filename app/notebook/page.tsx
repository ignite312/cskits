import type { Metadata } from 'next'
import { NotebookTool } from '@/components/notebook/NotebookTool'
import { WORDS } from '@/lib/words'
import '@/styles/notebook.css'

export const metadata: Metadata = { description: WORDS.en.tools.notebook.about }

export default function Page() {
  return <NotebookTool />
}
