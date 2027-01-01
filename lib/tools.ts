import { isImageFile, isPdfFile } from './files'

export type ToolId = 'extract' | 'merge' | 'compress' | 'photo'

export type Tool = { id: ToolId; href: string; name: string; line: string }

export const TOOLS: Record<ToolId, Tool> = {
  extract: { id: 'extract', href: '/extract', name: 'Extract pages', line: 'Pick the pages you want from one PDF, as one file or one file each.' },
  merge: { id: 'merge', href: '/merge', name: 'Merge & arrange', line: 'Mix PDFs and pictures, drag the pages into order, and save one PDF.' },
  compress: { id: 'compress', href: '/compress', name: 'Make smaller', line: 'Shrink PDFs and pictures, or ask for a size like “under 200 KB”.' },
  photo: { id: 'photo', href: '/photo', name: 'Photo studio', line: 'Crop to an exact size, change the background, and meet a form’s limit.' },
}

export const TOOL_LIST = [TOOLS.extract, TOOLS.merge, TOOLS.compress, TOOLS.photo]

export type Suggestion = { tool: ToolId; title: string; why: string }

/** What someone most likely wants to do with these files, best guess first. */
export function suggest(files: File[]): Suggestion[] {
  const pdfs = files.filter(isPdfFile)
  const images = files.filter((f) => !isPdfFile(f) && isImageFile(f))
  const total = files.reduce((sum, f) => sum + f.size, 0)
  if (!pdfs.length && !images.length) return []

  const smaller: Suggestion = {
    tool: 'compress',
    title: files.length > 1 ? 'Make them smaller' : 'Make it smaller',
    why: total > 2_000_000 ? 'Large files are often refused by email and online forms.' : 'Useful when a form asks for a small file.',
  }
  if (pdfs.length === 1 && !images.length) {
    const list: Suggestion[] = [
      { tool: 'extract', title: 'Extract pages', why: 'Keep only the pages you need.' },
      smaller,
      { tool: 'merge', title: 'Add, turn or reorder pages', why: 'Put in more PDFs or pictures, or change the order.' },
    ]
    return pdfs[0].size > 5_000_000 ? [list[1], list[0], list[2]] : list
  }
  if (images.length === 1 && !pdfs.length) {
    return [
      { tool: 'photo', title: 'Crop, resize or change the background', why: 'Get the exact size a form asks for.' },
      smaller,
      { tool: 'merge', title: 'Turn it into a PDF', why: 'One picture on one page, ready to add more.' },
    ]
  }
  const title = !pdfs.length ? 'Put them in one PDF' : images.length ? 'Join the PDFs and pictures' : 'Join them into one PDF'
  return [{ tool: 'merge', title, why: 'Drag the pages into the order you want.' }, smaller]
}
