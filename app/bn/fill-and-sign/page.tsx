import type { Metadata } from 'next'
import { WORDS } from '@/lib/words'

export const metadata: Metadata = { description: WORDS.bn.tools.fill.about }

export { default } from '@/app/fill-and-sign/page'
