import { bytesToBlob, isPdfFile } from '@/lib/files'
import { compressImage, type ImageLevel } from '@/lib/image/compress'
import { encodePicture } from '@/lib/image/reencode'
import { compressPdf } from '@/lib/pdf/compress'
import { LockedPdfError, UnreadablePdfError } from '@/lib/pdf/errors'
import type { Said } from '@/lib/words'

/** One way in for both kinds of file. Runs in a worker when the browser allows it. */

export type Level = ImageLevel

export type Shrunk = {
  blob: Blob
  name: string
  reached: boolean | null
  betterAsJpg: boolean
  /** What was done, in plain sentences. */
  notes: Said[]
}

export async function shrinkFile(file: File, level: Level, asJpg: boolean, onProgress: (fraction: number) => void): Promise<Shrunk> {
  if (!isPdfFile(file)) {
    const result = await compressImage(file, level, asJpg)
    const notes: Said[] = []
    if (result.resized) notes.push(['nowPixels', result.resized.width, result.resized.height])
    if (result.name !== file.name && !asJpg) notes.push(['savedAs', result.name.split('.').pop()!.toUpperCase()])
    return { blob: result.blob, name: result.name, reached: result.reached, betterAsJpg: result.betterAsJpg, notes }
  }
  const original = new Uint8Array(await file.arrayBuffer())
  let result
  try {
    result = await compressPdf(original, level, encodePicture, onProgress)
  } catch (error) {
    if ((error as Error)?.message?.includes('encrypted')) throw new LockedPdfError(file.name)
    throw new UnreadablePdfError(file.name)
  }
  const notes: Said[] = []
  const smaller = result.bytes !== original
  if (smaller && result.pictures) notes.push(['picturesAgain', result.pictures])
  else if (smaller && level !== 'exact') notes.push(['onlyPacked'])
  if (smaller && result.signed) notes.push(['signed'])
  return { blob: smaller ? bytesToBlob(result.bytes, 'application/pdf') : file, name: file.name, reached: result.reached, betterAsJpg: false, notes }
}
