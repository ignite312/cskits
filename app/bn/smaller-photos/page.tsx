import type { Metadata } from 'next'
import { WORDS } from '@/lib/words'

export const metadata: Metadata = { description: WORDS.bn.tools.shrink.about }

export { default } from '@/app/smaller-photos/page'
