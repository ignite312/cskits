import type { Metadata } from 'next'
import { SheetsTool } from '@/components/sheets/SheetsTool'
import { WORDS } from '@/lib/words'

export const metadata: Metadata = { description: WORDS.en.tools.sheets.about }

export default function Page() {
  return <SheetsTool />
}
