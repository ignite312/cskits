/** Finds the words to color in code. Small on purpose: it knows the shape of a language, not its grammar. */

export type Style = 'plain' | 'keyword' | 'type' | 'name' | 'call' | 'comment' | 'string' | 'number' | 'operator' | 'macro'
export type Token = { text: string; style: Style }

type Language = {
  id: string
  label: string
  line?: string[]
  block?: [string, string]
  /** Patterns for strings, tried in order. */
  strings?: string
  macro?: boolean
  keywords?: Set<string>
  types?: Set<string>
  /** Words followed by the name of a new type. */
  naming?: Set<string>
  /** Words followed by the name of a function, for languages that have them. */
  defining?: Set<string>
  /** Functions are written as in C: a type, a name, brackets and then a brace. */
  cLike?: boolean
  note?: 'tex' | 'md'
}

const words = (text: string) => new Set(text.split(' '))
const QUOTED = `"(?:\\\\[^]|[^"\\\\\\n])*"?|'(?:\\\\[^]|[^'\\\\\\n])*'?`
const TICKED = '`(?:\\\\[^]|[^`\\\\])*`?'

const C_KEYS = 'asm auto break case catch class concept const consteval constexpr constinit const_cast continue co_await co_return co_yield decltype default delete do dynamic_cast else enum explicit export extern false final for friend goto if inline mutable namespace new noexcept nullptr operator override private protected public register reinterpret_cast requires return sizeof static static_assert static_cast struct switch template this thread_local throw true try typedef typeid typename union using virtual volatile while and or not xor'
const C_TYPES = 'bool char char16_t char32_t double float int long short signed unsigned void wchar_t size_t ssize_t int8_t int16_t int32_t int64_t uint8_t uint16_t uint32_t uint64_t __int128 __int128_t __uint128_t __float128'
const JAVA_KEYS = 'abstract assert break case catch class const continue default do else enum extends false final finally for goto if implements import instanceof interface native new null package permits private protected public record return sealed static strictfp super switch synchronized this throw throws transient true try var volatile while yield'
const JAVA_TYPES = 'boolean byte char double float int long short void'

const c: Omit<Language, 'id' | 'label'> = { line: ['//'], block: ['/*', '*/'], strings: `R"(?<mark>[^()\\\\\\s]{0,16})\\([^]*?\\)\\k<mark>"|${QUOTED}`, macro: true, keywords: words(C_KEYS), types: words(C_TYPES), naming: words('struct class union enum namespace'), cLike: true }

