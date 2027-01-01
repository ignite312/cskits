import type { Metadata } from 'next'
import { CompressTool } from '@/components/compress/CompressTool'
import { WORDS } from '@/lib/words'

export const metadata: Metadata = { description: WORDS.en.tools.compress.about }

export default function Page() {
  return <CompressTool door="compress" />
}
