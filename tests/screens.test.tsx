// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { PDFDocument } from 'pdf-lib'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { CompressTool } from '@/components/compress/CompressTool'
import { ExtractTool } from '@/components/extract/ExtractTool'
import { HomeDrop } from '@/components/home/HomeDrop'
import { MergeTool } from '@/components/merge/MergeTool'
import { PhotoStudio } from '@/components/photo/PhotoStudio'
import { SheetsTool } from '@/components/sheets/SheetsTool'
import { HandoffProvider } from '@/components/shell/Handoff'
import { Header } from '@/components/shell/Header'
import { LanguageProvider } from '@/components/shell/Language'
import { StampTool } from '@/components/stamp/StampTool'
import * as studio from '@/lib/image/studio'
import { fileFrom, scene } from './helpers'

const push = vi.hoisted(() => vi.fn())
const saved = vi.hoisted(() => [] as { blob: Blob; name: string }[])
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }), usePathname: () => '/' }))
vi.mock('@/lib/download', () => ({ downloadBlob: (blob: Blob, name: string) => saved.push({ blob, name }) }))

beforeAll(async () => {
  // jsdom's own files can't be read back, so use Node's.
  Object.assign(globalThis, await import('node:buffer').then(({ Blob, File }) => ({ Blob, File })))
  // pdf.js runs its worker code in this thread when it finds it here.
  ;(globalThis as Record<string, unknown>).pdfjsWorker = await import('pdfjs-dist/build/pdf.worker.js' as string)

  // Give jsdom's canvas elements real pixels.
  type Real = OffscreenCanvas & { inner: unknown }
  const real = new WeakMap<HTMLCanvasElement, Real>()
  const of = (element: HTMLCanvasElement) => {
    let canvas = real.get(element)
    if (!canvas || canvas.width !== Math.max(1, element.width) || canvas.height !== Math.max(1, element.height)) {
      canvas = new OffscreenCanvas(element.width, element.height) as Real
      real.set(element, canvas)
    }
    return canvas
  }
  Object.defineProperty(HTMLCanvasElement.prototype, 'inner', { get(this: HTMLCanvasElement) { return of(this).inner } })
  HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement) { return of(this).getContext('2d') } as never
  HTMLCanvasElement.prototype.toBlob = function (done, type, quality) { void of(this).convertToBlob({ type, quality }).then(done) }
  let n = 0
  URL.createObjectURL = () => `blob:test/${++n}`
  URL.revokeObjectURL = () => {}
  const { readFileSync } = await import('node:fs')
  globalThis.fetch = vi.fn(async () => new Response(readFileSync('public/models/person.bin')))
})
beforeEach(() => {
  saved.length = 0
  push.mockClear()
})
afterEach(cleanup)

async function pdf(pages: number, name: string, width = 300) {
  const doc = await PDFDocument.create()
  for (let i = 1; i <= pages; i++) doc.addPage([width + i, 400])
  return new File([(await doc.save()) as BlobPart], name, { type: 'application/pdf' })
}
const photo = (w = 400, h = 300, name = 'me.jpg') => fileFrom(scene(w, h), name, 'image/jpeg')
const widths = async (blob: Blob) => (await PDFDocument.load(new Uint8Array(await blob.arrayBuffer()))).getPages().map((p) => Math.round(p.getWidth()))
const choose = (label: string, files: File | File[]) => userEvent.upload(screen.getByLabelText(label, { selector: 'input' }), files)

describe('home', () => {
  it('suggests tools for what was dropped and opens one with the files', async () => {
    render(<HandoffProvider><HomeDrop /></HandoffProvider>)
    await choose('Choose files', await photo())
    const first = (await screen.findAllByRole('button', { name: /Get the exact size/ }))[0]
    await userEvent.click(first)
    expect(push).toHaveBeenCalledWith('/photo')
  })
})

describe('header', () => {
  it('opens one list at a time and closes with Escape', async () => {
    render(<Header />)
    const button = screen.getByRole('button', { name: 'PDF tools' })
    await userEvent.click(button)
    expect(button.getAttribute('aria-expanded')).toBe('true')
    await userEvent.click(screen.getByRole('button', { name: 'Photo tools' }))
    expect(button.getAttribute('aria-expanded')).toBe('false')
    await userEvent.keyboard('{Escape}')
    expect(screen.getByRole('button', { name: 'Photo tools' }).getAttribute('aria-expanded')).toBe('false')
  })
})

