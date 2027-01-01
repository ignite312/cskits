/** Reads notes, in LaTeX or Markdown, into a few simple shapes that can be laid out. What it can't read stays visible as it was written. */

export type Style = { bold?: boolean; italic?: boolean; mono?: boolean }
export type Span = ({ kind: 'text'; text: string } & Style) | { kind: 'math'; tex: string } | { kind: 'break' }
export type Part =
  | { kind: 'text'; spans: Span[]; /** How many lists it is inside. */ indent: number; bullet?: string; center?: boolean }
  | { kind: 'heading'; spans: Span[] }
  | { kind: 'math'; tex: string }
  | { kind: 'code'; text: string; ext: string }

export type Note = { parts: Part[]; /** Commands that are printed as written, because they aren't supported. */ unknown: string[] }

/** A formula in pieces, each starting at a sign outside all brackets, so that a long one can run over several lines. */
export function splitFormula(tex: string): string[] {
  const pieces: string[] = []
  let depth = 0
  let from = 0
  for (const part of tex.matchAll(/\\(?:[a-zA-Z]+|[^])|[^]/g)) {
    const sign = part[0]
    if (/^(?:[{([]|\\left|\\begin|\\\{|\\lfloor|\\lceil)$/.test(sign)) depth++
    else if (/^(?:[})\]]|\\right|\\end|\\\}|\\rfloor|\\rceil)$/.test(sign)) depth--
    else if (!depth && part.index > from && /^(?:[=+\-<>]|\\(?:leq?|geq?|neq?|equiv|approx|to|implies|iff|cdot|times|pm|in|mid|quad|sim|Rightarrow|rightarrow|lt|gt))$/.test(sign)) {
      pieces.push(tex.slice(from, part.index))
      from = part.index
    }
  }
  return [...pieces, tex.slice(from)]
}

class Builder {
  parts: Part[] = []
  private spans: Span[] = []
  indent = 0
  center = false
  private bullet: string | undefined

  text(text: string, style: Style) {
    if (!text) return
    const last = this.spans[this.spans.length - 1]
    if (last?.kind === 'text' && !last.bold === !style.bold && !last.italic === !style.italic && !last.mono === !style.mono) last.text += text
    else this.spans.push({ kind: 'text', text, ...style })
  }
  add(span: Span) {
    this.spans.push(span)
  }
  /** Ends the paragraph. */
  end() {
    if (this.spans.some((span) => span.kind === 'math' || (span.kind === 'text' && span.text.trim())) || this.bullet) {
      this.parts.push({ kind: 'text', spans: this.spans, indent: this.indent, bullet: this.bullet, center: this.center || undefined })
    }
    this.spans = []
    this.bullet = undefined
  }
  item(bullet: string) {
    this.end()
    this.bullet = bullet
  }
  block(part: Part) {
    this.end()
    this.parts.push(part)
  }
}

