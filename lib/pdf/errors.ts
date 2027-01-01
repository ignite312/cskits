import { Told } from '@/lib/errors'

export class LockedPdfError extends Told {
  /** `limits` is true when the file opens without a password but only allows some things, like printing. */
  constructor(
    name: string,
    readonly limits = false
  ) {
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
