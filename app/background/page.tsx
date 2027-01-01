import type { Metadata } from 'next'
import { PhotoStudio } from '@/components/photo/PhotoStudio'

export const metadata: Metadata = {
  title: 'Change background',
  description: 'Give a photo a white, coloured, blurred or empty background. Nothing is uploaded.',
}

export default function Page() {
  return <PhotoStudio door="background" />
}
