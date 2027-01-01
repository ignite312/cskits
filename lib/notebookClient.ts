import { Told } from './errors'
import type { Made } from './notebook/make'
import type { Notebook } from './notebook/model'
import type { Said } from './words'

type Reply = { id: number; result?: unknown; error?: Said }

/** Makes notebooks away from the page, so typing and dragging stay smooth. Older browsers do it on the page itself. */
export class NotebookMaker {
  private worker: Worker | null = null
  private id = 0

  async make(book: Notebook): Promise<Made> {
    if (typeof Worker === 'undefined') return (await import('./notebook/make')).makeNotebook(book)
    return this.ask({ book }) as Promise<Made>
  }

  /** The biggest code size that keeps to the page limit, or null when none does. */
  async fit(book: Notebook, limit: number): Promise<number | null> {
    if (typeof Worker === 'undefined') return (await import('./notebook/make')).fitSize(book, limit)
    return this.ask({ book, limit }) as Promise<number | null>
  }

  private ask(question: { book: Notebook; limit?: number }): Promise<unknown> {
    const worker = (this.worker ??= new Worker(new URL('../workers/notebook.worker.ts', import.meta.url)))
    const id = ++this.id
    return new Promise((resolve, reject) => {
      const finish = () => {
        worker.removeEventListener('message', listen)
        worker.removeEventListener('error', fail)
      }
      const listen = ({ data }: MessageEvent<Reply>) => {
        if (data.id !== id) return
        finish()
        if (data.error) reject(new Told(...data.error))
        else resolve(data.result)
      }
      const fail = () => {
        finish()
        this.stop()
        reject(new Told('notLoaded'))
      }
      worker.addEventListener('message', listen)
      worker.addEventListener('error', fail)
      worker.postMessage({ id, ...question })
    })
  }

  stop() {
    this.worker?.terminate()
    this.worker = null
  }
}
