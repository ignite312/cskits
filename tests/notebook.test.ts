import { readFileSync } from 'node:fs'
import { PDFArray, PDFDict, PDFDocument, PDFName } from 'pdf-lib'
import * as pdfjs from 'pdfjs-dist'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { example } from '@/components/notebook/example'
import { highlight } from '@/lib/notebook/highlight'
import { fitSize, makeNotebook } from '@/lib/notebook/make'
import { editNode, entriesOf, LOOK, mergeNodes, moveInto, moveNode, newEntry, newSection, nudge, printedOf, removeNode, rowsOf, sortNodes, type Node, type Notebook } from '@/lib/notebook/model'
import { readMarkdown } from '@/lib/notebook/note'
import { readProject, writeProject } from '@/lib/notebook/project'
import { decodeText, fromChooser, readFiles } from '@/lib/notebook/read'
import { zipFiles } from '@/lib/zip'

beforeAll(async () => {
  globalThis.fetch = vi.fn(async (url) => new Response(readFileSync(`public${url}`)))
  ;(globalThis as Record<string, unknown>).pdfjsWorker = await import('pdfjs-dist/build/pdf.worker.js' as string)
})

const names = (items: Node[]) => rowsOf(items).map(({ node, depth }) => `${'-'.repeat(depth)}${node.name}`)
const inFolder = (path: string, text: string | Uint8Array = '// code') => ({ path, file: new File([text as BlobPart], path.split('/').pop()!) })
const book = (items: Node[], look: Partial<Notebook['look']> = {}): Notebook => ({ team: 'Night Owls', school: 'Test University', members: '', look: { ...LOOK, ...look }, items })

/** The text of each page, the way a PDF reader finds it. */
async function textOf(bytes: Uint8Array) {
  const doc = await pdfjs.getDocument({ data: bytes.slice(), useSystemFonts: false }).promise
  const pages: string[] = []
  for (let n = 1; n <= doc.numPages; n++) {
    const { items } = await (await doc.getPage(n)).getTextContent()
    pages.push(items.map((item) => ('str' in item ? item.str + (item.hasEOL ? '\n' : '') : '')).join(''))
  }
  return pages
}

describe('the tree of a notebook', () => {
  const a = newEntry('a', 'cpp', '1')
  const b = newEntry('b', 'cpp', '2')
  const c = newEntry('c', 'cpp', '3')
  const inner = newSection('Inner', [b])
  const outer = newSection('Outer', [a, inner])
  const items = [outer, c]

  it('moves entries before, after and into', () => {
    expect(names(moveNode(items, c.id, { id: a.id, where: 'before' }))).toEqual(['Outer', '-c', '-a', '-Inner', '--b'])
    expect(names(moveNode(items, c.id, { id: inner.id, where: 'into' }))).toEqual(['Outer', '-a', '-Inner', '--b', '--c'])
    expect(names(moveInto(items, b.id, null))).toEqual(['Outer', '-a', '-Inner', 'c', 'b'])
    expect(names(nudge(items, c.id, -1))).toEqual(['c', 'Outer', '-a', '-Inner', '--b'])
  })

  it('never loses a section inside itself', () => {
    expect(moveNode(items, outer.id, { id: inner.id, where: 'into' })).toBe(items)
    expect(moveNode(items, outer.id, { id: outer.id, where: 'into' })).toBe(items)
  })

  it('leaves the rest of the tree as it was, so undo is safe', () => {
    expect(names(removeNode(items, a.id))).toEqual(['Outer', '-Inner', '--b', 'c'])
    expect(names(items)).toEqual(['Outer', '-a', '-Inner', '--b', 'c'])
  })

  it('leaves out everything inside a section that is left out', () => {
    expect(printedOf(editNode(items, outer.id, { off: true })).map((e) => e.name)).toEqual(['c'])
  })

  it('sorts numbers the way people count', () => {
    expect(names(sortNodes([newEntry('10 last', 'cpp', ''), newEntry('2 next', 'cpp', ''), newSection('Zoo')]))).toEqual(['Zoo', '2 next', '10 last'])
  })
})

