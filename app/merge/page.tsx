import type { Metadata } from 'next'
import { MergeTool } from '@/components/merge/MergeTool'

export const metadata: Metadata = { title: 'Merge & arrange', description: 'Join PDFs and pictures into one PDF and drag the pages into order. Nothing is uploaded.' }

export default function Page() {
  return <MergeTool />
}
