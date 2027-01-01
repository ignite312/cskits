import { Helper } from './helper'
import type { Level, Shrunk } from './shrink'

/** Shrinks files away from the page. Browsers that cannot draw there do it on the page itself. */
export class Shrinker {
  private helper = new Helper(() => new Worker(new URL('../workers/shrink.worker.ts', import.meta.url)))

  async run(file: File, level: Level, asJpg: boolean, onProgress: (fraction: number) => void): Promise<Shrunk> {
    if (typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined') {
      const { shrinkFile } = await import('./shrink')
      return shrinkFile(file, level, asJpg, onProgress)
    }
    return this.helper.ask({ file, level, asJpg }, ['tooBigHere', file.name], onProgress)
  }

  stop() {
    this.helper.stop()
  }
}
