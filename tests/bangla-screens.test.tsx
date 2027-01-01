// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import NotFound from '@/app/not-found'
import Home from '@/app/page'
import { CompressTool } from '@/components/compress/CompressTool'
import { ExtractTool } from '@/components/extract/ExtractTool'
import { FillTool } from '@/components/fill/FillTool'
import { HomeDrop } from '@/components/home/HomeDrop'
import { MergeTool } from '@/components/merge/MergeTool'
import { NotebookTool } from '@/components/notebook/NotebookTool'
import { PhotoStudio } from '@/components/photo/PhotoStudio'
import { HandoffProvider } from '@/components/shell/Handoff'
import { Header } from '@/components/shell/Header'
import { LanguageProvider } from '@/components/shell/Language'
import { PasswordTool } from '@/components/password/PasswordTool'
import { ReadTool } from '@/components/read/ReadTool'
import { ScanTool } from '@/components/scan/ScanTool'
import { SheetsTool } from '@/components/sheets/SheetsTool'
import { StampTool } from '@/components/stamp/StampTool'
import type { Lang } from '@/lib/words'
import { choose, fakeReader, pdf, photo, prepareBrowser } from './browser'
import { hasLatinDigits, leftInEnglish } from './english'
import { fileFrom, scene, sheetOnTable } from './helpers'

const saved = vi.hoisted(() => [] as { blob: Blob; name: string }[])
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => '/' }))
vi.mock('next/font/google', () => ({ Galada: () => ({ className: '', style: { fontFamily: 'serif' } }) }))
vi.mock('@/lib/download', () => ({ downloadBlob: (blob: Blob, name: string) => saved.push({ blob, name }) }))

const reader = fakeReader()
vi.mock('tesseract.js', () => ({ createWorker: () => reader.createWorker() }))

beforeAll(prepareBrowser)
beforeEach(() => {
  saved.length = 0
  document.cookie = 'lang=; path=/; max-age=0'
  window.history.replaceState(null, '', '/')
})
afterEach(cleanup)

const show = (screenful: React.ReactNode, start: Lang = 'bn') =>
  render(
    <LanguageProvider start={start}>
      <HandoffProvider>
        <Header />
        {screenful}
      </HandoffProvider>
    </LanguageProvider>
  )

/** Everything people see or hear, read from the page as it is now. */
function missed() {
  const bad = (text: string) => leftInEnglish(text).length || hasLatinDigits(text)
  const found = new Set<string>()
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  while (walk.nextNode()) if (bad(walk.currentNode.nodeValue!)) found.add(walk.currentNode.nodeValue!)
  for (const element of document.querySelectorAll('*')) {
    for (const name of ['aria-label', 'title', 'alt', 'placeholder']) {
      const text = element.getAttribute(name)
      if (text && bad(text)) found.add(`${name}: ${text}`)
    }
  }
  return [...found]
}
const ready = (name: string | RegExp) => waitFor(() => expect(screen.getByRole('button', { name })).toHaveProperty('disabled', false), { timeout: 20_000 })

describe('the switch', () => {
  it('changes the words in place, keeps the open files and remembers the choice', async () => {
    show(<HomeDrop />, 'en')
    await choose('Choose files', await photo())
    await screen.findByText('What does it need?')
    await userEvent.click(screen.getByRole('button', { name: 'বাংলা' }))
    screen.getByText('কী করতে চান?')
    screen.getByText(/me\.jpg|১টি ফাইল/)
    expect(document.cookie).toContain('lang=bn')
    await userEvent.click(screen.getByRole('button', { name: 'English' }))
    screen.getByText('What does it need?')
    expect(document.cookie).toContain('lang=en')
  })

  it('puts an error that is already showing into the other language', async () => {
    show(<ExtractTool />, 'en')
    await choose('Choose a PDF', new File(['not a pdf'], 'bad.pdf', { type: 'application/pdf' }))
    const before = (await screen.findByRole('alert')).textContent!
    await userEvent.click(screen.getByRole('button', { name: 'বাংলা' }))
    const after = screen.getByRole('alert').textContent!
    expect(after).toContain('bad.pdf')
    expect(after).not.toBe(before)
    expect(leftInEnglish(after)).toEqual([])
  })

  it('uses the remembered language where a page came in the other one', async () => {
    document.cookie = 'lang=bn; path=/'
    show(<NotFound />, 'en')
    await screen.findByText('এখানে কোনো পেজ নেই')
  })

  it('keeps Bangla for someone who opened a /bn link, at the usual address', async () => {
    window.history.replaceState(null, '', '/bn/merge?a=1')
    show(<MergeTool />)
    expect(window.location.pathname + window.location.search).toBe('/merge?a=1')
    expect(document.cookie).toContain('lang=bn')
  })
})

