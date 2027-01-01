import type { Metadata } from 'next'
import { CompressTool } from '@/components/compress/CompressTool'

export const metadata: Metadata = {
  title: 'Make a PDF smaller',
  description: 'Shrink a PDF, or get it under a size you choose. See before and after. Nothing is uploaded.',
}

export default function Page() {
  return <CompressTool door="compress" />
}