const SHOWN = new Set(['equation', 'align', 'gather', 'multline', 'eqnarray', 'displaymath', 'flalign', 'alignat'])
const PLAIN = new Set(['center', 'flushleft', 'flushright', 'quote', 'quotation', 'document', 'minipage', 'multicols', 'proof', 'small', 'footnotesize', 'samepage'])
const NAMED: Record<string, string> = { theorem: 'Theorem', lemma: 'Lemma', corollary: 'Corollary', proposition: 'Proposition', definition: 'Definition', remark: 'Remark', example: 'Example', claim: 'Claim', note: 'Note' }
const LISTINGS = new Set(['verbatim', 'Verbatim', 'lstlisting', 'minted'])
/** Commands that only place things on a page, and how many braces follow each. */
const QUIET: Record<string, number> = {
  noindent: 0, indent: 0, newpage: 0, clearpage: 0, pagebreak: 0, centering: 0, raggedright: 0, raggedcolumns: 0, hfill: 0, vfill: 0, hline: 0, hrule: 0, hrulefill: 0, maketitle: 0, tableofcontents: 0, columnbreak: 0, allowdisplaybreaks: 0, sloppy: 0, null: 0, relax: 0, protect: 0, displaystyle: 0,
  tiny: 0, scriptsize: 0, footnotesize: 0, small: 0, normalsize: 0, large: 0, Large: 0, LARGE: 0, huge: 0, Huge: 0, normalfont: 0, rmfamily: 0, sffamily: 0, mdseries: 0, upshape: 0, selectfont: 0, scshape: 0,
  vspace: 1, hspace: 1, label: 1, usepackage: 1, documentclass: 1, pagestyle: 1, thispagestyle: 1, geometry: 1, bibliographystyle: 1, hypersetup: 1, title: 1, author: 1, date: 1, color: 1, phantomsection: 0,
  setlength: 2, addtolength: 2, setcounter: 2, addtocounter: 2, fontsize: 2, titleformat: 5, titlespacing: 4, definecolor: 3, lstset: 1, setminted: 1, newtheorem: 2, theoremstyle: 1,
}
const PARAGRAPH = new Set(['par', 'smallskip', 'medskip', 'bigskip', 'newline', 'linebreak'])
const STYLES: Record<string, Style> = { textbf: { bold: true }, textit: { italic: true }, emph: { italic: true }, textsl: { italic: true }, texttt: { mono: true }, underline: {}, textsc: {}, textrm: {}, textsf: {}, textnormal: {}, text: {}, mbox: {}, uline: {} }
const SWITCHES: Record<string, Style> = { bf: { bold: true }, bfseries: { bold: true }, it: { italic: true }, itshape: { italic: true }, em: { italic: true }, sl: { italic: true }, slshape: { italic: true }, tt: { mono: true }, ttfamily: { mono: true } }
const SIGNS: Record<string, string> = { ldots: '…', dots: '…', textbackslash: '\\', textasciitilde: '~', textasciicircum: '^', textbar: '|', textless: '<', textgreater: '>', textbullet: '•', textdegree: '°', quad: '  ', qquad: '    ', enspace: ' ', enskip: ' ', thinspace: ' ', LaTeX: 'LaTeX', TeX: 'TeX', S: '§', P: '¶', copyright: '©', textendash: '–', textemdash: '—', textquotesingle: "'", textunderscore: '_', textasteriskcentered: '*' }
const TITLES = new Set(['part', 'chapter', 'section', 'subsection', 'subsubsection', 'paragraph', 'subparagraph'])

/** Where the brace that opens at `at` closes. */
function closing(source: string, at: number, open = '{', close = '}'): number {
  let depth = 0
  for (let i = at; i < source.length; i++) {
    if (source[i] === '\\') i++
    else if (source[i] === open) depth++
    else if (source[i] === close && --depth === 0) return i
  }
  return -1
}

