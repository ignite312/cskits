import type { Metadata } from 'next'
import { MergeTool } from '@/components/merge/MergeTool'
import { WORDS } from '@/lib/words'

export const metadata: Metadata = { description: WORDS.en.tools.merge.about }

export default function Page() {
  return <MergeTool />
}
