import type { Worker } from 'tesseract.js'
import { Told } from '../errors'
import { tidyText } from './tidy'

/** Below this, the reader was wrong about half the time or more. Above it, hardly ever. */
const SURE = 70

export type Reading = {
  text: string
  /** Words it was not sure of, so people know where to look. */
  doubts: string[]
  /** How sure it was of the whole page, out of 100. */
  sure: number
}

/** `start` is for getting the reader ready, which takes a download the first time. */
export type ReadingStep = 'start' | 'read'

/** Everything comes from this site. By default the library would ask another one. */
const FILES = {
  workerPath: '/vendor/reader/worker.min.js',
  corePath: '/vendor/reader',
  langPath: '/vendor/reader',
  // A worker made from a blob could not load files by these addresses.
  workerBlobURL: false,
}

/** Reads printed Bangla and English from pictures, with Tesseract. Loaded when the first picture is read. */
export class TextReader {
  private worker: Promise<Worker> | null = null
  private told: ((step: ReadingStep, fraction: number) => void) | undefined

  constructor(private files: Record<string, unknown> = FILES) {}

  async read(picture: Blob, onStep?: (step: ReadingStep, fraction: number) => void): Promise<Reading> {
    this.told = onStep
    onStep?.('start', 0)
    const worker = await (this.worker ??= this.open())
    onStep?.('read', 0)
    const { data } = await worker.recognize(picture as File, {}, { text: true, blocks: true })
    const words = (data.blocks ?? []).flatMap((b) => b.paragraphs.flatMap((p) => p.lines.flatMap((l) => l.words)))
    const doubts = words.filter((word) => word.confidence < SURE).map((word) => tidyText(word.text))
    return { text: tidyText(data.text), doubts: [...new Set(doubts)].filter((word) => /[\p{L}\p{N}]/u.test(word)), sure: data.confidence }
  }

  private open(): Promise<Worker> {
    const opened = new Promise<Worker>((resolve, reject) => {
      // When the language files don't arrive, the library says so here and never answers.
      const fail = () => reject(new Told('readerNotLoaded'))
      import('tesseract.js')
        .then(({ createWorker }) =>
          // Both at once, so nobody has to choose. On test pages that cost less than one letter in a hundred.
          createWorker('ben+eng', 1, {
            ...this.files,
            errorHandler: fail,
            logger: ({ status, progress }) => this.told?.(status === 'recognizing text' ? 'read' : 'start', progress),
          })
        )
        .then(resolve, fail)
    })
    // So that the next try starts over.
    opened.catch(() => (this.worker = null))
    return opened
  }

  stop() {
    void this.worker?.then((worker) => worker.terminate()).catch(() => {})
    this.worker = null
  }
}
