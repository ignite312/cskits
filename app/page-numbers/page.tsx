import type { Metadata } from 'next'
import { StampTool } from '@/components/stamp/StampTool'
import { WORDS } from '@/lib/words'

export const metadata: Metadata = { description: WORDS.en.tools.stamp.about }

export default function Page() {
  return <StampTool />
}
