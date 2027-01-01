import type { Metadata } from 'next'
import { PhotoStudio } from '@/components/photo/PhotoStudio'

export const metadata: Metadata = {
  title: 'Passport & form photo',
  description: 'Make a photo at the exact size and KB limit a form asks for, with a plain background. Nothing is uploaded.',
}

export default function Page() {
  return <PhotoStudio door="form" />
}
