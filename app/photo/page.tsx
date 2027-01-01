import type { Metadata } from 'next'
import { PhotoStudio } from '@/components/photo/PhotoStudio'

export const metadata: Metadata = {
  title: 'Resize & crop',
  description: 'Resize a photo by pixels, mm or percent, or crop it to a shape. See the result before you save. Nothing is uploaded.',
}

export default function Page() {
  return <PhotoStudio door="photo" />
}
