import { PDFDict, PDFName, type PDFDocument } from 'pdf-lib'

/** True when the file carries a certificate-based signature, which any change to the file breaks. */
export function isSigned(doc: PDFDocument): boolean {
  return doc.context
    .enumerateIndirectObjects()
    .some(([, o]) => o instanceof PDFDict && o.has(PDFName.of('ByteRange')) && o.has(PDFName.of('Contents')))
}
