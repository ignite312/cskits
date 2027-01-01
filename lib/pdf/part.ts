import { buildPdf } from './build'

/** The last few pages taken out of a file, so changing a setting does not open the whole PDF again. */
const kept = new Map<string, Promise<File>>()
const ids = new WeakMap<File, number>()
let serial = 0

/** A small PDF with only these pages, for a quick preview of what the whole file will look like. */
export function takePart(file: File, pages: number[]): Promise<File> {
  if (!ids.has(file)) ids.set(file, ++serial)
  const key = `${ids.get(file)}:${pages.join(',')}`
  let part = kept.get(key)
  if (!part) {
    part = buildPdf(pages.map((page) => ({ kind: 'pdf', file, page }))).then((blob) => new File([blob], file.name, { type: 'application/pdf' }))
    kept.set(key, part)
    part.catch(() => kept.delete(key))
    if (kept.size > 6) kept.delete(kept.keys().next().value!)
  }
  return part
}

export const range = (from: number, to: number) => Array.from({ length: Math.max(0, to - from + 1) }, (_, i) => from + i)
