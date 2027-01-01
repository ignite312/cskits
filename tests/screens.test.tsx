// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { PDFDocument } from 'pdf-lib'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { CompressTool } from '@/components/compress/CompressTool'
import { ExtractTool } from '@/components/extract/ExtractTool'
import { FillTool } from '@/components/fill/FillTool'
import { HomeDrop } from '@/components/home/HomeDrop'
import { MergeTool } from '@/components/merge/MergeTool'
import { PhotoStudio } from '@/components/photo/PhotoStudio'
import { PasswordTool } from '@/components/password/PasswordTool'
import { ReadTool } from '@/components/read/ReadTool'
import { ScanTool } from '@/components/scan/ScanTool'
import { SheetsTool } from '@/components/sheets/SheetsTool'
import { HandoffProvider } from '@/components/shell/Handoff'
import { Header } from '@/components/shell/Header'
import { StampTool } from '@/components/stamp/StampTool'
import { context2d, makeCanvas } from '@/lib/canvas'
import * as studio from '@/lib/image/studio'
import { choose, fakeReader, pdf, photo, prepareBrowser, sample } from './browser'
import { picturesOn, wordsOn } from './pages'
import { fileFrom, scene, sheetOnTable } from './helpers'

const push = vi.hoisted(() => vi.fn())
const saved = vi.hoisted(() => [] as { blob: Blob; name: string }[])
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }), usePathname: () => '/' }))
vi.mock('next/font/google', () => ({ Galada: () => ({ className: '', style: { fontFamily: 'serif' } }) }))
vi.mock('@/lib/download', () => ({ downloadBlob: (blob: Blob, name: string) => saved.push({ blob, name }) }))

const reader = fakeReader()
vi.mock('tesseract.js', () => ({ createWorker: () => reader.createWorker() }))

beforeAll(prepareBrowser)
beforeEach(() => {
  saved.length = 0
  push.mockClear()
})
afterEach(cleanup)

const widths = async (blob: Blob) => (await PDFDocument.load(new Uint8Array(await blob.arrayBuffer()))).getPages().map((p) => Math.round(p.getWidth()))

/** Whether the steps back and on look greyed in the full screen view. */
const ends = () =>
  ['Previous', 'Next'].map((name) => within(screen.getByRole('dialog', { hidden: true })).getByRole('button', { name, hidden: true }).getAttribute('aria-disabled'))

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

