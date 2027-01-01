import { Told } from './errors'
import type { Level, Shrunk } from './shrink'

type Reply = { id: number; progress?: number; result?: Shrunk; error?: string }

/** Keeps the page responsive by doing the work elsewhere, and falls back to this thread in older browsers. */
export class Shrinker {
  private worker: Worker | null = null
  private id = 0

  async run(file: File, level: Level, asJpg: boolean, onProgress: (fraction: number) => void): Promise<Shrunk> {
    if (typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined') {
      const { shrinkFile } = await import('./shrink')
      return shrinkFile(file, level, asJpg, onProgress)
    }
    const worker = (this.worker ??= new Worker(new URL('../workers/shrink.worker.ts', import.meta.url)))
    const id = ++this.id
    return new Promise((resolve, reject) => {
      const finish = () => {
        worker.removeEventListener('message', listen)
        worker.removeEventListener('error', fail)
      }
      const listen = ({ data }: MessageEvent<Reply>) => {
        if (data.id !== id) return
        if (data.progress !== undefined) return onProgress(data.progress)
        finish()
        if (data.result) resolve(data.result)
        else reject(new Told(data.error ?? 'This file could not be made smaller.'))
      }
      const fail = () => {
        finish()
        this.stop()
        reject(new Told(`${file.name} was too big for this device to work on.`))
      }
      worker.addEventListener('message', listen)
      worker.addEventListener('error', fail)
      worker.postMessage({ id, file, level, asJpg })
    })
  }

  stop() {
    this.worker?.terminate()
    this.worker = null
  }
}