describe('extract pages', () => {
  it('picks by pressing and by typing, and saves those pages', async () => {
    render(<ExtractTool />)
    await choose('Choose a PDF', await pdf(6, 'book.pdf'))
    await userEvent.click(await screen.findByRole('button', { name: 'Page 2' }))
    expect(screen.getByLabelText('Pages')).toHaveProperty('value', '2')
    fireEvent.click(screen.getByRole('button', { name: 'Page 4' }), { shiftKey: true })
    expect(screen.getByLabelText('Pages')).toHaveProperty('value', '2-4')
    await userEvent.clear(screen.getByLabelText('Pages'))
    await userEvent.type(screen.getByLabelText('Pages'), '1, 5-6')
    await userEvent.click(screen.getByRole('button', { name: 'Save 3 pages' }))
    await screen.findByText('Your file is ready')
    expect(saved[0].name).toBe('book-pages.pdf')
    expect(await widths(saved[0].blob)).toEqual([301, 305, 306])
  })

  it('saves pages as pictures behind its own door', async () => {
    render(<ExtractTool door="pictures" />)
    await choose('Choose a PDF', await pdf(2, 'book.pdf'))
    await userEvent.click(await screen.findByRole('button', { name: 'Page 2' }))
    await userEvent.click(screen.getByRole('button', { name: 'Save 1 picture' }))
    await screen.findByText('Your file is ready')
    expect(saved[0].name).toBe('book-page-1.jpg')
    const picture = await createImageBitmap(saved[0].blob)
    // 301 by 400 points at 150 dots per inch.
    expect([picture.width, picture.height]).toEqual([627, 833])
  })

  it('explains a file it cannot open', async () => {
    render(<ExtractTool />)
    await choose('Choose a PDF', new File(['not a pdf'], 'bad.pdf', { type: 'application/pdf' }))
    expect((await screen.findByRole('alert')).textContent).toContain('bad.pdf')
  })
})

describe('merge and arrange', () => {
  const places = () => screen.getAllByRole('button', { name: /^Place \d/ }).map((b) => b.getAttribute('aria-label')!.replace(/^Place \d+: /, ''))

  it('mixes files, moves, turns, repeats, removes, undoes and saves', async () => {
    render(<MergeTool />)
    await choose('Choose files', [await pdf(2, 'a.pdf'), await pdf(1, 'b.pdf', 500), await photo()])
    await screen.findByText('4 pages from 3 files')
    expect(places()).toEqual(['page 1 of a.pdf', 'page 2 of a.pdf', 'page 1 of b.pdf', 'me.jpg'])

    await userEvent.click(screen.getByRole('button', { name: /^Place 3/ }))
    await userEvent.click(screen.getByRole('button', { name: 'Earlier' }))
    await userEvent.click(screen.getByRole('button', { name: 'Earlier' }))
    expect(places()[0]).toBe('page 1 of b.pdf')
    await userEvent.click(screen.getByRole('button', { name: 'Turn right' }))
    expect(places()[0]).toBe('page 1 of b.pdf, turned 90 degrees')
    await userEvent.click(screen.getByRole('button', { name: 'Repeat' }))
    expect(places().length).toBe(5)
    await userEvent.click(screen.getByRole('button', { name: 'Undo' }))
    expect(places().length).toBe(4)

    await userEvent.click(screen.getByRole('button', { name: 'Remove a.pdf' }))
    expect(places()).toEqual(['page 1 of b.pdf, turned 90 degrees', 'me.jpg'])
    await userEvent.click(screen.getByRole('button', { name: 'Save 2 pages' }))
    await screen.findByText('Your file is ready')
    const doc = await PDFDocument.load(new Uint8Array(await saved[0].blob.arrayBuffer()))
    expect(doc.getPage(0).getRotation().angle).toBe(90)
    expect(doc.getPageCount()).toBe(2)
  })

  it('drags a page with the mouse, and a press does not drag', async () => {
    render(<MergeTool />)
    await choose('Choose files', await pdf(3, 'a.pdf'))
    const faces = await screen.findAllByRole('button', { name: /^Place \d/ })
    // jsdom has no layout, so say what is under the pointer.
    faces[2].getBoundingClientRect = () => ({ left: 200, width: 100 }) as DOMRect
    document.elementsFromPoint = () => [faces[2]]
    const at = (type: string, x: number) => {
      const event = new MouseEvent(type, { bubbles: true, button: 0, clientX: x, clientY: 50 })
      Object.assign(event, { pointerId: 1, pointerType: 'mouse' })
      return event
    }
    act(() => void faces[0].dispatchEvent(at('pointerdown', 10)))
    act(() => void window.dispatchEvent(at('pointermove', 280)))
    act(() => void window.dispatchEvent(at('pointermove', 290)))
    act(() => void window.dispatchEvent(at('pointerup', 290)))
    await waitFor(() => expect(places()).toEqual(['page 2 of a.pdf', 'page 3 of a.pdf', 'page 1 of a.pdf']))
  })

  it('leaves out files that are not PDFs or pictures, and says so', async () => {
    render(<MergeTool />)
    fireEvent.change(screen.getByLabelText('Choose files', { selector: 'input' }), { target: { files: [new File(['x'], 'notes.txt', { type: 'text/plain' })] } })
    expect((await screen.findByRole('alert')).textContent).toContain('notes.txt is not a PDF')
  })
})

