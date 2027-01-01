// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { NotebookTool } from '@/components/notebook/NotebookTool'
import { HandoffProvider } from '@/components/shell/Handoff'
import { LanguageProvider } from '@/components/shell/Language'
import { readProject } from '@/lib/notebook/project'
import { choose, prepareBrowser } from './browser'

const saved = vi.hoisted(() => [] as { blob: Blob; name: string }[])
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => '/notebook' }))
vi.mock('@/lib/download', () => ({ downloadBlob: (blob: Blob, name: string) => saved.push({ blob, name }) }))

beforeAll(prepareBrowser)
beforeEach(() => {
  saved.length = 0
  render(
    <LanguageProvider start="en">
      <HandoffProvider>
        <NotebookTool />
      </HandoffProvider>
    </LanguageProvider>
  )
})
afterEach(cleanup)

const file = (name: string, text = '// code\nint x;') => new File([text], name)
const press = (name: string | RegExp) => userEvent.click(screen.getByRole('button', { name }))
const rows = () => [...document.querySelectorAll('.tree-name > span')].map((e) => e.textContent)
const pages = (text: RegExp) => waitFor(() => expect(document.querySelector('.maker-count p')?.textContent).toMatch(text), { timeout: 20_000 })

describe('the contest notebook', () => {
  it('goes from files to a PDF', async () => {
    await choose('Choose files', [file('dsu.cpp'), file('flow.cpp'), file('photo.jpg')])
    expect(await screen.findByText('2 entries added.')).toBeTruthy()
    expect(screen.getByText('1 file left out')).toBeTruthy()
    await pages(/1 page, 2 entries/)
    await userEvent.type(screen.getByLabelText('Team name'), 'Night Owls')
    await press('Save the PDF')
    await screen.findByText('Your file is ready', undefined, { timeout: 20_000 })
    expect(saved[0].name).toBe('Night Owls notebook.pdf')
    expect(Buffer.from(await saved[0].blob.arrayBuffer()).subarray(0, 5).toString()).toBe('%PDF-')
  }, 40_000)

  it('shows where the bigger view ends', async () => {
    await choose('Choose files', [file('dsu.cpp')])
    await pages(/1 page, 1 entry/)
    await userEvent.click(await screen.findByRole('button', { name: 'See page 1 bigger' }, { timeout: 20_000 }))
    const inside = within(document.querySelector<HTMLElement>('dialog.viewer')!)
    for (const name of ['Previous', 'Next']) expect(inside.getByRole('button', { name, hidden: true }).getAttribute('aria-disabled')).toBe('true')
  }, 40_000)

  it('renames, moves, leaves out and undoes', async () => {
    await choose('Choose files', [file('a.cpp'), file('b.cpp')])
    await screen.findByText('2 entries added.')
    await press('New section')
    await userEvent.type(screen.getByLabelText('Name'), 'Graphs{Enter}')
    expect(rows()).toEqual(['a', 'b', 'Graphs'])
    await press('a')
    await userEvent.selectOptions(screen.getByLabelText('Move to'), 'Graphs')
    expect(rows()).toEqual(['b', 'Graphs', 'a'])
    await press('Leave out')
    await pages(/1 page, 1 entry/)
    await press('Edit')
    const dialog = document.querySelector('dialog')!
    const inside = within(dialog)
    fireEvent.change(inside.getByLabelText('Name', { selector: 'input' }), { target: { value: 'Shortest path' } })
    fireEvent.change(inside.getByLabelText('Code or notes'), { target: { value: 'int y;' } })
    fireEvent.submit(dialog.querySelector('form')!)
    expect(rows()).toEqual(['b', 'Graphs', 'Shortest path'])
    for (let i = 0; i < 4; i++) await press('Undo')
    expect(rows()).toEqual(['a', 'b'])
    expect(screen.getByRole('button', { name: 'Undo' })).toHaveProperty('disabled', true)
  }, 40_000)

  it('starts from pasted code, and adds more to the open section', async () => {
    await press('Paste code')
    fireEvent.change(screen.getByLabelText('Code or notes'), { target: { value: 'print(1)' } })
    await userEvent.selectOptions(screen.getByLabelText('Kind'), 'Python')
    await userEvent.type(screen.getByLabelText('Name'), 'One')
    fireEvent.submit(document.querySelector('dialog form')!)
    expect(rows()).toEqual(['One'])
    await pages(/1 page, 1 entry/)
  }, 40_000)

  it('saves a project that opens again, and undo brings the old one back', async () => {
    await press('Try an example')
    await pages(/8 entries/)
    await press('Save project')
    const project = await saved[0].blob.text()
    expect(readProject(project)!.team).toBe('Team Example')
    await userEvent.click(screen.getAllByRole('button', { name: /^Setup/ })[0])
    await press('Remove')
    await userEvent.clear(screen.getByLabelText('Team name'))
    await userEvent.type(screen.getByLabelText('Team name'), 'Others')
    await choose('Files', file('mine.json', project))
    await screen.findByText('The project is open, as you left it.')
    expect(screen.getByLabelText('Team name')).toHaveProperty('value', 'Team Example')
    expect(rows()).toContain('Setup')
    await press('Undo')
    expect(screen.getByLabelText('Team name')).toHaveProperty('value', 'Others')
    expect(rows()).not.toContain('Setup')
  }, 40_000)

  it('says when there are too many pages, and makes it fit', async () => {
    const long = Array.from({ length: 220 }, (_, i) => `int x${i};`).join('\n')
    await choose('Choose files', file('long.cpp', long))
    await pages(/2 pages/)
    await userEvent.click(screen.getByRole('tab', { name: 'Look' }))
    fireEvent.change(screen.getByLabelText('Most pages allowed'), { target: { value: '1' } })
    await press('Make it fit')
    await screen.findByText(/Code size is now/, undefined, { timeout: 20_000 })
    await pages(/1 page,/)
  }, 40_000)

  it('points at what could not be printed', async () => {
    await choose('Choose files', [file('fine.cpp'), file('odd.cpp', '// 你\nint x;')])
    await userEvent.click(await screen.findByRole('button', { name: '1 to check' }, { timeout: 20_000 }))
    expect(screen.getByText(/print as a box: 你/)).toBeTruthy()
  }, 40_000)

  it('says so when there was no code', async () => {
    await choose('Choose files', file('photo.jpg'))
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('No code or notes'))
  })

  it('lets a dragged row go where it was dropped', async () => {
    await choose('Choose files', [file('a.cpp'), file('b.cpp'), file('c.cpp')])
    await screen.findByText('3 entries added.')
    const all = [...document.querySelectorAll<HTMLElement>('[data-row]')]
    all.forEach((row, i) => (row.getBoundingClientRect = () => ({ top: 200 + i * 50, height: 50 }) as DOMRect))
    document.elementsFromPoint = (_x, y) => [all[Math.floor((y - 200) / 50)]].filter(Boolean)
    const grip = all[2].querySelector('.tree-grip')!
    const at = (type: string, y: number) => fireEvent(grip, Object.assign(new MouseEvent(type, { bubbles: true, cancelable: true, clientX: 10, clientY: y }), { pointerId: 1 }))
    at('pointerdown', 325)
    at('pointermove', 205)
    expect(document.querySelector('.drop-before')).toBeTruthy()
    at('pointerup', 205)
    expect(rows()).toEqual(['c', 'a', 'b'])
  })
})
