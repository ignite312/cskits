const BANGLA_ZERO = '০'.charCodeAt(0)

/** People typing in Bangla can use ০-৯ as well. */
export function toLatinDigits(text: string): string {
  return text.replace(/[০-৯]/g, (d) => String(d.charCodeAt(0) - BANGLA_ZERO))
}

export function toBanglaDigits(text: string): string {
  return text.replace(/[0-9]/g, (d) => String.fromCharCode(BANGLA_ZERO + Number(d)))
}