export function readTex(source: string): Note {
  const out = new Builder()
  const unknown = new Set<string>()
  /** The writer's own commands go in front of every formula that uses one. */
  const own: { name: string; text: string }[] = []

  const withOwn = (tex: string) => {
    const needed = new Set<string>()
    const look = (text: string) => {
      for (const { name, text: made } of own) {
        if (needed.has(name) || !new RegExp(`\\\\${name}(?![a-zA-Z])`).test(text)) continue
        needed.add(name)
        look(made)
      }
    }
    look(tex)
    return own.filter(({ name }) => needed.has(name)).map(({ text }) => text).join('') + tex.trim()
  }

  const read = (src: string, style: Style) => {
    let i = 0
    const gap = () => {
      while (/\s/.test(src[i] ?? '')) i++
    }
    /** The next {…}, or the next single character, as LaTeX takes it. */
    const argument = (): string => {
      gap()
      if (src[i] !== '{') return src[i] === undefined || src[i] === '\\' ? '' : src[i++]
      const end = closing(src, i)
      const inside = src.slice(i + 1, end < 0 ? src.length : end)
      i = end < 0 ? src.length : end + 1
      return inside
    }
    const option = (): string | null => {
      const at = i
      while (src[i] === ' ') i++
      if (src[i] !== '[') {
        i = at
        return null
      }
      const end = closing(src, i, '[', ']')
      if (end < 0) return null
      const inside = src.slice(i + 1, end)
      i = end + 1
      return inside
    }
    const upTo = (mark: string): string => {
      let end = i
      for (;;) {
        end = src.indexOf(mark, end)
        // \$ inside a formula doesn't end it.
        if (end > 0 && mark[0] === '$' && src[end - 1] === '\\') end++
        else break
      }
      if (end < 0) end = src.length
      const inside = src.slice(i, end)
      i = Math.min(src.length, end + mark.length)
      return inside
    }
    const raw = (text: string, name: string) => {
      unknown.add(name)
      out.block({ kind: 'code', text: text.trim(), ext: 'tex' })
    }

    while (i < src.length) {
      const c = src[i]
      if (c === '$') {
        const shown = src[i + 1] === '$'
        i += shown ? 2 : 1
        const tex = withOwn(upTo(shown ? '$$' : '$'))
        if (shown) out.block({ kind: 'math', tex })
        else if (tex) out.add({ kind: 'math', tex })
      } else if (c === '{') {
        const inside = argument()
        read(inside, { ...style })
      } else if (c === '}') {
        i++
      } else if (c === '~') {
        out.text(' ', style)
        i++
      } else if (c === '\n') {
        const blank = /^\n[ \t]*\n\s*/.exec(src.slice(i, i + 200))
        if (blank) out.end()
        else out.text(' ', style)
        i += blank ? blank[0].length : 1
      } else if (c !== '\\') {
        const end = src.slice(i).search(/[\\${}~\n]/)
        const words = end < 0 ? src.slice(i) : src.slice(i, i + end)
        out.text(style.mono ? words : words.replace(/---/g, '—').replace(/--/g, '–').replace(/``|''/g, '"').replace(/`/g, "'"), style)
        i += words.length
      } else {
        const name = /^\\([a-zA-Z@]+)\*?/.exec(src.slice(i, i + 60))
        if (!name) {
          const sign = src[i + 1] ?? ''
          i += 2
          if (sign === '[') out.block({ kind: 'math', tex: withOwn(upTo('\\]')) })
          else if (sign === '(') out.add({ kind: 'math', tex: withOwn(upTo('\\)')) })
          else if (sign === '\\') {
            if (src[i] === '*') i++
            option()
            out.add({ kind: 'break' })
          } else if (/[%&#_${} ]/.test(sign)) out.text(sign, style)
          else if (/[,;:!]/.test(sign)) out.text(sign === '!' ? '' : ' ', style)
          else if (/["'`^~=.]/.test(sign)) out.text((argument() + ({ '"': '\u0308', "'": '\u0301', '`': '\u0300', '^': '\u0302', '~': '\u0303', '=': '\u0304', '.': '\u0307' }[sign] ?? '')).normalize('NFC'), style)
          else if (sign !== '/' && sign !== '-' && sign !== '@') out.text(`\\${sign}`, style)
          continue
        }
        const start = i
        const command = name[1]
        i += name[0].length
        if (command === 'begin') {
          const label = argument()
          const env = label.replace(/\*$/, '')
          const body = i
          const marks = new RegExp(`\\\\(begin|end)\\s*\\{${label.replace(/[^a-zA-Z]/g, '\\$&')}\\}`, 'g')
          marks.lastIndex = i
          let depth = 1
          let found: RegExpExecArray | null = null
          while (depth && (found = marks.exec(src))) depth += found[1] === 'begin' ? 1 : -1
          const inner = src.slice(body, found?.index ?? src.length)
          const whole = src.slice(start, found ? marks.lastIndex : src.length)
          if (!found) {
            out.text(`\\begin{${label}}`, style)
            unknown.add(`\\begin{${label}}`)
            continue
          }
          i = marks.lastIndex
          if (SHOWN.has(env)) {
            const clean = inner.replace(/\\label\s*\{[^}]*\}/g, '')
            const tex = env === 'displaymath' ? clean : env === 'eqnarray' ? `\\begin{align*}${clean}\\end{align*}` : whole.replace(inner, () => clean)
            out.block({ kind: 'math', tex: withOwn(tex) })
          } else if (env === 'math') {
            out.add({ kind: 'math', tex: withOwn(inner) })
          } else if (env === 'itemize' || env === 'enumerate' || env === 'description') {
            out.end()
            out.indent++
            list(inner.replace(/^\s*\[[^\]]*\]/, ''), env === 'enumerate', style)
            out.end()
            out.indent--
          } else if (LISTINGS.has(env)) {
            const code = inner.replace(/^[ \t]*(\[[^\]]*\])?[ \t]*/, '')
            const language = env === 'minted' ? /^\{([^}]*)\}/.exec(code) : null
            const ext = /java|python/i.exec(language?.[1] ?? whole.slice(0, whole.indexOf('\n')))?.[0].toLowerCase()
            const text = (language ? code.slice(language[0].length) : code).replace(/^[ \t]*\n/, '').trimEnd()
            out.block({ kind: 'code', text, ext: env.toLowerCase() === 'verbatim' ? 'txt' : ext === 'java' ? 'java' : ext ? 'py' : 'cpp' })
          } else if (PLAIN.has(env) || NAMED[env]) {
            out.end()
            const centered = out.center
            if (env === 'center') out.center = true
            let rest = inner
            if (env === 'minipage' || env === 'multicols') rest = inner.replace(/^\s*(\[[^\]]*\])*\s*\{[^}]*\}/, '')
            const title = NAMED[env] ?? (env === 'proof' ? 'Proof' : '')
            if (title) {
              const named = /^\s*\[([^\]]*)\]/.exec(rest)
              if (named) rest = rest.slice(named[0].length)
              out.text(named ? `${title} (${named[1]}). ` : `${title}. `, { bold: true })
            }
            read(rest, style)
            out.end()
            out.center = centered
          } else raw(whole, label)
        } else if (command === 'end' || command === 'item') {
          if (command === 'end') argument()
          else out.item('•')
        } else if (command === 'verb' || command === 'lstinline') {
          if (command === 'lstinline') option()
          const mark = src[i++] ?? ''
          out.text(upTo(mark === '{' ? '}' : mark || '\n'), { ...style, mono: true })
        } else if (TITLES.has(command)) {
          option()
          const title = argument()
          out.end()
          const from = out.parts.length
          read(title, { ...style, bold: true })
          out.end()
          out.parts.splice(from).forEach((part) => part.kind === 'text' && out.parts.push({ kind: 'heading', spans: part.spans }))
        } else if (['newcommand', 'renewcommand', 'providecommand', 'def', 'DeclareMathOperator'].includes(command)) {
          if (command === 'def') {
            const head = /^\s*\\([a-zA-Z]+)((?:#\d)*)/.exec(src.slice(i))
            if (!head) continue
            i += head[0].length
            own.push({ name: head[1], text: `\\def\\${head[1]}${head[2]}{${argument()}}` })
          } else {
            gap()
            const bare = /^\\([a-zA-Z]+)/.exec(src.slice(i))
            const made = bare ? bare[1] : argument().trim().slice(1)
            if (bare) i += bare[0].length
            const count = option()
            const first = option()
            const body = argument()
            const text = command === 'DeclareMathOperator' ? `\\operatorname{${body}}` : body
            if (/^[a-zA-Z]+$/.test(made)) own.push({ name: made, text: `\\newcommand{\\${made}}${count === null ? '' : `[${count}]`}${first === null ? '' : `[${first}]`}{${text}}` })
          }
        } else if (command in STYLES) {
          gap()
          read(argument(), { ...style, ...STYLES[command] })
        } else if (command in SWITCHES) {
          gap()
          Object.assign(style, SWITCHES[command])
        } else if (command === 'textcolor' || command === 'colorbox') {
          option()
          argument()
          read(argument(), style)
        } else if (command === 'href') {
          argument()
          read(argument(), style)
        } else if (command === 'url') {
          out.text(argument(), { ...style, mono: true })
        } else if (command === 'footnote') {
          out.text(' (', style)
          read(argument(), { ...style })
          out.text(')', style)
        } else if (command === 'hspace' || command === 'hskip') {
          argument()
          out.text(' ', style)
        } else if (PARAGRAPH.has(command)) {
          if (command === 'newline' || command === 'linebreak') out.add({ kind: 'break' })
          else out.end()
        } else if (Object.hasOwn(QUIET, command)) {
          option()
          for (let left = QUIET[command]; left > 0; left--) {
            gap()
            // \setlength\columnsep{1cm} names a length without braces.
            const length = /^\\[a-zA-Z]+/.exec(src.slice(i, i + 60))
            if (length) i += length[0].length
            else argument()
          }
          if (!QUIET[command]) gap()
        } else if (Object.hasOwn(SIGNS, command)) {
          out.text(SIGNS[command], style)
          if (/^\{\}/.test(src.slice(i, i + 2))) i += 2
          else if (/[A-Za-z]/.test(src[i + 1] ?? '')) while (src[i] === ' ') i++
        } else {
          // Not known, so its name and everything in its braces stay on the page.
          unknown.add(`\\${command}`)
          while (src[i] === '{' || src[i] === '[') {
            const end = closing(src, i, src[i], src[i] === '{' ? '}' : ']')
            if (end < 0) break
            i = end + 1
          }
          out.text(src.slice(start, i), { ...style, mono: true })
        }
      }
    }
  }

  const list = (src: string, counted: boolean, style: Style) => {
    // Split at this list's own items only, not at those of a list inside it.
    const cuts: number[] = []
    let depth = 0
    for (const mark of src.matchAll(/\\(begin|end)\s*\{[^}]*\}|\\item(?![a-zA-Z])/g)) {
      if (mark[1]) depth += mark[1] === 'begin' ? 1 : -1
      else if (depth === 0) cuts.push(mark.index)
    }
    cuts.forEach((from, k) => {
      let text = src.slice(from + 5, cuts[k + 1] ?? src.length)
      const label = /^\s*\[([^\]]*)\]/.exec(text)
      if (label) text = text.slice(label[0].length)
      out.item(label || !counted ? '•' : `${k + 1}.`)
      if (label) {
        read(label[1], { ...style, bold: true })
        out.text(' ', style)
      }
      read(text.replace(/^\s+/, ''), { ...style })
      out.end()
    })
  }

  // A % starts a comment that takes the line's end with it, but not as \% and not inside code.
  let text = source.replace(/(\\begin\s*\{(verbatim|Verbatim|lstlisting|minted)\*?\}[^]*?\\end\s*\{\2\*?\}|\\verb\*?([^a-zA-Z\s*]).*?\3|\\[^])|%[^\n]*\n?[ \t]*/g, (_, keep?: string) => keep ?? '')
  const document = /\\begin\s*\{document\}([^]*?)(?:\\end\s*\{document\}|$)/.exec(text)
  if (document) {
    for (const [line] of text.slice(0, document.index).matchAll(/\\(?:(?:re|provide)?newcommand|renewcommand|def|DeclareMathOperator)[^\n]*/g)) read(line, {})
    text = document[1]
  }
  read(text, {})
  out.end()
  return { parts: out.parts, unknown: [...unknown] }
}

