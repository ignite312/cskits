import type { Metadata } from 'next'
import { WORDS } from '@/lib/words'

export const metadata: Metadata = { description: WORDS.bn.tools.photo.about }

export { default } from '@/app/photo/page'
