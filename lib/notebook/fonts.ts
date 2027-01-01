import type { Font } from './ttf'

export type FontKey = 'mono' | 'monoBold' | 'monoItalic' | 'text' | 'textBold' | 'bangla'

const FILES: Record<FontKey, [string, number?]> = {
  mono: ['DejaVuSansMono'],
  monoBold: ['DejaVuSansMono-Bold'],
  monoItalic: ['DejaVuSansMono-Oblique', -11],
  text: ['DejaVuSans'],
  textBold: ['DejaVuSans-Bold'],
  bangla: ['NotoSansBengali-Regular'],
}

export const FONT_FOLDER = '/fonts/notebook/'

/** A run of Bangla, with every glyph where the script puts it. Distances are in thousandths of the text size. */
export type Shaped = { glyphs: { id: number; x: number; y: number; codes: number[] }[]; width: number }
export type Shaper = (text: string) => Shaped

const fonts = new Map<FontKey, Promise<Font>>()
let shaper: Promise<Shaper> | null = null

async function download(file: string): Promise<Uint8Array> {
  const response = await fetch(`${FONT_FOLDER}${file}.ttf`)
  if (!response.ok) throw new Error('Failed to fetch a font')
  return new Uint8Array(await response.arrayBuffer())
}

export function loadFont(key: FontKey): Promise<Font> {
  let font = fonts.get(key)
  if (!font) {
    const [file, italic] = FILES[key]
    font = Promise.all([import('./ttf'), download(file)]).then(([{ Font }, bytes]) => new Font(file, bytes, italic))
    fonts.set(key, font)
    font.catch(() => fonts.delete(key))
  }
  return font
}

/** Bangla letters join and change places, so its text goes through a real shaping engine, loaded only when needed. */
export function loadShaper(): Promise<Shaper> {
  shaper ??= Promise.all([import('./bangla'), download(FILES.bangla[0])]).then(([{ makeShaper }, bytes]) => makeShaper(bytes))
  shaper.catch(() => (shaper = null))
  return shaper
}
