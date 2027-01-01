export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  // Safari reads the URL after the click returns, so give it time before freeing it.
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}