describe('adding code', () => {
  it('turns folders into sections, and steps into the code folder', async () => {
    const { items, skipped } = await readFiles([inFolder('lib/code/Graph/dfs.cpp'), inFolder('lib/code/Graph/Flow/dinic.cpp'), inFolder('lib/code/io.py'), inFolder('lib/tools/build.py'), inFolder('lib/code/a.out', new Uint8Array([0, 1]))])
    expect(names(items)).toEqual(['Graph', '-Flow', '--dinic', '-dfs', 'io'])
    expect(skipped).toEqual([
      { path: 'lib/code/a.out', why: 'kind' },
      { path: 'lib/tools/build.py', why: 'outside' },
    ])
  })

  it('opens a zip', async () => {
    const zip = await zipFiles([
      { name: 'Math/gcd.cpp', blob: new Blob(['int g;']) },
      { name: 'Strings/z.cpp', blob: new Blob(['int z;']) },
    ])
    const { items } = await readFiles([{ path: 'lib.zip', file: new File([zip], 'lib.zip') }])
    expect(names(items)).toEqual(['Math', '-gcd', 'Strings', '-z'])
    expect(entriesOf(items)[0].text).toBe('int g;')
  })

  it('says so when a zip is broken or a file is not code', async () => {
    const { items, problems, skipped } = await readFiles(fromChooser([new File(['not a zip'], 'x.zip'), new File([''], 'empty.cpp'), new File(['x'], 'photo.jpg')]))
    expect(items).toEqual([])
    expect(problems.map((said) => said[0])).toEqual(['badZip'])
    expect(skipped.map((file) => file.why).sort()).toEqual(['empty', 'kind'])
  })

  it('updates the same files instead of adding them twice, and keeps the order people made', async () => {
    const first = (await readFiles([inFolder('Graph/dfs.cpp', 'old'), inFolder('Graph/bfs.cpp', 'same'), inFolder('Math/gcd.cpp', 'g')])).items
    const mine = editNode(nudge(first, first[1].id, -1), entriesOf(first)[0].id, { name: 'Breadth first' })
    const again = mergeNodes(mine, (await readFiles([inFolder('Graph/dfs.cpp', 'new'), inFolder('Graph/bfs.cpp', 'same'), inFolder('Math/gcd.cpp', 'g'), inFolder('Math/crt.cpp', 'c')])).items)
    expect(names(again.items)).toEqual(['Math', '-gcd', '-crt', 'Graph', '-Breadth first', '-dfs'])
    expect(again).toMatchObject({ added: 1, updated: 1 })
    expect(entriesOf(again.items).at(-1)!.text).toBe('new')
  })

  it('reads text from old editors', () => {
    expect(decodeText(new Uint8Array([0xff, 0xfe, 0x41, 0, 0x0d, 0, 0x0a, 0]))).toBe('A\n')
    expect(decodeText(new Uint8Array([0x63, 0x61, 0x66, 0xe9]))).toBe('café')
  })
})

describe('colouring code', () => {
  it('keeps every character of every language', () => {
    const tricky = 'int a = 1\'000; // note\n"open string\n/* two\nlines */ R"(raw " text)" \\ \t#x\n`t ${1}` $x$ % y'
    for (const ext of ['cpp', 'c', 'java', 'py', 'kt', 'rs', 'go', 'cs', 'js', 'sh', 'vim', 'txt', 'nothing']) {
      expect(highlight(tricky, ext).map((line) => line.map((token) => token.text).join('')).join('\n'), ext).toBe(tricky)
    }
  })

  it('knows words, text and notes apart', () => {
    const styles = (text: string) => Object.fromEntries(highlight(text, 'cpp').flat().map((token) => [token.text.trim(), token.style]))
    expect(styles('return "if"; // for')).toMatchObject({ return: 'keyword', '"if"': 'string', '// for': 'comment' })
  })
})

describe('notes in Markdown', () => {
  it('reads shown formulas wherever they stand', () => {
    const spans = (source: string) => readMarkdown(source).parts.map((part) => ('spans' in part ? part.spans.map((span) => ('tex' in span ? `[${span.tex}]` : 'text' in span ? span.text : '')).join('') : 'tex' in part ? `block ${part.tex}` : part.kind))
    expect(spans('- $$a$$\n- $b$ and $$c$$')).toEqual(['[\\displaystyle a]', '[b] and [\\displaystyle c]'])
    expect(spans('- $$\n  a\n  $$\n- next')).toEqual(['[\\displaystyle a]', 'next'])
    expect(spans('$$\na\n$$\nafter')).toEqual(['block a', 'after'])
    expect(spans('It costs $$ and `$$x$$`.\n\nMore')).toEqual(['It costs $$ and $$x$$.', 'More'])
  })
})

describe('a saved project', () => {
  it('opens again just as it was', () => {
    const before = { ...example(), members: 'One\nTwo', look: { ...LOOK, columns: 2, color: false } }
    before.items = editNode(before.items, entriesOf(before.items)[2].id, { off: true })
    const after = readProject(writeProject(before))!
    expect(writeProject(after)).toBe(writeProject(before))
  })

  it('takes nothing on trust', () => {
    expect(readProject('{"kind":"other"}')).toBeNull()
    expect(readProject('nonsense')).toBeNull()
    const odd = readProject('{"kind":"contest-notebook","team":7,"look":{"columns":99,"size":"big"},"items":[null,{"name":"x"},{"name":"y","text":"ok"}]}')!
    expect(odd).toMatchObject({ team: '', look: { columns: 4, size: LOOK.size } })
    expect(names(odd.items)).toEqual(['y'])
  })
})

