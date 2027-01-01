import { Told } from '@/lib/errors'
import { bytesToBlob } from '@/lib/files'

export type Paper = 'a4' | '4x6'

const PAPER: Record<Paper, { width: number; height: number; name: string }> = {
  a4: { width: 595.28, height: 841.89, name: 'A4' },
  '4x6': { width: 288, height: 432, name: '4 × 6 in' },
}

const GAP = 8
const EDGE = 14

/** How many photos fit, trying the paper both ways. Sizes are in points, 72 to an inch. */
export function planSheet(paper: Paper, width: number, height: number) {
  const tries = [PAPER[paper], { width: PAPER[paper].height, height: PAPER[paper].width }].map((page) => ({
    page,
    columns: Math.max(0, Math.floor((page.width - EDGE * 2 + GAP) / (width + GAP))),
    rows: Math.max(0, Math.floor((page.height - EDGE * 2 + GAP) / (height + GAP))),
  }))
  const best = tries[1].columns * tries[1].rows > tries[0].columns * tries[0].rows ? tries[1] : tries[0]
  return { ...best, count: best.columns * best.rows }
}

/** A page full of the same photo at its true printed size, with thin lines to cut along. */
export async function makeSheet(photo: Uint8Array, paper: Paper, width: number, height: number): Promise<{ blob: Blob; count: number }> {
  const plan = planSheet(paper, width, height)
  if (!plan.count) throw new Told(`One photo is bigger than ${PAPER[paper].name} paper.`)
  const { PDFDocument, rgb } = await import('pdf-lib')
  const pdf = await PDFDocument.create()
  const image = photo[0] === 0xff ? await pdf.embedJpg(photo) : await pdf.embedPng(photo)
  const page = pdf.addPage([plan.page.width, plan.page.height])
  const left = (plan.page.width - plan.columns * width - (plan.columns - 1) * GAP) / 2
  const bottom = (plan.page.height - plan.rows * height - (plan.rows - 1) * GAP) / 2
  for (let row = 0; row < plan.rows; row++) {
    for (let column = 0; column < plan.columns; column++) {
      const x = left + column * (width + GAP)
      const y = bottom + row * (height + GAP)
      page.drawImage(image, { x, y, width, height })
      page.drawRectangle({ x, y, width, height, borderWidth: 0.35, borderColor: rgb(0.6, 0.65, 0.65) })
    }
  }
  return { blob: bytesToBlob(await pdf.save(), 'application/pdf'), count: plan.count }
}
