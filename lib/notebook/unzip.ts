import { inflateRaw } from 'pako'
import { Told } from '@/lib/errors'

export type Unzipped = { path: string; bytes: () => Uint8Array; size: number }

const MAX_ONE = 4_000_000

/** Reads the list of files in a ZIP. Each file is only unpacked when it is asked for. */
export function unzip(data: Uint8Array, name: string): Unzipped[] {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength)
  const broken = () => new Told('badZip', name)
  let end = -1
  for (let i = data.length - 22; i >= 0 && i > data.length - 66_000; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      end = i
      break
    }
  }
  if (end < 0) throw broken()
  const count = view.getUint16(end + 10, true)
  let at = view.getUint32(end + 16, true)
  const files: Unzipped[] = []
  const utf8 = new TextDecoder()
  try {
    for (let i = 0; i < count; i++) {
      if (view.getUint32(at, true) !== 0x02014b50) throw broken()
      const flags = view.getUint16(at + 8, true)
      const method = view.getUint16(at + 10, true)
      const packed = view.getUint32(at + 20, true)
      const size = view.getUint32(at + 24, true)
      const nameLength = view.getUint16(at + 28, true)
      const start = view.getUint32(at + 42, true)
      const path = utf8.decode(data.subarray(at + 46, at + 46 + nameLength)).replace(/\\/g, '/')
      at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true)
      if (path.endsWith('/')) continue
      files.push({
        path,
        size,
        bytes: () => {
          if (flags & 1) throw new Told('lockedZip', name)
          if (size > MAX_ONE || (method !== 0 && method !== 8)) throw broken()
          const from = start + 30 + view.getUint16(start + 26, true) + view.getUint16(start + 28, true)
          const body = data.subarray(from, from + packed)
          const out = method === 0 ? body : inflateRaw(body)
          if (!out) throw broken()
          return out
        },
      })
    }
  } catch (error) {
    throw error instanceof Told ? error : broken()
  }
  return files
}