describe('the printed notebook', () => {
  it('has text to select, contents that lead to the right page, and bookmarks', async () => {
    const long = (word: string) => Array.from({ length: 260 }, (_, i) => `int ${word}${i} = ${i};`).join('\n')
    const items = [newSection('Graph', [newEntry('Depth first', 'cpp', long('depth')), newEntry('Breadth first', 'cpp', long('breadth'))]), newSection('Math', [newEntry('Primes', 'py', 'def sieve(n):\n    pass')])]
    const made = await makeNotebook(book(items, { columns: 2, size: 10 }))
    const pages = await textOf(made.bytes)
    expect(pages.length).toBe(made.pages)
    expect(made.pages).toBeGreaterThan(3)
    expect(pages.every((text, i) => text.includes('Night Owls, Test University') && text.includes(String(i + 1)))).toBe(true)
    for (const { node } of rowsOf(items)) expect(pages[made.pageOf[node.id] - 1], node.name).toContain(node.name)
    expect(pages[made.pageOf[entriesOf(items)[2].id] - 1]).toContain('def sieve(n):')
    expect(pages.join('')).toContain('int breadth259 = 259;')

    const doc = await PDFDocument.load(made.bytes)
    const links = doc.getPages().flatMap((page) => page.node.Annots()?.asArray().map((ref) => doc.context.lookup(ref, PDFDict)) ?? [])
    const target = links.map((link) => doc.getPages().findIndex((page) => page.ref === link.lookup(PDFName.of('Dest'), PDFArray).get(0)) + 1)
    expect(target).toEqual(expect.arrayContaining(Object.values(made.pageOf)))
    expect(doc.catalog.lookup(PDFName.of('Outlines'))).toBeTruthy()
  })

  it('keeps Bangla, and says which characters the font lacks', async () => {
    const entry = newEntry('গ্রাফ', 'cpp', '// সবচেয়ে ছোট পথ\nint x; // 你 done')
    const made = await makeNotebook(book([entry]))
    const text = (await textOf(made.bytes)).join('')
    expect(text).toContain('গ্রাফ')
    expect(text).toContain('পথ')
    expect(made.issues[entry.id]).toEqual([{ kind: 'letters', list: ['你'] }])
  })

  it('prints notes with formulas, and the source of a broken one', async () => {
    const good = newEntry('Good', 'tex', '\\section{Sums} $\\sum_{i=1}^n i = \\frac{n(n+1)}{2}$ and \\textbf{more}')
    const bad = newEntry('Bad', 'md', 'Broken $\\frac{1$ here, \\unknowncommand')
    const made = await makeNotebook(book([good, bad]))
    const text = (await textOf(made.bytes)).join('')
    expect(text).toContain('more')
    expect(text).toContain('\\frac{1')
    expect(made.issues[good.id]).toBeUndefined()
    expect(made.issues[bad.id].map((issue) => issue.kind)).toContain('formula')
  })

  it('works with every choice of look', async () => {
    const all = { ...example(), members: 'One\nTwo' }
    for (const look of [{ columns: 1, paper: 'letter', wide: false, cover: true, numbers: true, color: false }, { columns: 4, size: 5 }, { columns: 2, size: 12, contents: false, spacing: 1.2 }] as const) {
      const made = await makeNotebook({ ...all, look: { ...LOOK, ...look } })
      expect((await textOf(made.bytes)).join('')).toContain('struct Fenwick')
    }
  })

  it('finds the biggest size that keeps to a page limit', async () => {
    const many = book(Array.from({ length: 24 }, (_, i) => newEntry(`Part ${i}`, 'cpp', entriesOf(example().items).map((e) => e.text).join('\n'))))
    const { pages } = await makeNotebook(many)
    const size = (await fitSize(many, pages - 2))!
    expect(size).toBeLessThan(LOOK.size)
    expect((await makeNotebook({ ...many, look: { ...LOOK, size } })).pages).toBeLessThanOrEqual(pages - 2)
    expect(await fitSize(many, 1)).toBeNull()
  })

  it('makes a library of hundreds of files in a moment', async () => {
    const sections = Array.from({ length: 20 }, (_, i) => newSection(`Section ${i}`, Array.from({ length: 20 }, (_, j) => newEntry(`Entry ${i} ${j}`, 'cpp', entriesOf(example().items)[4].text))))
    const from = performance.now()
    const made = await makeNotebook(book(sections))
    expect(Object.keys(made.pageOf).length).toBe(420)
    // About a second here. The limit is wide because shared machines are slow.
    expect(performance.now() - from).toBeLessThan(15_000)
  }, 30_000)
})
