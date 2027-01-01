import type { Metadata } from 'next'
import { ExtractTool } from '@/components/extract/ExtractTool'

export const metadata: Metadata = {
  title: 'PDF to pictures',
  description: 'Save the pages of a PDF as JPG or PNG pictures. Nothing is uploaded.',
}

export default function Page() {
  return <ExtractTool door="pictures" />
}
