/** A small ZIP writer. Entries are stored, not squeezed: PDFs and photos are already compressed. */

const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    table[n] = c >>> 0
  }
  return table
})()

export function crc32(...parts: Uint8Array[]): number {
  let c = 0xffffffff
  for (const bytes of parts) {
    for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8)
  }
  return (c ^ 0xffffffff) >>> 0
}

export type ZipEntry = { name: string; blob: Blob }

export async function zipFiles(entries: ZipEntry[], now = new Date()): Promise<Blob> {
  const encoder = new TextEncoder()
  const names = uniqueNames(entries.map((e) => e.name))
  const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1)
  const date = (Math.max(0, now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate()

  const body: BlobPart[] = []
  const directory: Uint8Array[] = []
  let offset = 0

  for (let i = 0; i < entries.length; i++) {
    const name = encoder.encode(names[i])
    const data = new Uint8Array(await entries[i].blob.arrayBuffer())
    const crc = crc32(data)

    const shared = new DataView(new ArrayBuffer(26))
    shared.setUint16(0, 20, true)
    shared.setUint16(2, 0x0800, true) // names are UTF-8
    shared.setUint16(4, 0, true)
    shared.setUint16(6, time, true)
    shared.setUint16(8, date, true)
    shared.setUint32(10, crc, true)
    shared.setUint32(14, data.length, true)
    shared.setUint32(18, data.length, true)
    shared.setUint16(22, name.length, true)
    shared.setUint16(24, 0, true)
    const sharedBytes = new Uint8Array(shared.buffer)

    const local = new Uint8Array(30 + name.length)
    local.set([0x50, 0x4b, 0x03, 0x04])
    local.set(sharedBytes, 4)
    local.set(name, 30)
    body.push(local, data)

    const central = new Uint8Array(46 + name.length)
    central.set([0x50, 0x4b, 0x01, 0x02, 20, 0])
    central.set(sharedBytes, 6)
    new DataView(central.buffer).setUint32(42, offset, true)
    central.set(name, 46)
    directory.push(central)

    offset += local.length + data.length
  }

  const directorySize = directory.reduce((sum, d) => sum + d.length, 0)
  const end = new DataView(new ArrayBuffer(22))
  end.setUint32(0, 0x06054b50, true)
  end.setUint16(8, entries.length, true)
  end.setUint16(10, entries.length, true)
  end.setUint32(12, directorySize, true)
  end.setUint32(16, offset, true)

  return new Blob([...body, ...(directory as BlobPart[]), end.buffer as ArrayBuffer], { type: 'application/zip' })
}

/** Two files can share a name; number the later ones so neither is lost when unzipped. */
export function uniqueNames(names: string[]): string[] {
  const used = new Set<string>()
  return names.map((name) => {
    const dot = name.lastIndexOf('.')
    const stem = dot > 0 ? name.slice(0, dot) : name
    const ext = dot > 0 ? name.slice(dot) : ''
    let candidate = name
    for (let n = 2; used.has(candidate.toLowerCase()); n++) candidate = `${stem} (${n})${ext}`
    used.add(candidate.toLowerCase())
    return candidate
  })
}
