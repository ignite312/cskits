export function formatBytes(bytes: number): string {
  if (bytes < 1000) return `${bytes} B`
  if (bytes < 1000 * 1000) return `${trim(bytes / 1000)} KB`
  return `${trim(bytes / 1_000_000)} MB`
}

function trim(value: number): string {
  return value >= 100 ? String(Math.round(value)) : String(Number(value.toFixed(1)))
}

/** How much smaller `after` is, as a whole percentage. Never rounds a small saving up to 100. */
export function percentSmaller(before: number, after: number): number {
  if (before <= 0 || after >= before) return 0
  return Math.min(99, Math.round((1 - after / before) * 100))
}

export function isPdfFile(file: File): boolean {
  return file.type === 'application/pdf' || /\.pdf$/i.test(file.name)
}

export function isImageFile(file: File): boolean {
  // SVG has no fixed pixels and can hold scripts, so it is not treated as a photo.
  if (file.type === 'image/svg+xml' || /\.svg$/i.test(file.name)) return false
  return file.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp|avif|heic|heif)$/i.test(file.name)
}

export function isPdfOrImage(file: File): boolean {
  return isPdfFile(file) || isImageFile(file)
}

/** File name without its extension, safe to reuse in a download name. */
export function baseName(name: string): string {
  const base = name.replace(/\.[^.]+$/, '')
  return safeName(base)
}

export function safeName(name: string): string {
  const cleaned = name.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-').trim()
  return cleaned.slice(0, 120) || 'file'
}

export function plural(count: number, one: string, many = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`
}

export const ACCEPT_PDF = 'application/pdf,.pdf'
export const ACCEPT_IMAGE = 'image/png,image/jpeg,image/webp,image/gif,image/bmp,image/avif,image/heic,image/heif'
export const ACCEPT_BOTH = `${ACCEPT_PDF},${ACCEPT_IMAGE}`

export function bytesToBlob(bytes: Uint8Array, type: string): Blob {
  return new Blob([bytes as Uint8Array<ArrayBuffer>], { type })
}