describe('no English is left', () => {
  it.each([
    ['home', <Home key="1" />],
    ['not found', <NotFound key="2" />],
    ['extract', <ExtractTool key="3" />],
    ['pictures', <ExtractTool key="4" door="pictures" />],
    ['merge', <MergeTool key="5" />],
    ['compress', <CompressTool key="6" />],
    ['smaller photos', <CompressTool key="7" door="shrink" />],
    ['page numbers', <StampTool key="11" />],
    ['pages on one sheet', <SheetsTool key="12" />],
    ['passwords', <PasswordTool key="13" />],
    ['fill and sign', <FillTool key="14" />],
    ['scan', <ScanTool key="15" />],
    ['photo', <PhotoStudio key="8" />],
    ['form photo', <PhotoStudio key="9" door="form" />],
    ['background', <PhotoStudio key="10" door="background" />],
  ])('before a file: %s', (_, screenful) => {
    show(screenful)
    expect(missed()).toEqual([])
  })

  it('while extracting pages, typed in Bengali digits', async () => {
    show(<ExtractTool />)
    await choose('PDF বাছুন', await pdf(6, 'book.pdf'))
    await userEvent.click(await screen.findByRole('button', { name: 'পেজ ২' }))
    const box = screen.getByLabelText('পেজ নম্বর')
    expect(box).toHaveProperty('value', '২')
    fireEvent.change(box, { target: { value: '১-৯' } })
    expect(missed()).toEqual([])
    await userEvent.clear(box)
    await userEvent.type(box, '১, ৫-৬')
    expect(missed()).toEqual([])
    await userEvent.click(screen.getByRole('button', { name: '৩টি পেজ সেভ করুন' }))
    await screen.findByText('আপনার ফাইল রেডি')
    expect(saved[0].name).toBe('book-pages.pdf')
    expect(missed()).toEqual([])
  })

  it('while numbering pages, in Bengali digits from the start', async () => {
    show(<StampTool />)
    await choose('PDF বাছুন', await pdf(12, 'notes.pdf'))
    expect(await screen.findByLabelText('বাংলা, ১ ২ ৩')).toHaveProperty('checked', true)
    await userEvent.click(screen.getByLabelText('দুটোই'))
    const from = screen.getByLabelText('কোন পেজ থেকে নম্বর বসবে')
    await userEvent.clear(from)
    await userEvent.type(from, '১২')
    expect(missed()).toEqual([])
    await ready('PDF সেভ করুন')
    await userEvent.type(from, '৩')
    expect((await screen.findByRole('alert')).textContent).toContain('১ থেকে ১২')
  })

  it('while filling in a form and signing it', async () => {
    show(<FillTool />)
    await choose('PDF বাছুন', await pdf(2, 'form.pdf'))
    await userEvent.click(await screen.findByRole('button', { name: 'তারিখ' }, { timeout: 20_000 }))
    expect(missed()).toEqual([])
    fireEvent.click(document.querySelector('.paper')!, { clientX: 40, clientY: 40 })
    expect(screen.getByRole('group', { name: /^লেখা: [০-৯]{2}/ })).toBeTruthy()
    expect(missed()).toEqual([])
    await userEvent.click(screen.getByRole('button', { name: 'স্বাক্ষর' }))
    for (const tab of ['আঁকুন', 'টাইপ', 'ছবি']) {
      await userEvent.click(screen.getByRole('tab', { name: tab }))
      expect(missed()).toEqual([])
    }
  })

  it('while scanning photos of notes', async () => {
    show(<ScanTool />)
    const notes = sheetOnTable([[0.2, 0.1], [0.8, 0.14], [0.86, 0.86], [0.12, 0.8]], 600, 800)
    await choose('ছবি বাছুন', [await fileFrom(notes, 'a.jpg', 'image/jpeg'), await fileFrom(scene(400, 300), 'b.jpg', 'image/jpeg')])
    await ready('২টি পেজ সেভ করুন')
    expect(missed()).toEqual([])
    await userEvent.click(screen.getByRole('button', { name: '২টির মধ্যে ২ নম্বর পেজ, b.jpg' }))
    screen.getByText(/পুরো ছবিটাই নেওয়া হয়েছে/)
    await userEvent.click(screen.getByRole('tab', { name: 'কোনা' }))
    expect(missed()).toEqual([])
    await userEvent.click(screen.getByRole('button', { name: '২টি পেজ সেভ করুন' }))
    await screen.findByText('আপনার ফাইল রেডি', undefined, { timeout: 20_000 })
    expect(missed()).toEqual([])
  })

  it('while reading text from pictures', async () => {
    reader.pages.splice(0, 9, 'নদীর পানি? মাঠে', '~ কখগ', '')
    show(<ReadTool />)
    await choose('ছবি বাছুন', [await photo(400, 300, 'a.jpg'), await photo(400, 300, 'b.jpg')])
    await ready('সব লেখা কপি করুন')
    screen.getByRole('button', { name: 'পানি' })
    expect(missed()).toEqual([])
    fireEvent.click(screen.getByRole('button', { name: 'টেক্সট ফাইল সেভ করুন' }))
    screen.getByText(/a\.txt নামে সেভ হয়েছে/)
    await userEvent.click(screen.getByRole('button', { name: 'English' }))
    screen.getByText(/^Saved as a\.txt/)
    await userEvent.click(screen.getByRole('button', { name: 'বাংলা' }))
    fireEvent.click(screen.getByRole('button', { name: 'পরের' }))
    screen.getByText(/হাতের লেখা সাধারণত/)
    expect(missed()).toEqual([])
    fireEvent.click(screen.getByRole('button', { name: 'আবার পড়ুন' }))
    await screen.findByText(/কোনো লেখা পাওয়া যায়নি/, undefined, { timeout: 20_000 })
    expect(missed()).toEqual([])
  })

  it('while putting several pages on one sheet', async () => {
    show(<SheetsTool />)
    await choose('PDF বাছুন', await pdf(9, 'notes.pdf'))
    await screen.findByText(/^৯টি পেজ, লাগবে ৫ পাতা/)
    expect(missed()).toEqual([])
    await userEvent.click(screen.getByRole('button', { name: 'PDF সেভ করুন' }))
    await screen.findByText('আপনার ফাইল রেডি')
    expect(missed()).toEqual([])
  })

  it('while putting a password on, and taking it off', async () => {
    show(<PasswordTool />)
    await choose('PDF বাছুন', await pdf(2, 'result.pdf'))
    await userEvent.type(await screen.findByLabelText('পাসওয়ার্ড'), 'নদী')
    await userEvent.type(screen.getByLabelText('একই পাসওয়ার্ড আরেকবার'), 'ন')
    expect(missed()).toEqual([])
    await userEvent.type(screen.getByLabelText('একই পাসওয়ার্ড আরেকবার'), 'দী')
    await userEvent.click(screen.getByRole('button', { name: 'পাসওয়ার্ডসহ সেভ করুন' }))
    await screen.findByText('আপনার ফাইল রেডি', undefined, { timeout: 20_000 })
    expect(missed()).toEqual([])
    cleanup()

    show(<PasswordTool />)
    await choose('PDF বাছুন', new File([saved[0].blob as BlobPart], 'result.pdf', { type: 'application/pdf' }))
    await userEvent.type(await screen.findByLabelText('পাসওয়ার্ড'), 'নদ')
    await userEvent.click(screen.getByRole('button', { name: 'পাসওয়ার্ড ছাড়া সেভ করুন' }))
    await screen.findByRole('alert')
    expect(missed()).toEqual([])
  })

  it('while merging, with a place typed in Bengali digits', async () => {
    show(<MergeTool />)
    await choose('ফাইল বাছুন', [await pdf(3, 'a.pdf'), await photo(), new File(['x'], 'notes.txt', { type: 'text/plain' })])
    await screen.findByText('২টি ফাইল থেকে ৪টি পেজ')
    expect(missed()).toEqual([])
    await userEvent.click(screen.getByRole('button', { name: /^১ নম্বরে/ }))
    await userEvent.click(screen.getByRole('button', { name: 'ডানে ঘোরান' }))
    await userEvent.click(screen.getByRole('button', { name: 'কোথায় যাবে' }))
    expect(missed()).toEqual([])
    await userEvent.type(screen.getByLabelText(/^নতুন PDF-এ কত নম্বরে/), '৪{Enter}')
    expect(screen.getByRole('button', { name: /^৪ নম্বরে/ }).getAttribute('aria-label')).toContain('a.pdf-এর পেজ ১, ৯০ ডিগ্রি')
    await userEvent.click(screen.getByRole('button', { name: '৪টি পেজ সেভ করুন' }))
    await screen.findByText('আপনার ফাইল রেডি')
    expect(missed()).toEqual([])
  })

  it('while making a photo smaller, with a limit in Bengali digits', async () => {
    show(<CompressTool door="shrink" />)
    await choose('ছবি বাছুন', await photo(900, 700))
    await ready('ফাইল সেভ করুন')
    expect(missed()).toEqual([])
    await userEvent.click(screen.getByLabelText(/^লিমিটের মধ্যে/))
    const box = screen.getByLabelText('প্রতি ফাইল সর্বোচ্চ')
    expect(box).toHaveProperty('value', '২০০')
    await userEvent.clear(box)
    await userEvent.type(box, '৩০')
    await waitFor(() => expect(screen.getByRole('button', { name: 'ফাইল সেভ করুন' })).toHaveProperty('disabled', true))
    await ready('ফাইল সেভ করুন')
    expect(missed()).toEqual([])
    await userEvent.click(screen.getByRole('button', { name: 'ফাইল সেভ করুন' }))
    expect(saved[0].blob.size).toBeLessThanOrEqual(30_000)
  })

  it('while changing a photo, in every tab', async () => {
    show(<PhotoStudio />)
    await choose('ছবি বাছুন', await photo(800, 600))
    await userEvent.click(await screen.findByLabelText(/^পাসপোর্ট সাইজ/))
    expect(screen.getByLabelText('প্রস্থ')).toHaveProperty('value', '৩৫')
    fireEvent.change(screen.getByLabelText('প্রস্থ'), { target: { value: '৪০' } })
    expect(missed()).toEqual([])
    await userEvent.click(screen.getByRole('tab', { name: 'ব্যাকগ্রাউন্ড' }))
    await userEvent.click(screen.getByLabelText('কিছুই না'))
    await screen.findByText(/কোনো মানুষ পাওয়া যায়নি/, undefined, { timeout: 20_000 })
    expect(missed()).toEqual([])
    await userEvent.click(screen.getByRole('button', { name: 'কাটার দাগ হাতে ঠিক করুন' }))
    expect(missed()).toEqual([])
    await userEvent.click(screen.getByRole('tab', { name: 'ফাইল' }))
    await userEvent.type(screen.getByLabelText('সর্বোচ্চ কত KB'), '৫০০')
    expect(screen.getByRole('button', { name: '৫০০ KB' }).getAttribute('aria-pressed')).toBe('true')
    await ready('ছবি সেভ করুন')
    expect(missed()).toEqual([])
    await userEvent.click(screen.getByRole('button', { name: 'ছবি সেভ করুন' }))
    await screen.findByText(/সেভ হয়েছে/)
    // 40 × 45 mm at 300 dots per inch.
    expect(saved[0].name).toBe('me-472x531.png')
    expect(missed()).toEqual([])
  })

  it('while making a notebook, down to the editor', async () => {
    show(<NotebookTool />)
    expect(missed()).toEqual([])
    await choose('ফাইল বাছুন', [new File(['int x; // 你'], 'dsu.cpp'), new File(['int y;'], 'flow.cpp'), new File(['x'], 'photo.jpg')])
    await screen.findByText('২টি লেখা যোগ হয়েছে।')
    await userEvent.click(await screen.findByRole('button', { name: '১টি দেখে নিন' }, { timeout: 20_000 }))
    await userEvent.click(screen.getByRole('button', { name: 'বদলান' }))
    await userEvent.click(screen.getByRole('button', { name: 'নতুন অধ্যায়' }))
    await userEvent.click(screen.getByRole('tab', { name: 'চেহারা' }))
    await userEvent.click(screen.getByLabelText('প্রচ্ছদ'))
    const own = new Set(['dsu', 'flow'])
    expect(missed().filter((text) => !own.has(text) && !/^aria-label: dsu বদলান$/.test(text))).toEqual([])
    await ready('PDF সেভ করুন')
    await userEvent.click(screen.getByRole('button', { name: 'PDF সেভ করুন' }))
    await screen.findByText('আপনার ফাইল রেডি', undefined, { timeout: 20_000 })
    expect(saved[0].name).toBe('notebook.pdf')
  }, 40_000)
})
