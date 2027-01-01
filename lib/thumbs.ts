import { canvasToBlob, context2d, makeCanvas, releaseCanvas } from '@/lib/canvas'
import { isPdfFile } from '@/lib/files'
import { decodeImage, fitWithin } from '@/lib/image/decode'
import { closePdf, drawPage } from '@/lib/pdf/engine'

/** Small page pictures, made two at a time, newest request first so what is on screen comes first. */

type Job = { run: () => Promise<string>; cancelled: () => boolean; resolve: (url: string) => void; reject: (e: unknown) => void }

const AT_ONCE = 2
const EDGE = 420
const waiting: Job[] = []
const made = new Map<File, Map<number, string>>()
let running = 0

function pump() {
  while (running < AT_ONCE && waiting.length) {
    const job = waiting.pop()!
    if (job.cancelled()) continue
    running++
    job
      .run()
      .then(job.resolve, job.reject)
      .finally(() => {
        running--
        pump()
      })
  }
}

/** Draw a page or picture to fit `edge` pixels and return an address for an <img>. */
export async function drawToUrl(file: File, page: number, edge: number, bare = false): Promise<string> {
  let canvas
  if (isPdfFile(file)) {
    canvas = await drawPage(file, page, edge, edge, bare)
  } else {
    const bitmap = await decodeImage(file, file.name)
    const size = fitWithin(bitmap.width, bitmap.height, undefined, edge)
    canvas = makeCanvas(size.width, size.height)
    context2d(canvas).drawImage(bitmap, 0, 0, size.width, size.height)
    bitmap.close()
  }
  const blob = await canvasToBlob(canvas, 'image/png')
  releaseCanvas(canvas)
  return URL.createObjectURL(blob)
}

export function getThumb(file: File, page: number, cancelled: () => boolean): Promise<string> {
  const ready = made.get(file)?.get(page)
  if (ready) return Promise.resolve(ready)
  return new Promise((resolve, reject) => {
    const run = async () => {
      const again = made.get(file)?.get(page)
      if (again) return again
      const url = await drawToUrl(file, page, EDGE)
      if (!made.has(file)) made.set(file, new Map())
      made.get(file)!.set(page, url)
      return url
    }
    waiting.push({ run, cancelled, resolve, reject })
    // Wait a moment, so a whole screen of requests is queued before the newest is chosen.
    setTimeout(pump, 0)
  })
}

/** Free everything kept for these files. They can be opened again later. */
export function forgetFiles(files: Iterable<File>) {
  for (const file of files) {
    made.get(file)?.forEach((url) => URL.revokeObjectURL(url))
    made.delete(file)
    if (isPdfFile(file)) closePdf(file)
  }
}
