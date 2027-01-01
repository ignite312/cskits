import type { Metadata } from 'next'
import { PhotoStudio } from '@/components/photo/PhotoStudio'

export const metadata: Metadata = {
  title: 'Photo studio',
  description: 'Crop to an exact size, change the background and stay under a file size limit. Made for online forms. Nothing is uploaded.',
}

export default function Page() {
  return <PhotoStudio />
}
