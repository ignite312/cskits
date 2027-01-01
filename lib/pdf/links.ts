import { PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName, PDFPage, PDFRef, PDFString } from 'pdf-lib'

/**
 * Copying a page also copies whatever its links point at. One contents page can drag a whole
 * book into the new file. So links inside the document are taken off before copying, and put
 * back afterwards when the page they point to is in the new file too.
 */

type Target = { page: string; view: (PDFName | number | null)[] }
export type InnerLink = { rect: number[]; target: Target }

const name = (text: string) => PDFName.of(text)

function text(value: unknown): string | null {
  return value instanceof PDFString || value instanceof PDFHexString || value instanceof PDFName ? value.decodeText() : null
}

function namedTargets(doc: PDFDocument): Map<string, PDFArray> {
  const found = new Map<string, PDFArray>()
  const add = (key: string | null, value: unknown) => {
    const target = value instanceof PDFDict ? value.lookup(name('D')) : value
    if (key !== null && target instanceof PDFArray) found.set(key, target)
  }
  const old = doc.catalog.lookup(name('Dests'))
  if (old instanceof PDFDict) for (const [key] of old.entries()) add(key.decodeText(), old.lookup(key))

  const names = doc.catalog.lookup(name('Names'))
  const queue = [names instanceof PDFDict ? names.lookup(name('Dests')) : undefined]
  const seen = new Set<unknown>()
  while (queue.length) {
    const node = queue.pop()
    if (!(node instanceof PDFDict) || seen.has(node)) continue
    seen.add(node)
    const pairs = node.lookup(name('Names'))
    if (pairs instanceof PDFArray) for (let i = 0; i + 1 < pairs.size(); i += 2) add(text(pairs.lookup(i)), pairs.lookup(i + 1))
    const kids = node.lookup(name('Kids'))
    if (kids instanceof PDFArray) for (let i = 0; i < kids.size(); i++) queue.push(kids.lookup(i))
  }
  return found
}

/** Remove links between pages and remember them by page. Changes `doc`, which must be a throwaway copy. */
export function takeInnerLinks(doc: PDFDocument): InnerLink[][] {
  let targets: Map<string, PDFArray> | null = null
  return doc.getPages().map((page) => {
    const links: InnerLink[] = []
    const annots = page.node.Annots()
    if (!annots) return links
    for (let i = annots.size() - 1; i >= 0; i--) {
      const annot = annots.lookup(i)
      if (!(annot instanceof PDFDict)) continue
      // A note pointing back at its page would copy that page a second time.
      annot.delete(name('P'))
      if (annot.lookup(name('Subtype')) !== name('Link')) continue
      const action = annot.lookup(name('A'))
      const goTo = action instanceof PDFDict && action.lookup(name('S')) === name('GoTo') ? action.lookup(name('D')) : undefined
      let target = annot.lookup(name('Dest')) ?? goTo
      if (!target) continue
      if (!(target instanceof PDFArray)) target = (targets ??= namedTargets(doc)).get(text(target) ?? '')
      annots.remove(i)
      const rect = annot.lookup(name('Rect'))
      if (!(target instanceof PDFArray) || !(rect instanceof PDFArray)) continue
      const pageRef = target.get(0)
      if (!(pageRef instanceof PDFRef)) continue
      const view = target.asArray().slice(1).map((v) => {
        const value = doc.context.lookup(v)
        if (value instanceof PDFName) return value
        const number = Number(String(value))
        return Number.isFinite(number) && String(value) !== 'null' ? number : null
      })
      links.push({
        rect: rect.asArray().map((v) => Number(String(doc.context.lookup(v)))),
        target: { page: pageRef.toString(), view },
      })
    }
    return links
  })
}

export function putBackLink(page: PDFPage, link: InnerLink, target: PDFPage) {
  const { context } = page.doc
  const annot = context.obj({
    Type: 'Annot',
    Subtype: 'Link',
    Rect: link.rect,
    Border: [0, 0, 0],
    Dest: [target.ref, ...link.target.view],
  })
  page.node.addAnnot(context.register(annot))
}