const LANGUAGES: Record<string, Language> = {
  cpp: { id: 'cpp', label: 'C++', ...c },
  c: { id: 'c', label: 'C', ...c },
  java: { id: 'java', label: 'Java', line: ['//'], block: ['/*', '*/'], strings: `"""[^]*?(?:"""|$)|${QUOTED}`, keywords: words(JAVA_KEYS), types: words(JAVA_TYPES), naming: words('class interface enum record'), cLike: true },
  cs: { id: 'cs', label: 'C#', line: ['//'], block: ['/*', '*/'], strings: `@"(?:""|[^"])*"?|${QUOTED}`, macro: true, keywords: words(`${JAVA_KEYS} as base checked delegate event explicit foreach get implicit in internal is lock namespace operator out override params readonly ref sealed set sizeof stackalloc struct typeof unchecked unsafe using virtual where`), types: words(`${JAVA_TYPES} bool string object uint ulong ushort sbyte decimal`), naming: words('class interface enum struct record namespace'), cLike: true },
  py: { id: 'py', label: 'Python', line: ['#'], strings: `[rRbBuUfF]{0,2}"""[^]*?(?:"""|$)|[rRbBuUfF]{0,2}'''[^]*?(?:'''|$)|[rRbBuUfF]{0,2}(?:${QUOTED})`, keywords: words('False None True and as assert async await break case class continue def del elif else except finally for from global if import in is lambda match nonlocal not or pass raise return try while with yield'), types: words('int float str bool list dict set tuple range len print input map filter sorted sum min max abs enumerate zip open ord chr any all reversed'), naming: words('class'), defining: words('def') },
  kt: { id: 'kt', label: 'Kotlin', line: ['//'], block: ['/*', '*/'], strings: `"""[^]*?(?:"""|$)|${QUOTED}`, keywords: words('as break by catch class companion const constructor continue data do else enum false final finally for fun if import in infix init inline interface internal is lateinit null object open operator out override package private protected public reified return sealed super suspend tailrec this throw true try typealias val var vararg when where while'), types: words('Any Array Boolean Byte Char Double Float Int IntArray List Long LongArray Map MutableList Set Short String Unit'), naming: words('class interface object'), defining: words('fun') },
  rs: { id: 'rs', label: 'Rust', line: ['//'], block: ['/*', '*/'], strings: `r(?<mark>#*)"[^]*?"\\k<mark>|b?"(?:\\\\[^]|[^"\\\\])*"?|'(?:\\\\[^']+|[^'\\\\\\n])'`, keywords: words('as async await break const continue crate dyn else enum extern false fn for if impl in let loop match mod move mut pub ref return self Self static struct super trait true type unsafe use where while'), types: words('bool char f32 f64 i8 i16 i32 i64 i128 isize str u8 u16 u32 u64 u128 usize String Vec Option Result'), naming: words('struct enum trait mod type'), defining: words('fn') },
  go: { id: 'go', label: 'Go', line: ['//'], block: ['/*', '*/'], strings: `${TICKED}|${QUOTED}`, keywords: words('break case chan const continue default defer else fallthrough false for func go goto if import interface map nil package range return select struct switch true type var'), types: words('bool byte complex64 complex128 error float32 float64 int int8 int16 int32 int64 rune string uint uint8 uint16 uint32 uint64 uintptr'), naming: words('type'), defining: words('func') },
  js: { id: 'js', label: 'JavaScript', line: ['//'], block: ['/*', '*/'], strings: `${TICKED}|${QUOTED}`, keywords: words('async await break case catch class const continue default delete do else enum export extends false finally for from function if implements import in instanceof interface let new null of private public return static super switch this throw true try type typeof undefined var void while yield'), types: words('any bigint boolean number string unknown never Array Map Set'), naming: words('class interface enum type'), defining: words('function') },
  sh: { id: 'sh', label: 'Shell', line: ['#'], strings: QUOTED, keywords: words('case do done elif else esac export fi for function if in local read return select set shift then until while alias') },
  vim: { id: 'vim', label: 'Vim', line: ['"'], keywords: words('set syntax filetype colorscheme let map imap nmap vmap inoremap nnoremap vnoremap noremap autocmd au if endif function endfunction') },
  txt: { id: 'txt', label: 'Text' },
  tex: { id: 'tex', label: 'LaTeX note', note: 'tex' },
  md: { id: 'md', label: 'Note', note: 'md' },
}

const BY_EXT: Record<string, string> = {
  cpp: 'cpp', cc: 'cpp', cxx: 'cpp', 'c++': 'cpp', h: 'cpp', hh: 'cpp', hpp: 'cpp', hxx: 'cpp', inl: 'cpp', ino: 'cpp', c: 'c', java: 'java', cs: 'cs', py: 'py', py3: 'py', pyw: 'py', sage: 'py', kt: 'kt', kts: 'kt', rs: 'rs', go: 'go',
  js: 'js', mjs: 'js', cjs: 'js', ts: 'js', sh: 'sh', bash: 'sh', bashrc: 'sh', vim: 'vim', vimrc: 'vim', txt: 'txt', text: 'txt', tex: 'tex', md: 'md', markdown: 'md',
}

/** What people can choose when they type an entry in themselves. */
export const CHOICES = ['cpp', 'java', 'py', 'c', 'kt', 'rs', 'go', 'cs', 'js', 'sh', 'vim', 'md', 'tex', 'txt'].map((ext) => ({ ext, label: LANGUAGES[BY_EXT[ext]].label }))
export const ACCEPT_CODE = [...Object.keys(BY_EXT).map((ext) => `.${ext}`), '.zip', '.json', 'application/zip', 'application/json', 'text/plain'].join(',')

export const languageOf = (ext: string): Language | null => (Object.hasOwn(BY_EXT, ext) ? LANGUAGES[BY_EXT[ext]] : null)
export const sameExt = (ext: string): string => CHOICES.find((choice) => BY_EXT[choice.ext] === BY_EXT[ext])?.ext ?? 'txt'

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')
const patterns = new Map<string, RegExp>()

