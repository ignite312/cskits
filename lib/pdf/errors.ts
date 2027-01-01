export class LockedPdfError extends Error {
  constructor(name: string) {
    super(`${name} is protected. Open it in your PDF reader, save a copy without the protection, then add that copy.`)
    this.name = 'LockedPdfError'
  }
}

export class UnreadablePdfError extends Error {
  constructor(name: string) {
    super(`${name} could not be opened. It may be damaged or not really a PDF.`)
    this.name = 'UnreadablePdfError'
  }
}
