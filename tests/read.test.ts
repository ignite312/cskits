import { GlobalFonts } from '@napi-rs/canvas'
import { cpSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { context2d, makeCanvas } from '@/lib/canvas'
import { scanPhoto } from '@/lib/image/scan'
import { TextReader } from '@/lib/text/reader'
import { joinLines, tidyText } from '@/lib/text/tidy'
import { fileFrom } from './helpers'

describe('tidying what was read', () => {
  it('writes Bangla letters the way a keyboard does', () => {
    expect(tidyText('\u09ac\u09c7\u09be\u09a8')).toBe('বোন')
    expect(tidyText('আমি যাই | তুমি থাকো ।')).toBe('আমি যাই। তুমি থাকো।')
    expect(tidyText('a | b')).toBe('a | b')
    expect(tidyText('one  \n\n\n\ntwo\n')).toBe('one\n\ntwo')
  })

  it('joins lines and keeps paragraphs', () => {
    expect(joinLines('The library opens\nat nine.\n\nBooks are lent for a fort-\nnight.')).toBe('The library opens at nine.\n\nBooks are lent for a fortnight.')
    expect(joinLines('নদীর পানি\nমাঠে উঠে আসে।')).toBe('নদীর পানি মাঠে উঠে আসে।')
  })
})

describe('reading pictures, with the real reader', () => {
  const data = mkdtempSync(join(tmpdir(), 'reader-'))
  for (const language of ['ben', 'eng']) cpSync(`node_modules/@tesseract.js-data/${language}/4.0.0_best_int/${language}.traineddata.gz`, join(data, `${language}.traineddata.gz`))
  const reader = new TextReader({ langPath: data, cacheMethod: 'none' })
  afterAll(() => {
    reader.stop()
    rmSync(data, { recursive: true })
  })
  GlobalFonts.registerFromPath('public/fonts/notebook/NotoSansBengali-Regular.ttf', 'Test Bangla')
  GlobalFonts.registerFromPath('public/fonts/notebook/DejaVuSans.ttf', 'Test Latin')

  const lines = ['আমাদের গ্রামের পাশ দিয়ে একটি ছোট নদী বয়ে গেছে।', 'The library opens at nine in the morning.', 'শেষ তারিখ ১৫ জানুয়ারি, সকাল ৯টা।']
  const read = async (ink: string, paper: string, text = lines) => {
    const canvas = makeCanvas(1300, 500)
    const ctx = context2d(canvas)
    ctx.fillStyle = paper
    ctx.fillRect(0, 0, 1300, 500)
    ctx.fillStyle = ink
    ctx.font = '38px "Test Bangla", "Test Latin"'
    text.forEach((line, i) => ctx.fillText(line, 80, 120 + i * 90))
    const { blob } = await scanPhoto(await fileFrom(canvas, 'a.png', 'image/png'), null, 'black', 1700)
    const steps: string[] = []
    // In Node the library takes bytes, not files.
    const reading = await reader.read(Buffer.from(await blob.arrayBuffer()) as unknown as Blob, (step) => steps.at(-1) !== step && steps.push(step))
    return { ...reading, steps }
  }

  it('reads Bangla and English from the same page', async () => {
    const { text, sure, steps } = await read('#222', '#f4f1e8')
    expect(text.split(/\n+/)).toEqual(lines)
    expect(sure).toBeGreaterThan(80)
    expect(steps).toEqual(['start', 'read'])
  })

  it('reads light letters on a dark screen', async () => {
    expect((await read('#e8eaed', '#1b2530')).text.split(/\n+/)).toEqual(lines)
  })

  it('finds no text on an empty page', async () => {
    expect(await read('#222', '#fff', [])).toMatchObject({ text: '', doubts: [] })
  })

  it('says so when the language files do not arrive, and can try again', async () => {
    const lost = new TextReader({ langPath: join(data, 'nowhere'), cacheMethod: 'none' })
    for (let i = 0; i < 2; i++) await expect(lost.read(Buffer.from('') as unknown as Blob)).rejects.toMatchObject({ said: ['readerNotLoaded'] })
  })
})
