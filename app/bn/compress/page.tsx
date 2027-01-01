import type { Metadata } from 'next'
import { WORDS } from '@/lib/words'

export const metadata: Metadata = { description: WORDS.bn.tools.compress.about }

export { default } from '@/app/compress/page'
