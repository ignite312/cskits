import type { PDFDocument } from '@cantoo/pdf-lib'
import { Told } from '@/lib/errors'
import { bytesToBlob } from '@/lib/files'

/**
 * Putting a password on a PDF and taking off one that is known. pdf-lib cannot do this, so
 * @cantoo/pdf-lib, a kept-up copy of it, is loaded here and nowhere else.
 */

/** The PDF format keeps only this many bytes of a password. A reader would quietly ignore the rest. */
const LONGEST = 127

/** The same letter can be typed in more than one way, in Bangla above all. Readers expect this form of it. */
const tidy = (password: string) => password.normalize('NFKC')
export const passwordFits = (password: string) => new TextEncoder().encode(tidy(password)).length <= LONGEST

const read = async (file: File) => new Uint8Array(await file.arrayBuffer())
const engine = () => import('@cantoo/pdf-lib')
const save = async (doc: PDFDocument) => bytesToBlob(await doc.save({ updateFieldAppearances: false }), 'application/pdf')

/** The same PDF, which opens only with this password. AES-256, the strongest the format has. */
export async function addPassword(file: File, password: string): Promise<Blob> {
  if (!password || !passwordFits(password)) throw new Told('passwordLong')
  const { PDFDocument } = await engine()
  const doc = await PDFDocument.load(await read(file), { updateMetadata: false, preserveXFA: true })
  const key = tidy(password)
  try {
    doc.encrypt({
      userPassword: key,
      ownerPassword: key,
      // Whoever knows the password may do everything.
      permissions: { printing: 'highResolution', modifying: true, copying: true, annotating: true, fillingForms: true, contentAccessibility: true, documentAssembly: true },
    })
  } catch (error) {
    if (/PDF\/A/.test((error as Error).message)) throw new Told('archivePdf', file.name)
    throw error
  }
  return save(doc)
}

/** The same PDF without its password. Only works with the right one: nothing here tries to guess. */
export async function removePassword(file: File, password: string): Promise<Blob> {
  if (!password) throw new Told('passwordWrong')
  const { PDFDocument } = await engine()
  const bytes = await read(file)
  const open = async (key: string) => {
    try {
      return await PDFDocument.load(bytes, { password: key, updateMetadata: false, preserveXFA: true })
    } catch (error) {
      if (/password/i.test((error as Error).message)) return null
      throw error
    }
  }
  const doc = (await open(password)) ?? (tidy(password) === password ? null : await open(tidy(password)))
  if (!doc) throw new Told('passwordWrong')

  // The title and author can get lost on the way in. They are still listed in the file itself.
  const { trailerInfo } = doc.context
  if (!trailerInfo.Info) {
    const plain = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false })
    trailerInfo.Info = plain.context.trailerInfo.Info
  }
  return save(doc)
}
