import { create, registerFormat, registerShaper, type Font } from 'fontkit/core'
import { TTFFont } from 'fontkit/formats/TTFFont'
import { IndicShaper } from 'fontkit/shapers/IndicShaper'
import type { Shaped, Shaper } from './fonts'

registerFormat(TTFFont)
registerShaper(IndicShaper)

// The engine misplaces a "reph" when a vowel that is drawn early comes before it, as in নির্ণয়. Starting again at each one avoids that.
const REPH = /(?<=[^])(?=\u09b0\u09cd[\u0995-\u09b9\u09dc-\u09df])/

export function makeShaper(bytes: Uint8Array): Shaper {
  const font = create(bytes) as Font
  const scale = 1000 / font.unitsPerEm
  return (text) => {
    const shaped: Shaped = { glyphs: [], width: 0 }
    for (const part of text.split(REPH)) {
      const { glyphs, positions } = font.layout(part)
      glyphs.forEach((glyph, i) => {
        const { xAdvance, xOffset, yOffset } = positions[i]
        shaped.glyphs.push({ id: glyph.id, x: shaped.width + xOffset * scale, y: yOffset * scale, codes: glyph.codePoints })
        shaped.width += xAdvance * scale
      })
    }
    return shaped
  }
}
