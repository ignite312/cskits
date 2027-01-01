import type { Metadata } from 'next'
import { ExtractTool } from '@/components/extract/ExtractTool'
import { WORDS } from '@/lib/words'

export const metadata: Metadata = { description: WORDS.en.tools.pictures.about }

export default function Page() {
  return <ExtractTool door="pictures" />
}