describe('make smaller', () => {
  it('shrinks, then reworks the file when the setting changes', async () => {
    render(<CompressTool door="shrink" />)
    const file = await photo(900, 700)
    await choose('Choose photos', file)
    const save = await screen.findByRole('button', { name: 'Save the file' })
    await waitFor(() => expect(save).toHaveProperty('disabled', false), { timeout: 20_000 })
    await userEvent.click(save)
    expect(saved[0].blob.size).toBeLessThan(file.size)

    await userEvent.click(screen.getByLabelText(/^Under a size/))
    const box = screen.getByLabelText('Each file no bigger than')
    await userEvent.clear(box)
    await userEvent.type(box, '30')
    await waitFor(() => expect(save).toHaveProperty('disabled', true))
    await waitFor(() => expect(save).toHaveProperty('disabled', false), { timeout: 20_000 })
    await userEvent.click(save)
    expect(saved[1].blob.size).toBeLessThanOrEqual(30_000)
  })
})

describe('before and after', () => {
  it('shows the result of one of several files, and steps through its pages', async () => {
    render(<CompressTool door="shrink" />)
    await choose('Choose photos', await photo(700, 500, 'a.jpg'))
    await choose('Add files', await pdf(3, 'b.pdf'))
    await screen.findByRole('heading', { name: 'Make files smaller' })
    await screen.findByAltText('Before', undefined, { timeout: 20_000 })
    await userEvent.click(await screen.findByRole('button', { name: 'Preview b.pdf' }, { timeout: 20_000 }))
    await screen.findByText('Page 1 of 3', undefined, { timeout: 20_000 })
    await userEvent.click(screen.getByRole('button', { name: 'Next page' }))
    await screen.findByText('Page 2 of 3')
  })
})

