import type { Metadata } from 'next'
import { WORDS } from '@/lib/words'

export const metadata: Metadata = { description: WORDS.bn.tools.stamp.about }

export { default } from '@/app/page-numbers/page'
