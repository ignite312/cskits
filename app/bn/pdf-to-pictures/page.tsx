import type { Metadata } from 'next'
import { WORDS } from '@/lib/words'

export const metadata: Metadata = { description: WORDS.bn.tools.pictures.about }

export { default } from '@/app/pdf-to-pictures/page'