function patternOf(language: Language): RegExp {
  let pattern = patterns.get(language.id)
  if (!pattern) {
    const comments = [...(language.line ?? []).map((mark) => `${escape(mark)}[^\\n]*`), ...(language.block ? [`${escape(language.block[0])}[^]*?(?:${escape(language.block[1])}|$)`] : [])]
    const parts = [
      `(?<comment>${comments.join('|') || '(?!)'})`,
      `(?<string>${language.strings ?? '(?!)'})`,
      '(?<number>(?:0[xX][\\da-fA-F\']+|0[bB][01\']+|\\d[\\d\'_]*(?:\\.\\d*)?(?:[eE][+-]?\\d+)?|\\.\\d+(?:[eE][+-]?\\d+)?)[a-zA-Z_\\d]*)',
      '(?<word>[\\p{L}_$][\\p{L}\\p{M}\\p{N}_$]*)',
      '(?<space>\\s+)',
      '(?<bracket>[()\\[\\]{};,])',
      '(?<operator>[^\\s\\p{L}\\p{N}_$()\\[\\]{};,"\'`#/]+|[^])',
    ]
    pattern = new RegExp(parts.join('|'), 'guy')
    patterns.set(language.id, pattern)
  }
  return pattern
}

/** A line that starts a function: something before the name, and a brace or nothing after the brackets. */
const STARTS = /^[ \t]*(?:[\w:<>,*&~[\] \t]+[ \t*&>])?(~?[A-Za-z_]\w*)[ \t]*\((?:[^;{}]|\{[^{}]*\})*\)[ \t\w&>:,()-]*\{/

/** The code as lines of colored pieces. Joining every piece gives back the same text. */
export function highlight(text: string, ext: string): Token[][] {
  const language = languageOf(ext)
  const lines: Token[][] = [[]]
  const put = (piece: string, style: Style) => {
    let from = 0
    for (;;) {
      const at = piece.indexOf('\n', from)
      const part = at < 0 ? piece.slice(from) : piece.slice(from, at)
      const line = lines[lines.length - 1]
      const last = line[line.length - 1]
      if (part) {
        if (last?.style === style) last.text += part
        else line.push({ text: part, style })
      }
      if (at < 0) return
      lines.push([])
      from = at + 1
    }
  }
  if (!language || (!language.keywords && !language.line)) {
    put(text, 'plain')
    return lines
  }

  const pattern = patternOf(language)
  pattern.lastIndex = 0
  let before = ''
  let fresh = true
  let starter: string | null = null
  let match: RegExpExecArray | null
  while (pattern.lastIndex < text.length && (match = pattern.exec(text))) {
    const piece = match[0]
    const { comment, string, number, word, space, bracket } = match.groups!
    if (fresh && language.cLike) {
      const end = text.indexOf('\n', match.index)
      const line = text.slice(match.index, end < 0 ? undefined : Math.min(end, match.index + 300))
      // With the brace on the next line, look at both.
      const open = /\)[ \t\w]*$/.test(line) && /^\s*\{/.test(text.slice(match.index + line.length, match.index + line.length + 80))
      starter = STARTS.exec(open ? `${line}{` : line)?.[1] ?? null
      if (starter && language.keywords!.has(starter)) starter = null
    }
    if (fresh && language.macro && /^[ \t]*#/.test(text.slice(match.index, match.index + 40))) {
      // A macro runs to the end of its line, or further when the line ends in a backslash.
      const rest = /^(?:\\\n|(?!\/\/|\/\*)[^\n])*/.exec(text.slice(match.index))![0]
      put(rest, 'macro')
      pattern.lastIndex = match.index + rest.length
      fresh = false
      before = ''
      continue
    }
    fresh = piece.includes('\n') ? /\n[ \t]*$/.test(piece) : false
    if (comment) put(piece, 'comment')
    else if (string) put(piece, 'string')
    else if (number) put(piece, 'number')
    else if (space) put(piece, 'plain')
    else if (bracket) {
      put(piece, 'plain')
      before = piece
    } else if (word) {
      const style: Style =
        language.types?.has(piece) ? 'type'
        : language.keywords?.has(piece) ? 'keyword'
        : language.naming?.has(before) ? 'name'
        : language.defining?.has(before) ? 'call'
        : piece === starter && text[pattern.lastIndex] !== ':' ? 'call'
        : 'plain'
      if (style === 'call') starter = null
      put(piece, style)
      before = piece
    } else {
      put(piece, 'operator')
      before = piece
    }
  }
  return lines
}
