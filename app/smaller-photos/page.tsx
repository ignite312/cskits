import type { Metadata } from 'next'
import { CompressTool } from '@/components/compress/CompressTool'

export const metadata: Metadata = {
  title: 'Make photos smaller',
  description: 'Shrink photos, or get them under a size you choose. See before and after. Nothing is uploaded.',
}

export default function Page() {
  return <CompressTool door="shrink" />
}
