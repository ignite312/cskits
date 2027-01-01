import { Told } from './errors'
import type { Said } from './words'

type Reply = { id: number; progress?: number; result?: unknown; error?: Said }

/** A worker that does slow work away from the page, so scrolling and typing stay smooth. It starts with the first question. */
export class Helper {
  private worker: Worker | null = null
  private id = 0

  constructor(private start: () => Worker) {}

  /** `lost` is what to say when the worker itself breaks down, mostly from too little memory. */
  ask<T>(question: object, lost: Said, onProgress?: (fraction: number) => void): Promise<T> {
    const worker = (this.worker ??= this.start())
    const id = ++this.id
    return new Promise((resolve, reject) => {
      const finish = () => {
        worker.removeEventListener('message', listen)
        worker.removeEventListener('error', fail)
      }
      const listen = ({ data }: MessageEvent<Reply>) => {
        if (data.id !== id) return
        if (data.progress !== undefined) return onProgress?.(data.progress)
        finish()
        if (data.error) reject(new Told(...data.error))
        else resolve(data.result as T)
      }
      const fail = () => {
        finish()
        this.stop()
        reject(new Told(...lost))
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
