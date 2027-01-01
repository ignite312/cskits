import { Told } from '@/lib/errors'
import type { Said } from '@/lib/words'
import { languageOf } from './highlight'
import { newEntry, newSection, sortNodes, type Node, type Notebook, type Section } from './model'
import { readProject } from './project'
import { unzip } from './unzip'

/** Turning files, folders and zips into sections and entries. */

export type Dropped = { path: string; file: File }
export type Read = {
  items: Node[]
  /** Set when one of the files was a saved project. */
  project?: Notebook
  /** Files that were not used, with the reason in `why`. */
  skipped: { path: string; why: 'kind' | 'big' | 'empty' | 'outside' | 'unreadable' }[]
  problems: Said[]
}

const BIG = 400_000
const IGNORED = /(^|\/)(\.(?!vimrc$|bashrc$)[^/]*|node_modules|__MACOSX|__pycache__|cmake-build-[^/]*)(\/|$)/
const isZip = (path: string) => /\.zip$/i.test(path)

export function splitName(path: string): { name: string; ext: string } {
  const file = path.slice(path.lastIndexOf('/') + 1)
  const dot = file.lastIndexOf('.')
  return dot > 0 ? { name: file.slice(0, dot), ext: file.slice(dot + 1).toLowerCase() } : { name: file, ext: dot === 0 ? file.slice(1).toLowerCase() : '' }
}

/** Text in whatever way it was saved. Old editors on Windows often don't use UTF-8. */
export function decodeText(bytes: Uint8Array): string | null {
  let text: string
  if (bytes[0] === 0xff && bytes[1] === 0xfe) text = new TextDecoder('utf-16le').decode(bytes)
  else if (bytes[0] === 0xfe && bytes[1] === 0xff) text = new TextDecoder('utf-16be').decode(bytes)
  else {
    if (bytes.subarray(0, 4000).includes(0)) return null
    try {
      text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
    } catch {
      text = new TextDecoder('windows-1252').decode(bytes)
    }
  }
  return text.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n')
}

type Raw = { path: string; size: number; bytes: () => Promise<Uint8Array> | Uint8Array }

export async function readFiles(dropped: Dropped[]): Promise<Read> {
  const out: Read = { items: [], skipped: [], problems: [] }
  const raw: Raw[] = []
  for (const { path, file } of dropped) {
    try {
      if (isZip(path)) {
        raw.push(...unzip(new Uint8Array(await file.arrayBuffer()), file.name))
      } else if (/\.json$/i.test(path)) {
        const project = readProject(await file.text())
        if (project) out.project = project
        else out.skipped.push({ path, why: 'kind' })
      } else raw.push({ path, size: file.size, bytes: async () => new Uint8Array(await file.arrayBuffer()) })
    } catch (error) {
      if (error instanceof Told) out.problems.push(error.said)
      else out.skipped.push({ path, why: 'unreadable' })
    }
  }

  const usable: Raw[] = []
  for (const file of raw) {
    if (IGNORED.test(file.path)) continue
    if (!languageOf(splitName(file.path).ext)) out.skipped.push({ path: file.path, why: 'kind' })
    else if (file.size > BIG) out.skipped.push({ path: file.path, why: 'big' })
    else usable.push(file)
  }

  const { kept, outside } = findRoot(usable)
  out.skipped.push(...outside.map((file) => ({ path: file.path, why: 'outside' as const })))

  const top: Section = newSection('')
  for (const { file, path } of kept) {
    let text: string | null = null
    try {
      text = decodeText(await file.bytes())
    } catch (error) {
      if (error instanceof Told && !out.problems.some((said) => said.join() === error.said.join())) out.problems.push(error.said)
      out.skipped.push({ path, why: 'unreadable' })
      continue
    }
    if (text === null) out.skipped.push({ path, why: 'kind' })
    else if (!text.trim()) out.skipped.push({ path, why: 'empty' })
    else {
      const parts = path.split('/')
      let home = top
      for (let i = 0; i < parts.length - 1; i++) {
        const name = parts[i]
        let next = home.items.find((n): n is Section => n.kind === 'section' && n.name === name)
        if (!next) home.items.push((next = newSection(name, [], parts.slice(0, i + 1).join('/'))))
        home = next
      }
      const { name, ext } = splitName(path)
      home.items.push(newEntry(name, ext, text, path))
    }
  }
  out.items = sortNodes(top.items)
  return out
}

/**
 * The folder people pick is usually the whole project, with the library one or two folders down. Steps into a
 * folder that holds everything, and into one named "code", so those names don't become sections of their own.
 */
function findRoot(files: Raw[]): { kept: { file: Raw; path: string }[]; outside: Raw[] } {
  let prefix = ''
  const inside = (folder: string) => files.filter((f) => f.path.startsWith(folder))
  for (;;) {
    const now = inside(prefix)
    const code = `${prefix}code/`
    if (now.some((f) => f.path.startsWith(code))) {
      prefix = code
      break
    }
    const first = now[0]?.path.slice(prefix.length)
    const folder = first?.includes('/') ? `${prefix}${first.slice(0, first.indexOf('/') + 1)}` : null
    // One folder around a few loose files is a real section, such as "Graph". Around other folders it is a wrapper.
    if (!folder || inside(folder).length !== now.length || !now.some((f) => f.path.slice(folder.length).includes('/'))) break
    prefix = folder
  }
  const kept = inside(prefix)
  return { kept: kept.map((file) => ({ file, path: file.path.slice(prefix.length) })), outside: files.filter((f) => !kept.includes(f)) }
}

/** Every file in what was dropped, folders included. Call it during the drop, because the browser forgets afterwards. */
export function readDrop(data: DataTransfer): Promise<Dropped[]> {
  const entries = [...data.items].map((item) => item.webkitGetAsEntry?.() ?? null)
  const files = [...data.files]
  if (!entries.some((entry) => entry?.isDirectory)) return Promise.resolve(files.map((file) => ({ path: file.name, file })))
  const walk = async (entry: FileSystemEntry): Promise<Dropped[]> => {
    const path = entry.fullPath.replace(/^\//, '')
    if (IGNORED.test(path)) return []
    if (entry.isFile) return [{ path, file: await new Promise<File>((resolve, reject) => (entry as FileSystemFileEntry).file(resolve, reject)) }]
    const reader = (entry as FileSystemDirectoryEntry).createReader()
    const found: FileSystemEntry[] = []
    // The browser hands over a hundred at a time.
    for (;;) {
      const some = await new Promise<FileSystemEntry[]>((resolve, reject) => reader.readEntries(resolve, reject))
      if (!some.length) break
      found.push(...some)
    }
    return (await Promise.all(found.map(walk))).flat()
  }
  return Promise.all(entries.filter((e) => e !== null).map(walk)).then((all) => all.flat())
}

export const fromChooser = (files: File[]): Dropped[] => files.map((file) => ({ path: file.webkitRelativePath || file.name, file }))