describe('scan to PDF', () => {
  const notes = (name: string) => fileFrom(sheetOnTable([[0.2, 0.1], [0.8, 0.14], [0.86, 0.86], [0.12, 0.8]], 600, 800), name, 'image/jpeg')
  const places = () => screen.getAllByRole('button', { name: /^Page \d of/ }).map((b) => b.getAttribute('aria-label')!.split(', ')[1])
  const corners = () => screen.getAllByRole('button', { name: /^Corner/ }).map((b) => [b.style.left, b.style.top].map(parseFloat))

  it('straightens photos, moves and removes pages, and saves them on A4', async () => {
    render(<ScanTool />)
    await choose('Choose photos', [await notes('one.jpg'), await notes('two.jpg'), await photo(400, 300, 'board.jpg')])
    await waitFor(() => expect(screen.getByRole('button', { name: 'Save 3 pages' })).toHaveProperty('disabled', false), { timeout: 20_000 })
    expect(places()).toEqual(['one.jpg', 'two.jpg', 'board.jpg'])
    expect(screen.queryByText(/No sheet of paper/)).toBeNull()

    await userEvent.click(screen.getByRole('button', { name: /board.jpg/ }))
    screen.getByText(/No sheet of paper/)
    await userEvent.click(screen.getByRole('button', { name: 'Earlier' }))
    await userEvent.click(screen.getByRole('button', { name: 'Earlier' }))
    expect(places()).toEqual(['board.jpg', 'one.jpg', 'two.jpg'])
    await userEvent.click(screen.getByRole('button', { name: /two.jpg/ }))
    await userEvent.click(screen.getByRole('button', { name: 'Remove' }))
    expect(places()).toEqual(['board.jpg', 'one.jpg'])
    await userEvent.click(screen.getByRole('button', { name: 'Undo' }))
    expect(places()).toEqual(['board.jpg', 'one.jpg', 'two.jpg'])

    await userEvent.clear(screen.getByLabelText('File name'))
    await userEvent.type(screen.getByLabelText('File name'), 'physics')
    await userEvent.click(screen.getByRole('button', { name: 'Save 3 pages' }))
    await screen.findByText('Your file is ready', undefined, { timeout: 20_000 })
    expect(saved[0].name).toBe('physics.pdf')
    // The board lies down, the notes stand up.
    expect(await widths(saved[0].blob)).toEqual([842, 595, 595])
  })

  it('lets people move a corner, take the whole photo and go back', async () => {
    render(<ScanTool />)
    await choose('Choose photos', await notes('one.jpg'))
    await userEvent.click(await screen.findByRole('tab', { name: 'The corners' }, { timeout: 20_000 }))
    const found = corners()
    expect(found[0][0]).toBeCloseTo(20, -0.5)
    const first = screen.getByRole('button', { name: 'Corner 1 of 4' })
    fireEvent.keyDown(first, { key: 'ArrowRight', shiftKey: true })
    expect(corners()[0][0]).toBeCloseTo(found[0][0] + 2, 3)
    // jsdom has no layout, so say how big the photo is on screen.
    document.querySelector('.corners')!.getBoundingClientRect = () => ({ left: 0, top: 0, width: 600, height: 800 }) as DOMRect
    const pointer = (type: string, x: number, y: number) => {
      const event = new MouseEvent(type, { bubbles: true, button: 0, clientX: x, clientY: y })
      Object.assign(event, { pointerId: 1 })
      act(() => void first.dispatchEvent(event))
    }
    pointer('pointerdown', 120, 80)
    expect(document.querySelector('.loupe')).toBeTruthy()
    pointer('pointermove', 90, 80)
    pointer('pointerup', 90, 80)
    expect(document.querySelector('.loupe')).toBeNull()
    expect(corners()[0][0]).toBeCloseTo(found[0][0] - 3, 3)
    // Past the opposite corner, the page would be inside out.
    pointer('pointerdown', 120, 80)
    pointer('pointermove', 590, 790)
    pointer('pointerup', 590, 790)
    expect(corners()[0][0]).toBeCloseTo(found[0][0] - 3, 3)

    await userEvent.click(screen.getByRole('button', { name: 'Use the whole photo' }))
    expect(corners()).toEqual([[0, 0], [100, 0], [100, 100], [0, 100]])
    await userEvent.click(screen.getByRole('button', { name: 'Back to what was found' }))
    expect(corners()).toEqual(found)
  })

  it('leaves out what is not a picture and says so', async () => {
    render(<ScanTool />)
    await choose('Choose photos', [await notes('one.jpg'), new File(['x'], 'bad.jpg', { type: 'image/jpeg' })])
    expect((await screen.findByRole('alert', undefined, { timeout: 20_000 })).textContent).toContain('bad.jpg')
    expect(places()).toEqual(['one.jpg'])
  })
})

