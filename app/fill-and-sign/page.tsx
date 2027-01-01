import type { Metadata } from 'next'
import { FillTool } from '@/components/fill/FillTool'
import { WORDS } from '@/lib/words'

export const metadata: Metadata = { description: WORDS.en.tools.fill.about }

export default function Page() {
  return <FillTool />
}
