import { Helper } from './helper'
import type { Corners } from './image/corners'
import type { Look, Scan } from './image/scan'

/** Straightens and cleans pages away from the page on screen. Browsers that cannot draw there do it on the page itself. */
export class Scanner {
  private helper = new Helper(() => new Worker(new URL('../workers/scan.worker.ts', import.meta.url)))
  private last: Promise<unknown> = Promise.resolve()

  /** Without corners, it looks for the paper first. One photo at a time, because an open photo takes a lot of memory. */
  run(file: File, corners: Corners | null, look: Look, edge: number): Promise<Scan> {
    const work = async (): Promise<Scan> => {
      if (typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined') {
        const { scanPhoto } = await import('./image/scan')
        return scanPhoto(file, corners, look, edge)
      }
      return this.helper.ask({ file, corners, look, edge }, ['tooBigHere', file.name])
    }
    const mine = this.last.then(work)
    this.last = mine.catch(() => {})
    return mine
  }

  stop() {
    this.helper.stop()
  }
}
