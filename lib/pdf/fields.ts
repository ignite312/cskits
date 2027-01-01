import { openPdf } from './engine'

/** One box of a form, where the reader sees it: in points from the top left corner of its page. */
export type Box = {
  /** Boxes that share a name share their answer. */
  name: string
  /** What the form calls it for people who cannot see the page. */
  label: string
  kind: 'text' | 'tick' | 'pick' | 'list'
  page: number
  left: number
  top: number
  width: number
  height: number
  /** For a tick or a pick: the answer that turns this one on. */
  on: string
  lines: boolean
  /** Most letters it takes, or 0. */
  most: number
  /** Each letter has a cell of its own. */
  cells: boolean
  align: 'left' | 'center' | 'right'
  /** 0 when the form leaves it to the reader. */
  size: number
  colour: string
  options: { value: string; label: string }[]
}

export type Answers = Record<string, string>
export type Form = { sizes: { width: number; height: number }[]; boxes: Box[]; answers: Answers }

/** The answer of a tick box that is not ticked. */
export const OFF = 'Off'

type Widget = {
  subtype: string
  fieldType?: 'Tx' | 'Btn' | 'Ch' | 'Sig'
  fieldName?: string
  fieldValue?: string | string[] | null
  alternativeText?: string
  rect: number[]
  hidden?: boolean
  readOnly?: boolean
  checkBox?: boolean
  radioButton?: boolean
  pushButton?: boolean
  exportValue?: string
  buttonValue?: string | null
  multiLine?: boolean
  maxLen?: number
  comb?: boolean
  textAlignment?: number | null
  defaultAppearanceData?: { fontSize: number; fontColor: ArrayLike<number> }
  options?: { exportValue: string; displayValue: string }[]
}

const hex = (colour?: ArrayLike<number>) => `#${[0, 1, 2].map((i) => Math.round(colour?.[i] ?? 0).toString(16).padStart(2, '0')).join('')}`

/** The size of every page, and the boxes that can be filled in. A flat form, like a scan, has none. */
export async function readForm(file: File): Promise<Form> {
  const doc = await openPdf(file)
  const form: Form = { sizes: [], boxes: [], answers: {} }
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n)
    const view = page.getViewport({ scale: 1 })
    form.sizes.push({ width: view.width, height: view.height })
    for (const widget of (await page.getAnnotations()) as Widget[]) {
      const kind = kindOf(widget)
      if (!kind || !widget.fieldName || widget.hidden || widget.readOnly) continue
      const [x1, y1, x2, y2] = view.convertToViewportRectangle(widget.rect)
      const on = (widget.checkBox ? widget.exportValue : widget.buttonValue) ?? ''
      if ((kind === 'tick' || kind === 'pick') && !on) continue
      form.boxes.push({
        name: widget.fieldName,
        label: widget.alternativeText || widget.fieldName.split('.').pop()!.replace(/\[\d+\]$/, ''),
        kind,
        page: n,
        left: Math.min(x1, x2),
        top: Math.min(y1, y2),
        width: Math.abs(x2 - x1),
        height: Math.abs(y2 - y1),
        on,
        lines: Boolean(widget.multiLine),
        most: widget.maxLen ?? 0,
        cells: Boolean(widget.comb && widget.maxLen),
        align: (['left', 'center', 'right'] as const)[widget.textAlignment ?? 0] ?? 'left',
        size: widget.defaultAppearanceData?.fontSize ?? 0,
        colour: hex(widget.defaultAppearanceData?.fontColor),
        options: (widget.options ?? []).map((o) => ({ value: o.exportValue, label: o.displayValue })),
      })
      const value = Array.isArray(widget.fieldValue) ? widget.fieldValue[0] : widget.fieldValue
      form.answers[widget.fieldName] ||= value ?? (kind === 'tick' || kind === 'pick' ? OFF : '')
    }
  }
  return form
}

function kindOf(widget: Widget): Box['kind'] | null {
  if (widget.subtype !== 'Widget') return null
  if (widget.fieldType === 'Tx') return 'text'
  if (widget.fieldType === 'Ch') return 'list'
  if (widget.fieldType === 'Btn' && !widget.pushButton) return widget.checkBox ? 'tick' : widget.radioButton ? 'pick' : null
  return null
}
