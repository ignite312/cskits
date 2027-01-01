import type { Metadata } from 'next'
import { WORDS } from '@/lib/words'

export const metadata: Metadata = { description: WORDS.bn.tools.background.about }

export { default } from '@/app/background/page'
