import type { IconName } from '@/components/ui/Icon'
import { isImageFile, isPdfFile } from './files'
import type { Words } from './words'

export type ToolId = 'extract' | 'merge' | 'scan' | 'compress' | 'fill' | 'pictures' | 'stamp' | 'sheets' | 'password' | 'photo' | 'form' | 'background' | 'shrink' | 'read' | 'notebook'

export type Tool = { id: ToolId; href: string; icon: IconName }

/** Names and lines are in lib/words, under each tool's id. */
export const TOOLS: Record<ToolId, Tool> = {
  extract: { id: 'extract', href: '/extract', icon: 'extract' },
  merge: { id: 'merge', href: '/merge', icon: 'merge' },
  scan: { id: 'scan', href: '/scan', icon: 'scan' },
  compress: { id: 'compress', href: '/compress', icon: 'compress' },
  fill: { id: 'fill', href: '/fill-and-sign', icon: 'sign' },
  pictures: { id: 'pictures', href: '/pdf-to-pictures', icon: 'pictures' },
  stamp: { id: 'stamp', href: '/page-numbers', icon: 'stamp' },
  sheets: { id: 'sheets', href: '/pages-per-sheet', icon: 'sheets' },
  password: { id: 'password', href: '/password', icon: 'locked' },
  photo: { id: 'photo', href: '/photo', icon: 'photo' },
  form: { id: 'form', href: '/form-photo', icon: 'form' },
  background: { id: 'background', href: '/background', icon: 'background' },
  shrink: { id: 'shrink', href: '/smaller-photos', icon: 'shrink' },
  read: { id: 'read', href: '/text-from-picture', icon: 'read' },
  notebook: { id: 'notebook', href: '/notebook', icon: 'notebook' },
}

/** The tool list, as people see it. Several doors open the same screen, each ready for its own job. */
export const SECTIONS: { id: keyof Words['sections']; tools: Tool[] }[] = [
  { id: 'pdf', tools: [TOOLS.extract, TOOLS.merge, TOOLS.scan, TOOLS.compress, TOOLS.fill, TOOLS.pictures, TOOLS.stamp, TOOLS.sheets, TOOLS.password] },
  { id: 'photo', tools: [TOOLS.photo, TOOLS.form, TOOLS.background, TOOLS.shrink, TOOLS.read] },
  { id: 'code', tools: [TOOLS.notebook] },
]

type Offer = keyof Words['offers']
/** Which words to show is kept here as their names in lib/words. */
export type Suggestion = { tool: ToolId; title: Offer; why: Offer }

/** What someone most likely wants to do with these files, best guess first. */
export function suggest(files: File[]): Suggestion[] {
  const pdfs = files.filter(isPdfFile)
  const images = files.filter((f) => !isPdfFile(f) && isImageFile(f))
  const total = files.reduce((sum, f) => sum + f.size, 0)
  if (!pdfs.length && !images.length) return []

  const smaller: Suggestion = {
    tool: pdfs.length ? 'compress' : 'shrink',
    title: files.length > 1 ? 'allSmaller' : 'smaller',
    why: total > 2_000_000 ? 'largeRefused' : 'smallAsked',
  }
  if (pdfs.length === 1 && !images.length) {
    const extract: Suggestion = { tool: 'extract', title: 'extract', why: 'extractWhy' }
    const rest: Suggestion[] = [
      { tool: 'merge', title: 'arrange', why: 'arrangeWhy' },
      { tool: 'fill', title: 'fill', why: 'fillWhy' },
      { tool: 'pictures', title: 'pictures', why: 'picturesWhy' },
      { tool: 'stamp', title: 'stamp', why: 'stampWhy' },
      { tool: 'sheets', title: 'sheets', why: 'sheetsWhy' },
      { tool: 'password', title: 'password', why: 'passwordWhy' },
    ]
    return pdfs[0].size > 5_000_000 ? [smaller, extract, ...rest] : [extract, smaller, ...rest]
  }
  const scan: Suggestion = { tool: 'scan', title: 'scan', why: 'scanWhy' }
  if (images.length === 1 && !pdfs.length) {
    return [
      { tool: 'photo', title: 'resize', why: 'resizeWhy' },
      { tool: 'form', title: 'form', why: 'formWhy' },
      { tool: 'background', title: 'background', why: 'backgroundWhy' },
      smaller,
      scan,
      { tool: 'read', title: 'read', why: 'readWhy' },
      { tool: 'merge', title: 'toPdf', why: 'toPdfWhy' },
    ]
  }
  const title = !pdfs.length ? 'photosToPdf' : images.length ? 'joinAll' : 'joinPdfs'
  return [{ tool: 'merge', title, why: 'joinWhy' }, ...(pdfs.length ? [] : [scan]), smaller]
}
