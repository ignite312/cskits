import { bytesToBlob, isPdfFile, plural } from '@/lib/files'
import { compressImage, type ImageLevel } from '@/lib/image/compress'
import { encodePicture } from '@/lib/image/reencode'
import { compressPdf } from '@/lib/pdf/compress'
import { LockedPdfError, UnreadablePdfError } from '@/lib/pdf/errors'

/** One way in for both kinds of file. Runs in a worker when the browser allows it. */

export type Level = ImageLevel

export type Shrunk = {
  blob: Blob
  name: string
  reached: boolean | null
  betterAsJpg: boolean
  /** Plain sentences about what was done. */
  notes: string[]
}

export async function shrinkFile(file: File, level: Level, asJpg: boolean, onProgress: (fraction: number) => void): Promise<Shrunk> {
  if (!isPdfFile(file)) {
    const result = await compressImage(file, level, asJpg)
    const notes: string[] = []
    if (result.resized) notes.push(`Now ${result.resized.width} × ${result.resized.height} pixels.`)
    if (result.name !== file.name && !asJpg) notes.push(`Saved as ${result.name.split('.').pop()!.toUpperCase()}, which more sites accept.`)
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
  const notes: string[] = []
  const smaller = result.bytes !== original
  if (smaller && result.pictures) notes.push(`${plural(result.pictures, 'picture')} saved again. Text stays sharp.`)
  else if (smaller && level !== 'exact') notes.push('Nothing visible changed. It was only packed better.')
  if (smaller && result.signed) notes.push('This PDF is digitally signed. Making it smaller breaks the signature, so send the original if the signature matters.')
  return { blob: smaller ? bytesToBlob(result.bytes, 'application/pdf') : file, name: file.name, reached: result.reached, betterAsJpg: false, notes }
}
