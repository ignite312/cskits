/** Real drawing in Node: stands in for the browser's canvas, so tests check true pixels and file sizes. */
import { Canvas, ImageData as NapiImageData, createCanvas, loadImage, type Image } from '@napi-rs/canvas'

class TestCanvas {
  private canvas: Canvas
  constructor(width: number, height: number) {
    this.canvas = createCanvas(width, height)
  }
  get width() {
    return this.canvas.width
  }
  set width(value: number) {
    this.canvas.width = Math.max(1, value)
  }
  get height() {
    return this.canvas.height
  }
  set height(value: number) {
    this.canvas.height = Math.max(1, value)
  }
  get inner() {
    return this.canvas
  }
  getContext() {
    const ctx = this.canvas.getContext('2d')
    return new Proxy(ctx, {
      get(target, key) {
        if (key === 'drawImage') {
          return (source: unknown, ...rest: number[]) =>
            (target.drawImage as (...args: unknown[]) => void)((source as { inner?: Canvas }).inner ?? source, ...rest)
        }
        const value = Reflect.get(target, key)
        return typeof value === 'function' ? value.bind(target) : value
      },
      set: (target, key, value) => Reflect.set(target, key, value),
    })
  }
  async convertToBlob({ type = 'image/png', quality = 0.92 }: { type?: string; quality?: number } = {}) {
    const percent = Math.round(quality * 100)
    const data =
      type === 'image/jpeg'
        ? await this.canvas.encode('jpeg', percent)
        : type === 'image/webp'
          ? await this.canvas.encode('webp', percent)
          : await this.canvas.encode('png')
    return new Blob([new Uint8Array(data)], { type: ['image/jpeg', 'image/webp'].includes(type) ? type : 'image/png' })
  }
}

async function testCreateImageBitmap(source: Blob | ImageData) {
  let inner: Canvas | Image
  if ('data' in source) {
    const canvas = createCanvas(source.width, source.height)
    canvas.getContext('2d').putImageData(source as unknown as NapiImageData, 0, 0)
    inner = canvas
  } else {
    inner = await loadImage(Buffer.from(await source.arrayBuffer()))
  }
  return { width: inner.width, height: inner.height, inner, close() {} }
}

Object.assign(globalThis, {
  OffscreenCanvas: TestCanvas,
  ImageData: NapiImageData,
  createImageBitmap: testCreateImageBitmap,
})
