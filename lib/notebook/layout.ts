import { highlight, languageOf, type Style as CodeStyle, type Token } from './highlight'
import type { Formula } from './math'
import type { Entry, Look, Node, Notebook } from './model'
import { readMarkdown, readTex, splitFormula, type Note, type Span, type Style } from './note'
import { MONO, widthOf, type Atom, type Type } from './text'
import { Sheet, type Bookmark, type Color, type Ink, type Used } from './write'

/** Puts a notebook on pages: what goes in which column, and where every line breaks. All sizes are in points. */

export type Issue = { kind: 'letters' | 'commands'; list: string[] } | { kind: 'formula'; list: string[] }
export type Laid = { sheets: Sheet[]; used: Used; bookmarks: Bookmark[]; pageOf: Record<string, number>; issues: Record<string, Issue[]> }
export type MakeFormula = (tex: string, display: boolean) => Formula

const PAPERS = { a4: [595.28, 841.89], letter: [612, 792] } as const
const SIDE = 13
const TOP = 27
const BOTTOM = 12
const GAP = 8.5
const TAB = 4

const BLACK: Color = [0, 0, 0]
const RULE: Color = [170, 170, 170]
const BAND: Color = [226, 240, 235]
const GREY: Color = [110, 110, 110]
const LINK: Color = [15, 90, 78]

type CodeInk = { font: 'mono' | 'monoBold' | 'monoItalic'; color: Color }
const ink = (color: Color, font: CodeInk['font'] = 'mono'): CodeInk => ({ font, color })
/** The colours most printed notebooks use, dark enough to read on paper. */
const COLORS: Record<CodeStyle, CodeInk> = {
  plain: ink(BLACK), keyword: ink([0, 110, 0], 'monoBold'), type: ink([165, 0, 60]), name: ink([0, 0, 215], 'monoBold'), call: ink([0, 0, 215]),
  comment: ink([70, 110, 110], 'monoItalic'), string: ink([175, 30, 30]), number: ink([85, 85, 85]), operator: ink([75, 75, 75]), macro: ink([140, 85, 0]),
}
const PLAIN: Record<CodeStyle, CodeInk> = {
  plain: ink(BLACK), keyword: ink(BLACK, 'monoBold'), type: ink(BLACK), name: ink(BLACK, 'monoBold'), call: ink(BLACK),
  comment: ink([60, 60, 60], 'monoItalic'), string: ink(BLACK), number: ink(BLACK), operator: ink(BLACK), macro: ink(BLACK),
}

/** A piece of a column. `keep` holds it together with the next piece. */
type Block = { height: number; /** Space above, left out at the top of a column. */ before?: number; keep?: boolean; draw: (sheet: Sheet, x: number, y: number) => void; /** The entry or section that starts here. */ starts?: string; top?: string }

const kept = new Map<string, { text: string; lines: Token[][] }>()
/** Colouring is the slow part, so it is done once for each text. */
function tokensOf(entry: { id?: string; text: string; ext: string }): Token[][] {
  const key = `${entry.id ?? ''}.${entry.ext}`
  const old = entry.id ? kept.get(key) : undefined
  if (old?.text === entry.text) return old.lines
  const lines = highlight(entry.text, entry.ext)
  if (entry.id) {
    if (kept.size > 3000) kept.clear()
    kept.set(key, { text: entry.text, lines })
  }
  return lines
}

export type Plan = { columns: number; width: number; height: number; column: number; inside: number }

export function planOf(look: Look): Plan {
  const [short, long] = PAPERS[look.paper]
  const [width, height] = look.wide ? [long, short] : [short, long]
  return { width, height, columns: look.columns, column: (width - 2 * SIDE - (look.columns - 1) * GAP) / look.columns, inside: height - TOP - BOTTOM }
}

