import type { Metadata } from 'next'
import { WORDS } from '@/lib/words'

export const metadata: Metadata = { description: WORDS.bn.tools.read.about }

export { default } from '@/app/text-from-picture/page'
