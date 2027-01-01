import { Told } from '@/lib/errors'

export class LockedPdfError extends Told {
  constructor(name: string) {
    super('lockedPdf', name)
    this.name = 'LockedPdfError'
  }
}

export class UnreadablePdfError extends Told {
  constructor(name: string) {
    super('badPdf', name)
    this.name = 'UnreadablePdfError'
  }
}
