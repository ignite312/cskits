import type { Metadata } from 'next'
import { WORDS } from '@/lib/words'

export const metadata: Metadata = { description: WORDS.bn.tools.sheets.about }

export { default } from '@/app/pages-per-sheet/page'
