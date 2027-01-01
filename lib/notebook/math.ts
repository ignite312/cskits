import { liteAdaptor, type LiteAdaptor } from 'mathjax-full/js/adaptors/liteAdaptor.js'
import type { LiteElement } from 'mathjax-full/js/adaptors/lite/Element.js'
import { RegisterHTMLHandler } from 'mathjax-full/js/handlers/html.js'
import { TeX } from 'mathjax-full/js/input/tex.js'
import 'mathjax-full/js/input/tex/base/BaseConfiguration.js'
import 'mathjax-full/js/input/tex/ams/AmsConfiguration.js'
import 'mathjax-full/js/input/tex/newcommand/NewcommandConfiguration.js'
import 'mathjax-full/js/input/tex/boldsymbol/BoldsymbolConfiguration.js'
import { mathjax } from 'mathjax-full/js/mathjax.js'
import { SVG } from 'mathjax-full/js/output/svg.js'

/** Formulas as plain shapes. Distances are in thousandths of the text size, with y going up from the baseline. */

export type Matrix = [number, number, number, number, number, number]
export type Sign = { d: string; text: string; m: Matrix; clip?: Box }
export type Box = { x: number; y: number; w: number; h: number }
export type Formula = { width: number; height: number; depth: number; signs: Sign[]; bars: Box[]; words: { text: string; x: number; y: number; size: number; end: number }[] }

let adaptor: LiteAdaptor
let typeset: ((tex: string, display: boolean) => LiteElement) | null = null

function start() {
  adaptor = liteAdaptor()
  RegisterHTMLHandler(adaptor)
  const page = mathjax.document('', {
    InputJax: new TeX({
      packages: ['base', 'ams', 'newcommand', 'boldsymbol'],
      // Anything it can't read is handled by the caller, which prints the source instead.
      formatError: (_: unknown, error: Error) => {
        throw error
      },
    }),
    OutputJax: new SVG({ fontCache: 'none' }),
  })
  return (tex: string, display: boolean) => page.convert(tex, { display, em: 16, ex: 8, containerWidth: 1e6 }) as LiteElement
}

const times = (a: Matrix, b: Matrix): Matrix => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]]

function readTransform(value: string): Matrix {
  let m: Matrix = [1, 0, 0, 1, 0, 0]
  for (const [, name, list] of value.matchAll(/(\w+)\(([^)]*)\)/g)) {
    const n = list.split(/[\s,]+/).filter(Boolean).map(Number)
    if (name === 'translate') m = times(m, [1, 0, 0, 1, n[0], n[1] ?? 0])
    else if (name === 'scale') m = times(m, [n[0], 0, 0, n[1] ?? n[0], 0, 0])
    else if (name === 'matrix') m = times(m, n as Matrix)
  }
  return m
}

const cover = (m: Matrix, x: number, y: number, w: number, h: number): Box => {
  const xs = [m[0] * x + m[4], m[0] * (x + w) + m[4]]
  const ys = [m[3] * y + m[5], m[3] * (y + h) + m[5]]
  return { x: Math.min(...xs), y: Math.min(...ys), w: Math.abs(xs[1] - xs[0]), h: Math.abs(ys[1] - ys[0]) }
}

/** Throws when the formula uses something that can't be drawn. */
export function makeFormula(tex: string, display: boolean): Formula {
  typeset ??= start()
  // A page reference can't be drawn at the edge of a formula, so a tag follows it instead.
  const svg = adaptor.firstChild(typeset(tex.replace(/\\tag\*?\{([^{}]*)\}/g, '\\qquad\\text{($1)}'), display)) as LiteElement
  const number = (node: LiteElement, name: string) => Number.parseFloat(adaptor.getAttribute(node, name) ?? '') || 0
  const view = adaptor.getAttribute(svg, 'viewBox').split(' ').map(Number)
  const out: Formula = { width: view[2], height: -view[1], depth: view[3] + view[1], signs: [], bars: [], words: [] }

  const walk = (node: LiteElement, outer: Matrix, clip?: Box) => {
    const kind = adaptor.kind(node)
    if (kind === 'title' || kind.startsWith('#')) return
    const own = adaptor.getAttribute(node, 'transform')
    let m = own ? times(outer, readTransform(own)) : outer
    if (kind === 'path') {
      const d = adaptor.getAttribute(node, 'd')
      const code = Number.parseInt(adaptor.getAttribute(node, 'data-c') ?? '', 16)
      if (d) out.signs.push({ d, text: code ? String.fromCodePoint(code).normalize('NFKC') : ' ', m, clip })
    } else if (kind === 'rect') {
      out.bars.push(cover(m, number(node, 'x'), number(node, 'y'), number(node, 'width'), number(node, 'height')))
    } else if (kind === 'line') {
      const [x1, y1, x2, y2] = ['x1', 'y1', 'x2', 'y2'].map((name) => number(node, name))
      out.bars.push(cover(m, Math.min(x1, x2) - (x1 === x2 ? 20 : 0), Math.min(y1, y2) - (y1 === y2 ? 20 : 0), Math.abs(x2 - x1) || 40, Math.abs(y2 - y1) || 40))
    } else if (kind === 'text') {
      // Letters outside the formula font come one by one. Put together again, they can join the way Bangla does.
      const word = { text: adaptor.textContent(node), x: m[4], y: m[5], size: Math.abs(m[3]) * (number(node, 'font-size') || 884) }
      const last = out.words[out.words.length - 1]
      if (last && last.y === word.y && last.size === word.size && Math.abs(last.end - word.x) < 30) {
        last.text += word.text
        last.end += 600
      } else out.words.push({ ...word, end: word.x + 600 })
    } else {
      if (kind === 'svg' && node !== svg) {
        // A window onto a longer shape, used to stretch brackets.
        const window = (adaptor.getAttribute(node, 'viewBox') ?? '').split(' ').map(Number)
        const [x, y, w, h] = ['x', 'y', 'width', 'height'].map((name) => number(node, name))
        if (window.length === 4) {
          m = times(m, [1, 0, 0, 1, x - window[0], y - window[1]])
          clip = cover(m, window[0], window[1], w || window[2], h || window[3])
        } else m = times(m, [1, 0, 0, 1, x, y])
      }
      for (const child of adaptor.childNodes(node)) walk(child as LiteElement, m, clip)
    }
  }
  walk(svg, [1, 0, 0, -1, 0, 0])
  return out
}
