import { Helper } from './helper'
import type { Made } from './notebook/make'
import type { Notebook } from './notebook/model'

/** Makes notebooks away from the page, so typing and dragging stay smooth. Older browsers do it on the page itself. */
export class NotebookMaker {
  private helper = new Helper(() => new Worker(new URL('../workers/notebook.worker.ts', import.meta.url)))

  async make(book: Notebook): Promise<Made> {
    if (typeof Worker === 'undefined') return (await import('./notebook/make')).makeNotebook(book)
    return this.helper.ask({ book }, ['notLoaded'])
  }

  /** The biggest code size that keeps to the page limit, or null when none does. */
  async fit(book: Notebook, limit: number): Promise<number | null> {
    if (typeof Worker === 'undefined') return (await import('./notebook/make')).fitSize(book, limit)
    return this.helper.ask({ book, limit }, ['notLoaded'])
  }

  stop() {
    this.helper.stop()
  }
}