describe('photo studio', () => {
  const size = async (blob: Blob) => {
    const picture = await createImageBitmap(blob)
    return [picture.width, picture.height]
  }
  const ready = () => waitFor(() => expect(screen.getByRole('button', { name: 'Save the picture' })).toHaveProperty('disabled', false), { timeout: 20_000 })

  it('makes the exact pixels and stays under the limit of a form', async () => {
    render(<PhotoStudio />)
    await choose('Choose a photo', await photo(800, 600))
    await userEvent.click(await screen.findByLabelText(/^BD job form photo/))
    expect(screen.getByLabelText('No bigger than, in KB')).toHaveProperty('value', '100')
    await ready()
    await userEvent.click(screen.getByRole('button', { name: 'Save the picture' }))
    await screen.findByText(/Saved me-300x300.jpg/)
    expect(await size(saved[0].blob)).toEqual([300, 300])
    expect(saved[0].blob.size).toBeLessThanOrEqual(100_000)
  })

  it('crops with the keyboard, turns, and lets one side follow the other', async () => {
    render(<PhotoStudio />)
    await choose('Choose a photo', await photo(800, 600))
    const box = await screen.findByLabelText(/^Crop area/)
    for (let i = 0; i < 25; i++) fireEvent.keyDown(box, { key: 'ArrowLeft', shiftKey: true })
    expect(screen.getByLabelText('Width')).toHaveProperty('value', '600')
    await userEvent.click(screen.getByRole('button', { name: 'Turn right' }))
    expect(screen.getByLabelText('Width')).toHaveProperty('value', '600')
    fireEvent.change(screen.getByLabelText('Width'), { target: { value: '150' } })
    expect(screen.getByLabelText('Height')).toHaveProperty('value', '150')
    await ready()
    await userEvent.click(screen.getByRole('button', { name: 'Save the picture' }))
    await waitFor(() => expect(saved.length).toBe(1))
    expect(await size(saved[0].blob)).toEqual([150, 150])
  })

  it('clears the background into a PNG and says when nobody is in the photo', async () => {
    render(<PhotoStudio />)
    await choose('Choose a photo', await photo(400, 300))
    await userEvent.click(await screen.findByLabelText('Nothing'))
    await screen.findByText(/No person was found/, undefined, { timeout: 20_000 })
    expect(screen.getByLabelText('Kind of file')).toHaveProperty('value', 'png')
    await ready()
    await userEvent.click(screen.getByRole('button', { name: 'Save the picture' }))
    await waitFor(() => expect(saved[0]?.blob.type).toBe('image/png'))
  })

  it('goes back to JPG when the empty background is given up', async () => {
    render(<PhotoStudio door="background" />)
    await choose('Choose a photo', await photo(400, 300))
    await userEvent.click(await screen.findByLabelText('Nothing'))
    expect(screen.getByLabelText('Kind of file')).toHaveProperty('value', 'png')
    await userEvent.click(screen.getByLabelText('Blurred'))
    expect(screen.getByLabelText('Kind of file')).toHaveProperty('value', 'jpg')
  })

  it('looks for a person again in the next photo after one with nobody in it', async () => {
    const find = vi.spyOn(studio, 'findPerson')
    render(<PhotoStudio door="background" />)
    await choose('Choose a photo', await photo(400, 300, 'mug.jpg'))
    await screen.findByText(/No person was found/, undefined, { timeout: 20_000 })
    expect(screen.getByRole('radio', { name: /^Something on a plain/ })).toHaveProperty('checked', true)

    find.mockReturnValue({ map: new Float32Array(256 * 256).fill(1), found: true })
    await choose('New photo', await photo(300, 400, 'me.jpg'))
    await screen.findByText(/^me.jpg/)
    expect(screen.getByRole('radio', { name: /^A person/ })).toHaveProperty('checked', true)
    await ready()
    expect(screen.queryByText(/No person was found/)).toBeNull()
    expect(screen.getByRole('radio', { name: /^A person/ })).toHaveProperty('checked', true)
    find.mockRestore()
  })

  it('puts the brush away when another background colour is picked', async () => {
    render(<PhotoStudio door="background" />)
    await choose('Choose a photo', await photo(400, 300))
    await userEvent.click(await screen.findByRole('button', { name: 'Fix the outline by hand' }, { timeout: 20_000 }))
    await screen.findByLabelText('Paint here to fix the cut-out', undefined, { timeout: 20_000 })
    await userEvent.click(screen.getByRole('button', { name: 'Blue' }))
    expect(screen.queryByLabelText('Paint here to fix the cut-out')).toBeNull()
  })

  it('resizes by percent and shows the finished picture before saving', async () => {
    render(<PhotoStudio />)
    await choose('Choose a photo', await photo(800, 600))
    await userEvent.click(await screen.findByRole('button', { name: '50%' }))
    expect(screen.getByLabelText('Width')).toHaveProperty('value', '400')
    expect(screen.getByLabelText('Height')).toHaveProperty('value', '300')
    await userEvent.click(screen.getByRole('tab', { name: 'Preview' }))
    await screen.findByAltText('The finished picture', undefined, { timeout: 20_000 })
    await screen.findByText(/^400 × 300 pixels, /)
    await ready()
    await userEvent.click(screen.getByRole('button', { name: 'Save the picture' }))
    await waitFor(() => expect(saved.length).toBe(1))
    expect(await size(saved[0].blob)).toEqual([400, 300])
  })

  it('opens each door at its own settings', async () => {
    const { unmount } = render(<PhotoStudio door="form" />)
    await choose('Choose a photo', await photo(800, 600))
    expect((await screen.findByRole('tab', { name: 'Ready sizes' })).getAttribute('aria-selected')).toBe('true')
    unmount()
    render(<PhotoStudio door="background" />)
    await choose('Choose a photo', await photo(800, 600))
    expect((await screen.findByRole('tab', { name: 'Background' })).getAttribute('aria-selected')).toBe('true')
    expect(screen.getByRole('radio', { name: 'One colour' })).toHaveProperty('checked', true)
  })

  it('offers print sheets for a passport photo', async () => {
    render(<PhotoStudio />)
    await choose('Choose a photo', await photo(900, 1100))
    await userEvent.click(await screen.findByLabelText(/^Passport/))
    await userEvent.click(screen.getByRole('tab', { name: 'File' }))
    const sheet = await screen.findByRole('button', { name: /on A4/ })
    await userEvent.click(sheet)
    await waitFor(() => expect(saved[0]?.name).toBe('me-a4-sheet.pdf'))
  })
})