const INLINE = /(`+)([^]*?[^`])\1(?!`)|\$\$([^`]+?)\$\$|\$(?!\s)((?:\\.|[^$\\])+?)(?<!\s)\$(?!\d)|\\\(([^]*?)\\\)|!?\[([^\]]*)\]\([^)\s]*(?:\s"[^"]*")?\)|(\*\*|__)(?=\S)([^]*?\S)\7|(?<![\w*])([*_])(?=[^\s*_])([^]*?[^\s*_])\9(?![\w*])|\\([\\`*_{}[\]()#+\-.!$|<>])| {2,}\n/

export function readMarkdown(source: string): Note {
  const out = new Builder()
  const inline = (text: string, style: Style) => {
    let rest = text
    for (;;) {
      const found = INLINE.exec(rest)
      if (!found) break
      out.text(rest.slice(0, found.index).replace(/\n/g, ' '), style)
      const [whole, , code, shown, math, other, link, , bold, , italic, sign] = found
      if (code !== undefined) out.text(code.trim(), { ...style, mono: true })
      // A shown formula inside a sentence or a list stays in its line, at full height.
      else if (shown !== undefined) out.add({ kind: 'math', tex: shown.includes('\\begin') ? shown.trim() : `\\displaystyle ${shown.trim()}` })
      else if (math ?? other) out.add({ kind: 'math', tex: math ?? other })
      else if (link !== undefined) inline(link, style)
      else if (bold !== undefined) inline(bold, { ...style, bold: true })
      else if (italic !== undefined) inline(italic, { ...style, italic: true })
      else if (sign !== undefined) out.text(sign, style)
      else out.add({ kind: 'break' })
      rest = rest.slice(found.index + whole.length)
    }
    out.text(rest.replace(/\n/g, ' '), style)
  }

  const lines = source.replace(/^---\n[^]*?\n---\n/, '').replace(/<!--[^]*?-->/g, '').split('\n')
  let paragraph: string[] = []
  const end = () => {
    if (paragraph.length) inline(paragraph.join('\n'), {})
    paragraph = []
    out.end()
  }
  for (let i = 0; i < lines.length; i++) {
    let line = lines[i]
    // A formula that opens after other words can close some lines further down.
    if (/^\s*[^\s$`|].*\$\$/.test(line) && line.split('$$').length % 2 === 0) {
      let last = i + 1
      while (lines[last]?.trim() && !lines[last].includes('$$')) last++
      if (lines[last]?.includes('$$')) {
        line = lines.slice(i, last + 1).join(' ')
        i = last
      }
    }
    const fence = /^\s*(`{3,}|~{3,})\s*([\w+#-]*)/.exec(line)
    const until = (stop: (text: string) => boolean) => {
      const from = ++i
      while (i < lines.length && !stop(lines[i])) i++
      return lines.slice(from, i).join('\n')
    }
    const heading = /^\s{0,3}#{1,6}\s+(.*?)\s*#*$/.exec(line)
    const item = /^(\s*)(?:[-*+]|(\d+)[.)])\s+(.*)$/.exec(line)
    const shown = /^\s*(\$\$|\\\[)(.*)$/.exec(line)
    if (fence) {
      end()
      const language = fence[2].toLowerCase()
      const ext = { 'c++': 'cpp', python: 'py', python3: 'py', javascript: 'js', typescript: 'ts', bash: 'sh', shell: 'sh', kotlin: 'kt', rust: 'rs', 'c#': 'cs', csharp: 'cs', '': 'txt', text: 'txt' }[language] ?? language
      out.block({ kind: 'code', text: until((text) => text.trim().startsWith(fence[1])), ext })
    } else if (shown) {
      end()
      const close = shown[1] === '$$' ? '$$' : '\\]'
      let tex = shown[2]
      if (tex.includes(close)) tex = tex.slice(0, tex.indexOf(close))
      else {
        tex += `\n${until((text) => text.includes(close))}`
        tex += `\n${(lines[i] ?? '').split(close)[0]}`
      }
      out.block({ kind: 'math', tex: tex.trim() })
    } else if (heading) {
      end()
      const from = out.parts.length
      inline(heading[1], { bold: true })
      out.end()
      out.parts.splice(from).forEach((part) => part.kind === 'text' && out.parts.push({ kind: 'heading', spans: part.spans }))
    } else if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line) || !line.trim()) {
      end()
      if (!/^\s/.test(lines[i + 1] ?? '')) out.indent = 0
    } else if (item) {
      end()
      out.indent = 1 + Math.min(4, Math.floor(item[1].replace(/\t/g, '    ').length / 2))
      out.item(item[2] ? `${item[2]}.` : '•')
      paragraph = [item[3].replace(/^\[([ x])\]/i, (_, mark) => (mark === ' ' ? '☐' : '☑'))]
    } else if (/^\s*\|.*\|/.test(line)) {
      // A table stays as it is typed, because its columns already line up that way.
      end()
      const from = i
      while (/^\s*\|/.test(lines[i + 1] ?? '')) i++
      out.block({ kind: 'code', text: lines.slice(from, i + 1).filter((row) => !/^[\s|:-]+$/.test(row)).join('\n'), ext: 'txt' })
    } else if (/^ {4}|^\t/.test(line) && !paragraph.length && !out.indent) {
      const from = i
      while (/^ {4}|^\t/.test(lines[i + 1] ?? '')) i++
      out.block({ kind: 'code', text: lines.slice(from, i + 1).map((row) => row.replace(/^ {4}|^\t/, '')).join('\n'), ext: 'txt' })
    } else paragraph.push(line.trimStart().replace(/^>\s?/, ''))
  }
  end()
  return { parts: out.parts, unknown: [] }
}
