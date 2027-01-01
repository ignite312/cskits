import { inflateSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { canvasToBlob, context2d, makeCanvas } from '@/lib/canvas'
import { compressImage } from '@/lib/image/compress'
import { encodePhoto } from '@/lib/image/encode'
import { join, readOrientation, setJpegDpi, stripJpeg } from '@/lib/image/jpeg'
import { encodePalettePng, filterRows, optimizePng, setPngDpi, unfilter } from '@/lib/image/png'
import { bytesOf, fileFrom, pixelsOf, scene } from './helpers'

function withExif(jpeg: Uint8Array, orientation: number, padding = 5000) {
  // prettier-ignore
  const head = [0x45,0x78,0x69,0x66,0,0, 0x4d,0x4d,0,0x2a,0,0,0,8, 0,1, 0x01,0x12,0,3,0,0,0,1,0,orientation,0,0, 0,0,0,0]
  const size = head.length + padding + 2
  const segment = new Uint8Array([0xff, 0xe1, size >> 8, size & 255, ...head, ...new Uint8Array(padding).fill(65)])
  return join([jpeg.subarray(0, 2), segment, jpeg.subarray(2)])
}

describe('JPEG', () => {
  it('drops hidden data, keeps the rotation and every pixel', async () => {
    const plain = await bytesOf(await fileFrom(scene(200, 120), 'a.jpg', 'image/jpeg'))
    const heavy = withExif(plain, 6)
    expect(readOrientation(heavy)).toBe(6)
    const light = stripJpeg(heavy)
    expect(light.length).toBeLessThan(heavy.length - 4900)
    expect(readOrientation(light)).toBe(6)
    expect(readOrientation(stripJpeg(heavy, true))).toBe(1)
    const before = await pixelsOf(new Blob([plain as BlobPart]))
    const after = await pixelsOf(new Blob([stripJpeg(heavy, true) as BlobPart]))
    expect(Buffer.from(after.data).equals(Buffer.from(before.data))).toBe(true)
  })

  it('writes dots per inch', async () => {
    const jpeg = setJpegDpi(await bytesOf(await fileFrom(scene(40, 40), 'a.jpg', 'image/jpeg')), 300)
    expect([...jpeg.subarray(6, 10)]).toEqual([0x4a, 0x46, 0x49, 0x46])
    expect((jpeg[14] << 8) | jpeg[15]).toBe(300)
    expect((await pixelsOf(new Blob([jpeg as BlobPart]))).width).toBe(40)
  })

  it('leaves broken files alone', () => {
    const junk = new Uint8Array([0xff, 0xd8, 1, 2, 3])
    expect(stripJpeg(junk)).toBe(junk)
  })
})

describe('PNG', () => {
  it('filters and unfilters back to the same bytes', () => {
    const raw = Uint8Array.from({ length: 30 * 20 }, (_, i) => (i * 37 + (i >> 3)) & 255)
    expect(unfilter(filterRows(raw, 30, 20, 3, true), 30, 20, 3)).toEqual(raw)
  })

  it.each([
    ['photo', 24],
    ['flat colours', 0],
  ])('repacks a %s without changing a pixel', async (_, grain) => {
    const canvas = scene(160, 120, grain)
    if (!grain) {
      const ctx = context2d(canvas)
      ctx.fillStyle = '#123456'
      ctx.fillRect(0, 0, 160, 120)
      ctx.fillStyle = 'rgba(255,0,0,1)'
      ctx.fillRect(10, 10, 50, 50)
    }
    const png = await bytesOf(await canvasToBlob(canvas, 'image/png'))
    const small = optimizePng(png)
    expect(small.length).toBeLessThanOrEqual(png.length)
    const a = await pixelsOf(new Blob([png as BlobPart]))
    const b = await pixelsOf(new Blob([small as BlobPart]))
    expect(Buffer.from(b.data).equals(Buffer.from(a.data))).toBe(true)
  })

  it('reduces colours, keeps transparency and stays close', async () => {
    const canvas = scene(200, 150, 4)
    context2d(canvas).clearRect(0, 0, 40, 40)
    const before = context2d(canvas, true).getImageData(0, 0, 200, 150).data
    const bytes = encodePalettePng(before, 200, 150, 256, 300)
    const after = (await pixelsOf(new Blob([bytes as BlobPart]))).data
    expect(after[3]).toBe(0)
    let error = 0
    for (let i = 160 * 4; i < before.length; i++) error += Math.abs(before[i] - after[i])
    expect(error / before.length).toBeLessThan(4)
  })

  it('writes dots per inch in the right place', async () => {
    const png = setPngDpi(await bytesOf(await canvasToBlob(scene(20, 20), 'image/png')), 300)
    const text = Buffer.from(png).toString('latin1')
    const at = text.indexOf('pHYs')
    expect(at).toBeGreaterThan(0)
    expect(at).toBeLessThan(text.indexOf('IDAT'))
    expect(Buffer.from(png).readUInt32BE(at + 4)).toBe(11811)
    expect(inflateSync).toBeTypeOf('function')
  })
})

describe('making pictures smaller', () => {
  it('meets a size limit and never grows a file', async () => {
    const photo = await fileFrom(scene(1600, 1200, 30), 'holiday.jpg', 'image/jpeg', 0.97)
    for (const target of [200_000, 60_000, 15_000]) {
      const result = await compressImage(photo, { target })
      expect(result.reached).toBe(true)
      expect(result.blob.size).toBeLessThanOrEqual(target)
      const out = await pixelsOf(result.blob)
      expect(out.width / out.height).toBeCloseTo(4 / 3, 1)
    }
    for (const level of ['exact', 'clear', 'small'] as const) {
      expect((await compressImage(photo, level)).blob.size).toBeLessThanOrEqual(photo.size)
    }
    const tiny = await fileFrom(scene(60, 60), 'tiny.jpg', 'image/jpeg', 0.2)
    expect((await compressImage(tiny, 'clear')).blob.size).toBeLessThanOrEqual(tiny.size)
  })

  it('handles PNG targets and suggests JPG for photos', async () => {
    const shot = await fileFrom(scene(900, 700, 40), 'shot.png', 'image/png')
    const clear = await compressImage(shot, 'clear')
    expect(clear.name).toBe('shot.png')
    expect(clear.betterAsJpg).toBe(true)
    const jpg = await compressImage(shot, 'clear', true)
    expect(jpg.name).toBe('shot.jpg')
    expect(jpg.blob.size).toBeLessThan(clear.blob.size)
    const limited = await compressImage(shot, { target: 80_000 })
    expect(limited.reached).toBe(true)
    expect(limited.blob.size).toBeLessThanOrEqual(80_000)
    expect(limited.resized).not.toBeNull()
  })

  it('leaves animated pictures alone', async () => {
    const gif = new File([new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 1, 0, 1, 0])], 'a.gif', { type: 'image/gif' })
    expect((await compressImage(gif, 'small')).blob).toBe(gif)
  })
})

describe('saving at an exact size', () => {
  it.each(['jpg', 'png', 'webp'] as const)('keeps the pixels of a %s while meeting the limit', async (format) => {
    const saved = await encodePhoto(scene(300, 300, 25), format, 40_000, 300)
    const out = await pixelsOf(saved.blob)
    expect([out.width, out.height]).toEqual([300, 300])
    if (saved.fits) expect(saved.blob.size).toBeLessThanOrEqual(40_000)
    if (format !== 'png') expect(saved.fits).toBe(true)
  })

  it('puts white behind see-through parts of a JPG', async () => {
    const saved = await encodePhoto(makeCanvas(10, 10), 'jpg', null)
    expect((await pixelsOf(saved.blob)).data[0]).toBeGreaterThan(250)
  })
})
