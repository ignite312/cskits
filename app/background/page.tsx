import type { Metadata } from 'next'
import { PhotoStudio } from '@/components/photo/PhotoStudio'
import { WORDS } from '@/lib/words'

export const metadata: Metadata = { description: WORDS.en.tools.background.about }

export default function Page() {
  return <PhotoStudio door="background" />
}