describe('page numbers and watermark', () => {
  it('previews a page, minds a wrong page number, and saves every page', async () => {
    render(<StampTool />)
    await choose('Choose a PDF', await pdf(3, 'notes.pdf'))
    await screen.findByAltText('Page 1 of 3', undefined, { timeout: 20_000 })
    await userEvent.click(screen.getByRole('button', { name: 'Next' }))
    await screen.findByAltText('Page 2 of 3')

    const from = screen.getByLabelText('First page to number')
    await userEvent.clear(from)
    await userEvent.type(from, '9')
    expect((await screen.findByRole('alert')).textContent).toContain('from 1 to 3')
    const save = screen.getByRole('button', { name: 'Save the PDF' })
    expect(save).toHaveProperty('disabled', true)
    await userEvent.clear(from)
    await userEvent.type(from, '2')
    await userEvent.click(screen.getByLabelText('Both'))
    await userEvent.click(save)
    await screen.findByText('Your file is ready')
    expect(saved[0].name).toBe('notes-marked.pdf')
    expect(await widths(saved[0].blob)).toEqual([301, 302, 303])
  })

  it('asks for the picture before it saves a picture watermark', async () => {
    render(<StampTool />)
    await choose('Choose a PDF', await pdf(1, 'notes.pdf'))
    await userEvent.click(await screen.findByLabelText('Watermark'))
    await userEvent.click(screen.getByLabelText('A picture'))
    expect(screen.getByRole('button', { name: 'Save the PDF' })).toHaveProperty('disabled', true)
    expect(screen.getByText(/^Choose a picture for the watermark/)).toBeTruthy()
  })

  it('sends photos to the photo tools and says when it took only one PDF', async () => {
    render(<StampTool />)
    fireEvent.change(screen.getByLabelText('Choose a PDF', { selector: 'input' }), { target: { files: [await photo()] } })
    expect((await screen.findByRole('alert')).textContent).toContain('not a PDF')
  })
})

describe('several pages on one sheet', () => {
  it('says how much paper it takes, previews each sheet and saves them', async () => {
    render(<SheetsTool />)
    await choose('Choose a PDF', await pdf(9, 'slides.pdf'))
    await screen.findByText(/^9 pages on 5 sheets/)
    await userEvent.click(screen.getByLabelText('4 pages'))
    await screen.findByText('9 pages on 3 sheets. Printed on both sides, that is 2 pieces of paper.')
    await screen.findByAltText('Sheet 1 of 3', undefined, { timeout: 20_000 })
    await userEvent.click(screen.getByRole('button', { name: 'Save the PDF' }))
    await screen.findByText('Your file is ready')
    expect(saved[0].name).toBe('slides-per-sheet.pdf')
    expect(await widths(saved[0].blob)).toEqual([595, 595, 595])
  })
})

describe('the tools in Bangla', () => {
  it('numbers pages in Bangla digits from the start, and takes them in the boxes', async () => {
    render(<LanguageProvider start="bn"><StampTool /></LanguageProvider>)
    await choose('PDF বাছুন', await pdf(12, 'notes.pdf'))
    expect(await screen.findByLabelText('বাংলা, ১ ২ ৩')).toHaveProperty('checked', true)
    const from = screen.getByLabelText('কোন পেজ থেকে নম্বর বসবে')
    await userEvent.clear(from)
    await userEvent.type(from, '১২')
    expect(screen.getByRole('button', { name: 'PDF সেভ করুন' })).toHaveProperty('disabled', false)
    await userEvent.type(from, '৩')
    expect((await screen.findByRole('alert')).textContent).toContain('১ থেকে ১২')
  })
})
