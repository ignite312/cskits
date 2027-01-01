import type { Metadata } from 'next'
import { ScanTool } from '@/components/scan/ScanTool'
import { WORDS } from '@/lib/words'

export const metadata: Metadata = { description: WORDS.en.tools.scan.about }

export default function Page() {
  return <ScanTool />
}
