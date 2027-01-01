import type { Metadata } from 'next'
import { ExtractTool } from '@/components/extract/ExtractTool'

export const metadata: Metadata = {
  title: 'Extract pages',
  description: 'Pick pages from a PDF and save them as one file or one file each. Nothing is uploaded.',
}

export default function Page() {
  return <ExtractTool door="extract" />
}