describe('text from a picture', () => {
  const box = () => screen.getByRole('textbox') as HTMLTextAreaElement
  const copied = vi.fn(async (_: string) => {})
  const button = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement
  beforeEach(() => {
    copied.mockClear()
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: copied } })
  })

  it('reads every photo, shows doubtful words and copies it all', async () => {
    reader.pages.splice(0, 9, 'The library opens\nat nime? daily.', 'Bring two photos.')
    render(<ReadTool />)
    await choose('Choose photos', [await photo(400, 300, 'a.jpg'), await photo(400, 300, 'b.jpg')])
    await waitFor(() => expect(button('Copy all the text').disabled).toBe(false), { timeout: 20_000 })
    expect(box().value).toBe('The library opens\nat nime daily.')
    fireEvent.click(button('nime'))
    expect(box().value.slice(box().selectionStart, box().selectionEnd)).toBe('nime')

    fireEvent.click(button('Join the lines'))
    expect(box().value).toBe('The library opens at nime daily.')
    fireEvent.click(button('Bring the lines back'))
    expect(box().value).toBe('The library opens\nat nime daily.')
    fireEvent.change(box(), { target: { value: 'The library opens at nine.' } })
    expect(screen.queryByRole('button', { name: 'nime' })).toBeNull()

    fireEvent.click(button('Copy all the text'))
    await screen.findByText(/^Copied/)
    expect(copied).toHaveBeenCalledWith('The library opens at nine.\n\nBring two photos.')
    fireEvent.click(button('Save as a text file'))
    expect(saved[0].name).toBe('a.txt')
    expect(await saved[0].blob.text()).toBe('The library opens at nine.\n\nBring two photos.')
    fireEvent.click(button('Next'))
    expect(box().value).toBe('Bring two photos.')
    fireEvent.click(button('Full screen'))
    expect(ends()).toEqual(['false', 'true'])
  })

  it('keeps what was typed when the picture changes, until asked to read again', async () => {
    reader.pages.splice(0, 9, 'first', 'second', 'third')
    render(<ReadTool />)
    await choose('Choose photos', await photo())
    await waitFor(() => expect(box().value).toBe('first'), { timeout: 20_000 })
    fireEvent.click(button('Turn right'))
    await waitFor(() => expect(box().value).toBe('second'), { timeout: 20_000 })
    fireEvent.change(box(), { target: { value: 'mine' } })
    fireEvent.click(button('Turn right'))
    await screen.findByText(/The picture has changed/, undefined, { timeout: 20_000 })
    expect(box().value).toBe('mine')
    fireEvent.click(button('Read again'))
    await waitFor(() => expect(box().value).toBe('third'), { timeout: 20_000 })
  })

  it('says when text is hard to read or missing, and selects it when copying is not allowed', async () => {
    reader.pages.splice(0, 9, '~ mc dwri', '')
    copied.mockRejectedValueOnce(new Error('not allowed'))
    render(<ReadTool />)
    await choose('Choose photos', await photo())
    await screen.findByText(/hard to read/, undefined, { timeout: 20_000 })
    fireEvent.click(button('Copy the text'))
    await screen.findByText(/did not allow copying/)
    expect(box().value.slice(box().selectionStart, box().selectionEnd)).toBe('~ mc dwri')
    fireEvent.click(button('Read again'))
    await screen.findByText(/No text was found/, undefined, { timeout: 20_000 })
    expect(button('Copy the text').disabled).toBe(true)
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

describe('passwords', () => {
  const press = (name: string) => userEvent.click(screen.getByRole('button', { name }))

  it('locks a PDF once both passwords agree, then another tool sends people here to unlock it', async () => {
    render(<PasswordTool />)
    await choose('Choose a PDF', await pdf(2, 'result.pdf'))
    await userEvent.type(await screen.findByLabelText('Password', undefined, { timeout: 20_000 }), 'river stone')
    await userEvent.type(screen.getByLabelText('The same password again'), 'river ston')
    expect(screen.getByRole('button', { name: 'Save with the password' })).toHaveProperty('disabled', true)
    screen.getByText('The two are not the same yet.')
    await userEvent.type(screen.getByLabelText('The same password again'), 'e')
    await press('Save with the password')
    await screen.findByText('Your file is ready', undefined, { timeout: 20_000 })
    expect(saved[0].name).toBe('result-locked.pdf')
    const locked = new File([saved[0].blob as BlobPart], saved[0].name, { type: 'application/pdf' })
    cleanup()

    render(<SheetsTool />)
    await choose('Choose a PDF', locked)
    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toContain('result-locked.pdf is locked')
    expect(screen.getByRole('link', { name: 'Take the password off' }).getAttribute('href')).toBe('/password')
    cleanup()

    render(<PasswordTool />)
    await choose('Choose a PDF', locked)
    const box = await screen.findByLabelText('Password')
    expect(screen.queryByLabelText('The same password again')).toBeNull()
    await userEvent.type(box, 'river')
    await press('Save without the password')
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('does not open this PDF'))
    await userEvent.type(box, ' stone{Enter}')
    await screen.findByText('Your file is ready')
    expect(saved[1].name).toBe('result-unlocked.pdf')
    expect(await widths(saved[1].blob)).toEqual([301, 302])
  })
})

describe('fill and sign', () => {
  const press = (name: string) => userEvent.click(screen.getByRole('button', { name }))
  /** A press on the page itself, in points, because the page has no size here. */
  const touch = (x: number, y: number) => fireEvent.click(document.querySelector('.paper')!, { clientX: x, clientY: y })
  const open = async (file: File) => {
    render(<FillTool />)
    await choose('Choose a PDF', file)
    await screen.findByRole('button', { name: 'Signature' }, { timeout: 20_000 })
  }
  const save = async () => {
    await press('Save the PDF')
    await screen.findByText('Your file is ready', undefined, { timeout: 20_000 })
  }

  it('fills the boxes of a form, and only saves once something changed', async () => {
    await open(await sample('form.pdf'))
    screen.getByText(/^Press a box to fill it in/)
    expect(screen.getByRole('button', { name: 'Save the PDF' })).toHaveProperty('disabled', true)
    const name = screen.getByLabelText('Full name')
    await userEvent.type(name, 'Nusrat Jahan')
    const help = screen.getByLabelText('Help with events')
    await userEvent.click(help)
    expect(help).toHaveProperty('checked', true)
    await userEvent.click(help)
    expect(help).toHaveProperty('checked', false)
    const third = screen.getByLabelText('year: 3')
    await userEvent.click(third)
    expect(third).toHaveProperty('checked', true)
    await save()
    expect(saved[0].name).toBe('form-filled.pdf')
    expect((await wordsOn(saved[0].blob)).found.map((word) => word.text)).toContain('Nusrat Jahan')
  })

  it('puts words where the page is pressed, moves, grows and removes things', async () => {
    await open(await pdf(2, 'scan.pdf'))
    screen.getByText(/^This PDF has no boxes/)
    await press('Text')
    screen.getByText('Press the page where the words should start.')
    touch(50, 100)
    await userEvent.type(screen.getByLabelText('Type here'), 'Hello')
    await press('Bigger')
    await press('Blue')
    expect((screen.getByLabelText('Type here').parentElement as HTMLElement).style.color).toBe('rgb(28, 63, 148)')
    const words = screen.getByRole('group', { name: 'Text: Hello' })
    words.focus()
    await userEvent.keyboard('{ArrowRight}{Shift>}{ArrowDown}{/Shift}')

    await press('Next')
    await press('Tick')
    touch(200, 200)
    await userEvent.keyboard('{Escape}')
    screen.getByRole('group', { name: 'Tick' }).focus()
    await userEvent.keyboard('{Delete}')
    expect(screen.queryByRole('group', { name: 'Tick' })).toBeNull()

    // Nothing typed means nothing kept.
    await press('Text')
    touch(20, 20)
    await press('Previous')
    await press('See it finished')
    await screen.findByRole('dialog', { hidden: true })
    expect(ends()).toEqual(['true', 'false'])
    fireEvent.click(within(screen.getByRole('dialog', { hidden: true })).getByRole('button', { name: 'Close', hidden: true }))
    await save()
    const { found, width } = await wordsOn(saved[0].blob, 1)
    expect(found.map((word) => word.text)).toEqual(['Hello'])
    expect(found[0].x * width).toBeCloseTo(51, 0)
    expect((await wordsOn(saved[0].blob, 2)).found).toEqual([])
  })

  it('signs with a typed name, then lets it be changed for a drawn one', async () => {
    await open(await pdf(1, 'letter.pdf'))
    await press('Signature')
    await userEvent.click(screen.getByRole('tab', { name: 'Type' }))
    await userEvent.type(screen.getByLabelText('Your name'), 'Nusrat')
    await press('Use this signature')
    await screen.findByText('Press the page where the signature should go.')
    touch(150, 300)
    const first = screen.getByRole('group', { name: 'Signature' }).querySelector('img')!.src

    await press('Change it')
    const pad = screen.getByRole('img', { name: 'Draw your signature here' })
    pad.getBoundingClientRect = () => ({ left: 0, top: 0, width: 500, height: 200 }) as DOMRect
    for (const [type, x, y] of [['Down', 100, 100], ['Move', 200, 60], ['Move', 300, 140], ['Up', 300, 140]] as const) {
      fireEvent(pad, new MouseEvent(`pointer${type.toLowerCase()}`, { bubbles: true, clientX: x, clientY: y }))
    }
    await press('Use this signature')
    await waitFor(() => expect(screen.getByRole('group', { name: 'Signature' }).querySelector('img')!.src).not.toBe(first))
    await save()
    const [picture, ...more] = await picturesOn(saved[0].blob)
    expect(more).toEqual([])
    expect((picture.right - picture.left) * 301).toBeCloseTo(150, 0)
  })

  it('lifts a signature from a photo, and says when there is none in it', async () => {
    await open(await pdf(1, 'letter.pdf'))
    await press('Signature')
    await userEvent.click(screen.getByRole('tab', { name: 'Photo' }))
    const paper = async (ink: boolean) => {
      const canvas = makeCanvas(600, 300)
      const ctx = context2d(canvas)
      ctx.fillStyle = '#e8e4da'
      ctx.fillRect(0, 0, 600, 300)
      ctx.strokeStyle = '#23305e'
      ctx.lineWidth = 7
      if (ink) ctx.strokeRect(150, 100, 300, 90)
      return fileFrom(canvas, 'paper.png', 'image/png')
    }
    await choose('Choose the photo', await paper(false))
    expect((await screen.findByRole('alert')).textContent).toContain('No writing was found')
    await choose('Choose another photo', await paper(true))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Use this signature' })).toHaveProperty('disabled', false))
    expect(screen.queryByRole('alert')).toBeNull()
    await press('Use this signature')
    await screen.findByText('Press the page where the signature should go.')
    touch(150, 300)
    await save()
    const [picture] = await picturesOn(saved[0].blob)
    // Cut close to the ink: 300 by 90 and a little edge.
    expect(((picture.right - picture.left) * 301) / ((picture.bottom - picture.top) * 400)).toBeCloseTo(315 / 105, 0)
  })
})