export function layout(book: Notebook, type: Type, formula: MakeFormula | null, cover: boolean): Laid {
  const { look } = book
  const plan = planOf(look)
  const colors = look.color ? COLORS : PLAIN
  const band: Color = look.color ? BAND : [232, 232, 232]
  const accent: Color = look.color ? LINK : BLACK
  const used: Used = new Map()
  const issues: Record<string, Issue[]> = {}
  let missing = new Set<string>()

  // ---- Lines of code ----

  const size = look.size
  const line = size * look.spacing
  const cell = (MONO * size) / 1000

  type Shown = { atom: Atom; ink: CodeInk }
  const breakLine = (shown: Shown[], columns: number): { from: number; to: number; indent: number }[] => {
    const cells = (from: number, to: number) => shown.slice(from, to).reduce((sum, s) => sum + Math.round(s.atom.width / MONO), 0)
    if (shown.length <= columns && cells(0, shown.length) <= columns) return [{ from: 0, to: shown.length, indent: 0 }]
    let start = 0
    while (start < shown.length && shown[start].atom.text === ' ') start++
    const indent = Math.min(start + 2, Math.floor(columns * 0.5))
    const rows: { from: number; to: number; indent: number }[] = []
    let from = 0
    while (from < shown.length) {
      const room = rows.length ? columns - indent : columns
      let to = from
      let width = 0
      while (to < shown.length && (width += Math.round(shown[to].atom.width / MONO)) <= room) to++
      to = Math.max(to, from + 1)
      if (to < shown.length) {
        // Break after a space if one is near, then after a sign, and inside a word only when nothing else is possible.
        const first = Math.max(from + Math.floor((to - from) * 0.45), rows.length ? 0 : start + 1)
        let at = to
        while (at > first && shown[at - 1].atom.text !== ' ' && shown[at]?.atom.text !== ' ') at--
        if (at <= first) {
          at = to
          while (at > first && !/[,;(){}[\]<>=+\-*/&|?:.]/.test(shown[at - 1].atom.text)) at--
        }
        if (at > first) to = at
      }
      rows.push({ from, to, indent: rows.length ? indent : 0 })
      from = to
      while (from < shown.length && shown[from].atom.text === ' ') from++
    }
    return rows
  }

  const codeBlocks = (source: { id?: string; text: string; ext: string }, numbers: boolean, indent = 0): Block[] => {
    const all = tokensOf(source)
    let first = 0
    let last = all.length
    const blank = (tokens: Token[]) => tokens.every((token) => !token.text.trim())
    while (first < last && blank(all[first])) first++
    while (last > first && blank(all[last - 1])) last--
    const gutter = numbers ? String(last).length * cell + 5 : 0
    const width = plan.column - indent - gutter
    const columns = Math.max(8, Math.floor(width / cell + 0.001))
    const blocks: Block[] = []
    let space = 0
    for (let k = first; k < last; k++) {
      if (blank(all[k])) {
        // Several empty lines print as one, and that one is a little lower than a line of code.
        space = line * 0.5
        continue
      }
      const shown: Shown[] = []
      for (const token of all[k]) {
        const look = colors[token.style]
        for (const atom of type.set(token.text, look.font, missing)) {
          if (atom.text !== '\t') shown.push({ atom, ink: look })
          else {
            const at = shown.reduce((sum, s) => sum + Math.round(s.atom.width / MONO), 0)
            for (const pad of type.set(' '.repeat(TAB - (at % TAB)), 'mono')) shown.push({ atom: pad, ink: look })
          }
        }
      }
      while (shown.length && shown[shown.length - 1].atom.text === ' ') shown.pop()
      const rows = breakLine(shown, columns)
      rows.forEach((row, r) => {
        const isFirst = r === 0
        blocks.push({
          height: line,
          before: isFirst ? space : 0,
          keep: r < rows.length - 1 && rows.length < 5,
          draw: (sheet, x, y) => {
            const base = y + line * 0.5 + size * 0.265
            let at = x + indent + gutter
            if (numbers && isFirst) {
              const label = type.set(String(k + 1), 'mono')
              sheet.aside(() => sheet.text(label, at - 5 - label.length * cell, base, size, { color: GREY }))
            }
            if (row.indent) {
              const mark = type.set('↪', 'mono')
              at += row.indent * cell
              sheet.aside(() => sheet.text(mark, at - 1.6 * cell, base, size, { color: GREY }))
            }
            for (let a = row.from; a < row.to; ) {
              let b = a
              // Spaces join whatever comes before them, which keeps the runs long and the file small.
              while (b < row.to && (shown[b].ink === shown[a].ink || shown[b].atom.text === ' ')) b++
              const run = shown.slice(a, b).map((s) => s.atom)
              sheet.text(run, at, base, size, { color: shown[a].ink.color })
              at += (widthOf(run) * size) / 1000
              a = b
            }
          },
        })
        space = 0
      })
    }
    return blocks
  }

  // ---- Lines of text and formulas ----

  const SQUEEZE = 0.92
  type Item = { kind: 'word'; atoms: Atom[]; ink: Ink; size: number; width: number } | { kind: 'formula'; made: Formula; size: number; width: number } | { kind: 'space'; width: number; atoms: Atom[]; ink: Ink; size: number } | { kind: 'break' }

  const styled = (text: string, style: Style, size: number, color: Color = BLACK): Item[] => {
    const font = style.mono ? 'mono' : style.bold ? 'textBold' : 'text'
    const squeeze = style.mono ? 1 : SQUEEZE
    const own = style.mono ? size * 0.95 : size
    const ink: Ink = { color, slant: style.italic, squeeze }
    return text.split(/(\s+)/).filter(Boolean).map((part): Item => {
      const blank = !part.trim()
      const atoms = type.set(blank ? (style.mono ? part.replace(/\s/g, ' ') : ' ') : part, font, missing)
      return { kind: blank ? 'space' : 'word', atoms, ink, size: own, width: (widthOf(atoms) * own * squeeze) / 1000 }
    })
  }

  const drawFormula = (sheet: Sheet, made: Formula, x: number, y: number, size: number) => {
    sheet.formula(made, x, y, size, BLACK)
    for (const word of made.words) sheet.text(type.set(word.text, 'text'), x + (word.x * size) / 1000, y - (word.y * size) / 1000, (word.size * size) / 1000, { color: BLACK })
  }

  /** Formulas are measured against their own letter size, which looks smaller than the text beside it. */
  const MATH = 1.12
  const tryFormula = (tex: string, display: boolean): Formula | null => {
    try {
      const made = formula?.(tex, display) ?? null
      for (const word of made?.words ?? []) type.set(word.text, 'text', missing)
      return made
    } catch {
      badFormulas.push(tex.replace(/\s+/g, ' ').slice(0, 60))
      return null
    }
  }
  let badFormulas: string[] = []

  const paragraph = (spans: Span[], size: number, options: { indent?: number; bullet?: string; center?: boolean; before?: number; color?: Color; keep?: boolean } = {}): Block[] => {
    const { indent = 0, bullet, center, before = 0, color = BLACK } = options
    const room = plan.column - indent
    const items = spans.flatMap((span): Item[] => {
      if (span.kind === 'break') return [{ kind: 'break' }]
      if (span.kind === 'text') return styled(span.text, span, size, color)
      const made = tryFormula(span.tex, false)
      const item = (made: Formula): Item => ({ kind: 'formula', made, size: size * MATH, width: (made.width * size * MATH) / 1000 })
      if (made && (made.width * size * MATH) / 1000 > room * 0.6) {
        try {
          // The empty braces give a sign at the start of a piece the same space around it as before.
          const pieces = splitFormula(span.tex).map((piece, k) => item(formula!(k ? `{}${piece}` : piece, false)))
          return pieces.flatMap((piece) => [piece, { kind: 'space', width: 0, atoms: [], ink: { color: BLACK }, size }] as Item[]).slice(0, -1)
        } catch {
          // Not every formula can be cut. Then it stays whole and is drawn smaller.
        }
      }
      return made ? [item(made)] : styled(`$${span.tex}$`, { mono: true }, size)
    })
    const rows: Item[][] = [[]]
    let used = 0
    const fresh = () => {
      const row = rows[rows.length - 1]
      while (row[row.length - 1]?.kind === 'space') row.pop()
      rows.push([])
      used = 0
    }
    /** Words with nothing between them, like "n" and "," after a formula, stay together. */
    let group: Exclude<Item, { kind: 'break' | 'space' }>[] = []
    const place = () => {
      if (!group.length) return
      const width = group.reduce((sum, item) => sum + item.width, 0)
      if (used && used + width > room) fresh()
      for (const item of group) {
        if (width > room && item.kind === 'word') {
          // One word wider than the column is cut where the column ends.
          let part: Atom[] = []
          const unit = (item.size * (item.ink.squeeze ?? 1)) / 1000
          const put = () => {
            rows[rows.length - 1].push({ ...item, atoms: part, width: widthOf(part) * unit })
            used += widthOf(part) * unit
            part = []
          }
          for (const atom of item.atoms) {
            if (used + (widthOf(part) + atom.width) * unit > room && (part.length || used)) {
              if (part.length) put()
              fresh()
            }
            part.push(atom)
          }
          put()
        } else {
          let it = item
          if (it.kind === 'formula' && it.width > room) it = { ...it, size: (it.size * room) / it.width, width: room }
          if (width > room && used && used + it.width > room) fresh()
          rows[rows.length - 1].push(it)
          used += it.width
        }
      }
      group = []
    }
    for (const item of items) {
      if (item.kind === 'break') {
        place()
        fresh()
      } else if (item.kind === 'space') {
        place()
        if (used) {
          rows[rows.length - 1].push(item)
          used += item.width
        }
      } else group.push(item)
    }
    place()
    fresh()
    rows.pop()
    while (rows.length > 1 && !rows[rows.length - 1].length) rows.pop()

    return rows.map((row, r) => {
      let up = size * 0.94
      let down = size * 0.3
      for (const item of row) {
        if (item.kind !== 'formula') continue
        up = Math.max(up, (item.made.height * item.size) / 1000 + 1)
        down = Math.max(down, (item.made.depth * item.size) / 1000 + 1)
      }
      return {
        height: up + down,
        before: r ? 0 : before,
        keep: options.keep || (rows.length > 1 && (r === 0 || r === rows.length - 2)),
        draw: (sheet: Sheet, x: number, y: number) => {
          const base = y + up
          const width = row.reduce((sum, item) => sum + (item.kind === 'break' ? 0 : item.width), 0)
          let at = x + indent + (center ? (room - width) / 2 : 0)
          if (bullet && !r) {
            const mark = type.set(bullet, 'text')
            sheet.text(mark, at - (widthOf(mark) * size * SQUEEZE) / 1000 - size * 0.35, base, size, { color, squeeze: SQUEEZE })
          }
          for (const item of row) {
            if (item.kind === 'break') continue
            if (item.kind === 'formula') drawFormula(sheet, item.made, at, base, item.size)
            else sheet.text(item.atoms, at, base, item.size, item.ink)
            at += item.width
          }
        },
      }
    })
  }

  const noteBlocks = (note: Note): Block[] => {
    const gap = size * 0.45
    return note.parts.flatMap((part, i): Block[] => {
      const before = i ? gap : 0
      if (part.kind === 'heading') return paragraph(part.spans, size * 1.06, { before: i ? gap * 1.6 : 0, keep: true })
      if (part.kind === 'text') {
        const close = part.bullet && note.parts[i - 1]?.kind === 'text'
        const rows = paragraph(part.spans, size, { before: close ? gap * 0.4 : before, indent: part.indent * size * 1.6, bullet: part.bullet, center: part.center })
        // A line that only introduces what follows, often in bold, stays with it.
        const last = part.spans[part.spans.length - 1]
        const introduces = part.spans.every((span) => span.kind === 'text' && (span.bold || !span.text.trim())) || (last?.kind === 'text' && /:\s*$/.test(last.text))
        if (introduces && rows.length < 3 && i + 1 < note.parts.length) rows.forEach((row) => (row.keep = true))
        return rows
      }
      if (part.kind === 'code') {
        const blocks = codeBlocks(part, false, size * 0.8)
        if (blocks.length) blocks[0].before = before
        return blocks
      }
      const made = tryFormula(part.tex, true)
      if (!made) {
        const blocks = codeBlocks({ text: part.tex, ext: 'tex' }, false, size * 0.8)
        if (blocks.length) blocks[0].before = before
        return blocks
      }
      const scale = Math.min(size * MATH, (plan.column * 1000) / made.width, (plan.inside * 950) / (made.height + made.depth))
      const [up, down, width] = [made.height, made.depth, made.width].map((value) => (value * scale) / 1000)
      return [{ height: up + down, before: gap * 1.1, draw: (sheet, x, y) => drawFormula(sheet, made, x + (plan.column - width) / 2, y + up, scale) }]
    })
  }

  // ---- The notebook as one long run of pieces ----

  type Listed = { id: string; number: string; name: string; depth: number; section: boolean }
  const listed: Listed[] = []
  const blocks: Block[] = []

  const heading = (node: Node, number: string, depth: number, top: string) => {
    const section = node.kind === 'section'
    const big = section ? Math.max(8.5, 10.5 - depth) : Math.min(9, Math.max(7.5, size))
    const pad = section ? 1.4 : 0.4
    const spans: Span[] = [{ kind: 'text', text: `${number}  ${node.name || '·'}`, bold: true }]
    const rows = paragraph(spans, big, { color: section ? accent : BLACK, keep: true })
    rows.forEach((row, r) =>
      blocks.push({
        ...row,
        starts: r ? undefined : node.id,
        top: r ? undefined : top,
        before: r ? 0 : section ? 7 - depth : 5,
        height: row.height + (r ? 0 : pad) + (r < rows.length - 1 ? 0 : pad),
        draw: (sheet, x, y) => {
          const height = row.height + (r ? 0 : pad) + (r < rows.length - 1 ? 0 : pad)
          if (section && !depth) sheet.fill(x - 2, y, plan.column + 4, height, band)
          row.draw(sheet, x, y + (r ? 0 : pad))
        },
      })
    )
    if (!section) blocks.push({ height: 1.8, keep: true, draw: (sheet, x, y) => sheet.fill(x, y, plan.column, 0.4, RULE) })
  }

  const walk = (nodes: Node[], prefix: string, depth: number, top: string) => {
    let count = 0
    for (const node of nodes) {
      if (node.off || (node.kind === 'section' && !holds(node))) continue
      const number = `${prefix}${++count}`
      const over = depth ? top : node.kind === 'section' ? node.name : ''
      listed.push({ id: node.id, number, name: node.name, depth, section: node.kind === 'section' })
      missing = new Set()
      heading(node, number, depth, over)
      if (node.kind === 'section') walk(node.items, `${number}.`, depth + 1, over)
      else entry(node)
    }
  }

  const entry = (node: Entry) => {
    badFormulas = []
    const kind = languageOf(node.ext)?.note
    const note = kind === 'tex' ? readTex(node.text) : kind === 'md' ? readMarkdown(node.text) : null
    const body = note ? noteBlocks(note) : codeBlocks(node, look.numbers)
    // A title never stands alone at the foot of a column, and neither does a last line at the top of the next.
    body.slice(0, 2).forEach((block) => (block.keep = body.length > 1 || block.keep))
    if (body.length > 1) body[body.length - 1].keep = false
    if (body.length > 3) body[body.length - 2].keep = true
    if (!body.length) blocks[blocks.length - 1].keep = false
    blocks.push(...body)
    const found: Issue[] = []
    if (missing.size) found.push({ kind: 'letters', list: [...missing] })
    if (note?.unknown.length) found.push({ kind: 'commands', list: note.unknown })
    if (badFormulas.length) found.push({ kind: 'formula', list: badFormulas })
    if (found.length) issues[node.id] = found
  }
  walk(book.items, '', 0, '')

  // ---- Contents: its size is known before the pages are, because every row is one line high ----

  const contents = look.contents && listed.length > 1 ? planContents(listed.length, plan, look.wide) : null
  const sheets: Sheet[] = []
  const tops: Set<string>[] = []
  const page = () => {
    sheets.push(new Sheet(plan.width, plan.height, used))
    tops.push(new Set())
    return sheets[sheets.length - 1]
  }
  if (cover) page()
  const listPage = sheets.length
  for (let i = 0; i < (contents?.pages ?? 0); i++) page()

  // ---- Into the columns ----

  const pageOf: Record<string, number> = {}
  const left = (column: number) => SIDE + column * (plan.column + GAP)
  let at = contents?.shared ? { page: listPage, column: 0, y: CONTENTS_TITLE + listed.length * contents.row + 10 } : { page: sheets.length, column: 0, y: 0 }
  if (at.page === sheets.length && blocks.length) page()
  let over = ''
  const next = () => {
    at = at.column + 1 < plan.columns ? { ...at, column: at.column + 1, y: 0 } : { page: at.page + 1, column: 0, y: 0 }
    if (at.page === sheets.length) page()
    if (over) tops[at.page].add(over)
  }
  const put = (block: Block) => {
    const space = at.y ? (block.before ?? 0) : 0
    if (at.y && at.y + space + block.height > plan.inside + 0.01) {
      next()
      put(block)
      return
    }
    const [x, y] = [left(at.column), TOP + at.y + space]
    const sheet = sheets[at.page]
    if (block.top !== undefined) {
      over = block.top
      if (over) tops[at.page].add(over)
    }
    if (block.starts) {
      pageOf[block.starts] = at.page + 1
      sheet.spots.push({ id: block.starts, x, y })
    }
    block.draw(sheet, x, y)
    at.y += space + block.height
  }
  for (let i = 0; i < blocks.length; ) {
    let end = i
    let height = at.y ? (blocks[i].before ?? 0) : 0
    while (blocks[end].keep && end + 1 < blocks.length) {
      height += blocks[end].height + (blocks[end + 1].before ?? 0)
      end++
    }
    height += blocks[end].height
    // Pieces that belong together move to the next column together, unless no column could hold them all.
    if (at.y && at.y + height > plan.inside + 0.01 && height <= plan.inside) {
      const { page } = at
      next()
      // A section that starts on a new page doesn't belong to the one before it.
      if (at.page !== page && blocks[i].top !== undefined && blocks[i].top !== over) tops[at.page].delete(over)
    }
    for (; i <= end; i++) put(blocks[i])
  }

  // ---- What repeats on every page ----

  const owner = [book.team.trim(), book.school.trim()].filter(Boolean).join(', ')
  /** As much of the text as fits, with dots for the rest. */
  const fit = (text: string, size: number, bold: boolean, room: number): { atoms: Atom[]; width: number } => {
    let atoms = type.set(text, bold ? 'textBold' : 'text')
    const unit = (size * SQUEEZE) / 1000
    if (widthOf(atoms) * unit > room) {
      const dots = type.set('…', 'text')
      while (atoms.length && widthOf(atoms) * unit + widthOf(dots) * unit > room) atoms = atoms.slice(0, -1)
      atoms = [...atoms, ...dots]
    }
    return { atoms, width: widthOf(atoms) * unit }
  }
  if (cover) drawCover(sheets[0])
  sheets.forEach((sheet, i) => {
    if (cover && i === 0) return
    const inner = plan.width - 2 * SIDE
    const number = fit(String(i + 1), 11, true, 60)
    const team = fit(owner, 9.5, true, inner * 0.62)
    const names = fit([...tops[i]].join(' · '), 8.5, false, inner - team.width - number.width - 30)
    const y = TOP - 10
    sheet.text(team.atoms, SIDE, y, 9.5, { color: accent, squeeze: SQUEEZE })
    sheet.text(names.atoms, plan.width - SIDE - number.width - 10 - names.width, y, 8.5, { color: GREY, squeeze: SQUEEZE })
    sheet.text(number.atoms, plan.width - SIDE - number.width, y, 11, { color: BLACK, squeeze: SQUEEZE })
    sheet.fill(SIDE, TOP - 6, inner, 0.5, RULE)
    const lines = i >= listPage && i < listPage + (contents?.pages ?? 0) && !contents?.shared ? contents!.columns : plan.columns
    const step = (inner + GAP) / lines
    for (let c = 1; c < lines; c++) sheet.fill(SIDE + c * step - GAP / 2 - 0.2, TOP - 2, 0.4, plan.inside + 4, RULE)
  })

  // ---- Contents ----

  if (contents) {
    const { columns, row, perColumn } = contents
    const width = contents.shared ? plan.column : (plan.width - 2 * SIDE - (columns - 1) * GAP) / columns
    const small = Math.min(9.5, row * 0.72)
    const title = fit('Contents', 13, true, width)
    sheets[listPage].text(title.atoms, SIDE, TOP + 13, 13, { color: accent, squeeze: SQUEEZE })
    listed.forEach((item, i) => {
      const column = Math.floor(i / perColumn)
      const sheet = sheets[listPage + Math.floor(column / columns)]
      const x = SIDE + (column % columns) * (width + GAP)
      const y = TOP + CONTENTS_TITLE + (i % perColumn) * row
      const base = y + row * 0.5 + small * 0.33
      const bold = item.section
      const number = fit(String(pageOf[item.id]), small, bold, 40)
      sheet.text(number.atoms, x + width - number.width, base, small, { color: BLACK, squeeze: SQUEEZE })
      const indent = Math.min(5, item.depth) * small * 0.9
      const name = fit(`${item.number}  ${item.name || '·'}`, small, bold, width - indent - 34)
      sheet.text(name.atoms, x + indent, base, small, { color: bold ? accent : BLACK, squeeze: SQUEEZE })
      const [from, to] = [x + indent + name.width + 4, x + width - number.width - 4]
      // The dots stand in the same places on every row.
      for (let dot = Math.ceil((from - x) / 5) * 5 + x; dot < to; dot += 5) sheet.fill(dot, base - 0.7, 0.7, 0.7, GREY)
      sheet.links.push({ x, y, w: width, h: row, to: item.id })
    })
  }

  function drawCover(sheet: Sheet) {
    const middle = plan.width / 2
    const center = (text: string, y: number, size: number, bold: boolean, color: Color) => {
      const made = fit(text, size, bold, plan.width - 120)
      sheet.text(made.atoms, middle - made.width / 2, y, size, { color, squeeze: SQUEEZE })
    }
    const y = plan.height * 0.4
    center(book.team.trim() || 'Team notebook', y, 40, true, accent)
    if (book.school.trim()) center(book.school.trim(), y + 34, 18, false, BLACK)
    sheet.fill(middle - 40, y + 52, 80, 1, accent)
    book.members.split(/[\n,]+/).map((name) => name.trim()).filter(Boolean).slice(0, 12).forEach((name, i) => center(name, y + 80 + i * 20, 14, false, BLACK))
  }

  const bookmarks: Bookmark[] = []
  const trail: Bookmark[] = []
  for (const item of listed) {
    const mark: Bookmark = { title: `${item.number} ${item.name}`, id: item.id, items: [] }
    ;(item.depth ? trail[item.depth - 1].items : bookmarks).push(mark)
    trail[item.depth] = mark
  }
  return { sheets, used, bookmarks, pageOf, issues }
}

const holds = (node: Node): boolean => !node.off && (node.kind === 'entry' || node.items.some(holds))

const CONTENTS_TITLE = 22

/** Tries the roomiest list first, then tighter ones, until everything is on one page. */
function planContents(count: number, plan: Plan, wide: boolean) {
  const rows = (height: number) => Math.floor((plan.inside - CONTENTS_TITLE) / height)
  // A short list takes the top of the first column, and the code follows right after it.
  if (plan.columns > 1 && count <= rows(12.5)) return { shared: true, pages: 1, columns: plan.columns, row: 12.5, perColumn: rows(12.5) }
  const ways = wide ? [[2, 14], [2, 12.5], [3, 12.5], [3, 11]] : [[1, 15], [2, 14], [2, 12], [2, 11]]
  for (const [columns, row] of ways) if (count <= rows(row) * columns) return { shared: false, pages: 1, columns, row, perColumn: rows(row) }
  const [columns, row] = ways[ways.length - 1]
  return { shared: false, pages: Math.ceil(count / (rows(row) * columns)), columns, row, perColumn: rows(row) }
}
