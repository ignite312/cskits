import type { IconName } from '@/components/ui/Icon'
import { isImageFile, isPdfFile } from './files'

export type ToolId = 'extract' | 'merge' | 'compress' | 'pictures' | 'photo' | 'form' | 'background' | 'shrink'

export type Tool = { id: ToolId; href: string; icon: IconName; name: string; line: string }

export const TOOLS: Record<ToolId, Tool> = {
  extract: { id: 'extract', href: '/extract', icon: 'extract', name: 'Extract pages', line: 'Keep only the pages you need' },
  merge: { id: 'merge', href: '/merge', icon: 'merge', name: 'Merge & arrange', line: 'Join PDFs and photos in any order' },
  compress: { id: 'compress', href: '/compress', icon: 'compress', name: 'Make a PDF smaller', line: 'Fit an email or an upload limit' },
  pictures: { id: 'pictures', href: '/pdf-to-pictures', icon: 'pictures', name: 'PDF to pictures', line: 'Save pages as JPG or PNG' },
  photo: { id: 'photo', href: '/photo', icon: 'photo', name: 'Resize & crop', line: 'Exact pixels, mm, percent or shape' },
  form: { id: 'form', href: '/form-photo', icon: 'form', name: 'Passport & form photo', line: 'Ready sizes for jobs, visas and ID' },
  background: { id: 'background', href: '/background', icon: 'background', name: 'Change background', line: 'White, a colour, blurred or none' },
  shrink: { id: 'shrink', href: '/smaller-photos', icon: 'shrink', name: 'Make photos smaller', line: 'Fewer KB, same width and height' },
}

/** The tool list, as people see it. Several doors open the same screen, each ready for its own job. */
export const SECTIONS: { id: 'pdf' | 'photo'; name: string; tools: Tool[] }[] = [
  { id: 'pdf', name: 'PDF', tools: [TOOLS.extract, TOOLS.merge, TOOLS.compress, TOOLS.pictures] },
  { id: 'photo', name: 'Photo', tools: [TOOLS.photo, TOOLS.form, TOOLS.background, TOOLS.shrink] },
]

export type Suggestion = { tool: ToolId; title: string; why: string }

/** What someone most likely wants to do with these files, best guess first. */
export function suggest(files: File[]): Suggestion[] {
  const pdfs = files.filter(isPdfFile)
  const images = files.filter((f) => !isPdfFile(f) && isImageFile(f))
  const total = files.reduce((sum, f) => sum + f.size, 0)
  if (!pdfs.length && !images.length) return []

  const smaller: Suggestion = {
    tool: pdfs.length ? 'compress' : 'shrink',
    title: files.length > 1 ? 'Make them smaller' : 'Make it smaller',
    why: total > 2_000_000 ? 'Large files are often refused by email and online forms.' : 'Useful when a form asks for a small file.',
  }
  if (pdfs.length === 1 && !images.length) {
    const extract: Suggestion = { tool: 'extract', title: 'Extract pages', why: 'Keep only the pages you need.' }
    const rest: Suggestion[] = [
      { tool: 'merge', title: 'Add, turn or reorder pages', why: 'Put in more PDFs or photos, or change the order.' },
      { tool: 'pictures', title: 'Turn pages into pictures', why: 'Save them as JPG or PNG.' },
    ]
    return pdfs[0].size > 5_000_000 ? [smaller, extract, ...rest] : [extract, smaller, ...rest]
  }
  if (images.length === 1 && !pdfs.length) {
    return [
      { tool: 'photo', title: 'Resize or crop', why: 'Get the exact size you need.' },
      { tool: 'form', title: 'Make a passport or form photo', why: 'Ready sizes, with the KB limit set for you.' },
      { tool: 'background', title: 'Change the background', why: 'White, a colour, blurred or none.' },
      smaller,
      { tool: 'merge', title: 'Turn it into a PDF', why: 'One photo on one page, ready to add more.' },
    ]
  }
  const title = !pdfs.length ? 'Put them in one PDF' : images.length ? 'Join the PDFs and photos' : 'Join them into one PDF'
  return [{ tool: 'merge', title, why: 'Drag the pages into the order you want.' }, smaller]
}
