import type { Metadata } from 'next'
import { ReadTool } from '@/components/read/ReadTool'
import { WORDS } from '@/lib/words'

export const metadata: Metadata = { description: WORDS.en.tools.read.about }

export default function Page() {
  return <ReadTool />
}
