import graph from './person-graph.json'

/**
 * Runs Google's MediaPipe selfie segmenter (Apache-2.0) in plain TypeScript.
 *
 * The network is small (about 58 million multiplications), so there is no need for the official
 * 14 MB runtime, which also reports usage to Google. The weights were converted unchanged, as
 * 16-bit floats, from selfie_segmenter.tflite into public/models/person.bin.
 */
export const PERSON_SIZE = 256

type Shape = number[]
type Op = [string, number[], number, Shape, number?, number?, number[]?, number[]?]
interface Tensor {
  data: Float32Array
  shape: Shape
}

const OPS = graph.ops as unknown as Op[]

export function halfToFloat(half: number): number {
  const sign = half & 0x8000 ? -1 : 1
  const exponent = (half >> 10) & 31
  const fraction = half & 1023
  if (exponent === 0) return sign * fraction * 2 ** -24
  if (exponent === 31) return fraction ? NaN : sign * Infinity
  return sign * (1 + fraction / 1024) * 2 ** (exponent - 15)
}

export function readWeights(buffer: ArrayBuffer): Float32Array {
  const view = new DataView(buffer)
  const out = new Float32Array(buffer.byteLength >> 1)
  for (let i = 0; i < out.length; i++) out[i] = halfToFloat(view.getUint16(i * 2, true))
  return out
}

const padBefore = (input: number, output: number, kernel: number, stride: number) =>
  Math.max(0, (output - 1) * stride + kernel - input) >> 1

function conv(input: Tensor, shape: Shape, k: number, stride: number, w: Float32Array, bias: Float32Array) {
  const [oh, ow, oc] = shape
  const [ih, iw, ic] = input.shape
  const src = input.data
  const out = new Float32Array(oh * ow * oc)
  const top = padBefore(ih, oh, k, stride)
  const left = padBefore(iw, ow, k, stride)
  for (let y = 0, o = 0; y < oh; y++) {
    for (let x = 0; x < ow; x++) {
      for (let c = 0; c < oc; c++, o++) {
        let sum = bias[c]
        let at = c * k * k * ic
        for (let j = 0; j < k; j++) {
          const sy = y * stride - top + j
          for (let i = 0; i < k; i++) {
            const sx = x * stride - left + i
            if (sy < 0 || sy >= ih || sx < 0 || sx >= iw) {
              at += ic
              continue
            }
            let s = (sy * iw + sx) * ic
            for (let n = 0; n < ic; n++) sum += src[s++] * w[at++]
          }
        }
        out[o] = sum
      }
    }
  }
  return out
}

function depthwise(input: Tensor, shape: Shape, k: number, stride: number, w: Float32Array, bias: Float32Array) {
  const [oh, ow, c] = shape
  const [ih, iw] = input.shape
  const src = input.data
  const out = new Float32Array(oh * ow * c)
  const top = padBefore(ih, oh, k, stride)
  const left = padBefore(iw, ow, k, stride)
  for (let y = 0; y < oh; y++) {
    for (let x = 0; x < ow; x++) {
      const o = (y * ow + x) * c
      for (let n = 0; n < c; n++) out[o + n] = bias[n]
      for (let j = 0; j < k; j++) {
        const sy = y * stride - top + j
        if (sy < 0 || sy >= ih) continue
        for (let i = 0; i < k; i++) {
          const sx = x * stride - left + i
          if (sx < 0 || sx >= iw) continue
          const s = (sy * iw + sx) * c
          const at = (j * k + i) * c
          for (let n = 0; n < c; n++) out[o + n] += src[s + n] * w[at + n]
        }
      }
    }
  }
  return out
}

/** 2x2 transposed convolution with stride 2 and one output channel. */
function upsample(input: Tensor, shape: Shape, w: Float32Array, bias: Float32Array) {
  const [oh, ow] = shape
  const [, iw, ic] = input.shape
  const out = new Float32Array(oh * ow)
  for (let y = 0; y < oh; y++) {
    for (let x = 0; x < ow; x++) {
      let sum = bias[0]
      const s = ((y >> 1) * iw + (x >> 1)) * ic
      const at = ((y & 1) * 2 + (x & 1)) * ic
      for (let n = 0; n < ic; n++) sum += input.data[s + n] * w[at + n]
      out[y * ow + x] = sum
    }
  }
  return out
}

function resize(input: Tensor, shape: Shape) {
  const [oh, ow, c] = shape
  const [ih, iw] = input.shape
  const src = input.data
  const out = new Float32Array(oh * ow * c)
  const clamp = (v: number, max: number) => Math.min(max, Math.max(0, v))
  for (let y = 0; y < oh; y++) {
    const fy = clamp(((y + 0.5) * ih) / oh - 0.5, ih - 1)
    const y0 = Math.floor(fy)
    const y1 = Math.min(ih - 1, y0 + 1)
    const ty = fy - y0
    for (let x = 0; x < ow; x++) {
      const fx = clamp(((x + 0.5) * iw) / ow - 0.5, iw - 1)
      const x0 = Math.floor(fx)
      const x1 = Math.min(iw - 1, x0 + 1)
      const tx = fx - x0
      const o = (y * ow + x) * c
      const a = (y0 * iw + x0) * c
      const b = (y0 * iw + x1) * c
      const d = (y1 * iw + x0) * c
      const e = (y1 * iw + x1) * c
      for (let n = 0; n < c; n++) {
        const upper = src[a + n] + (src[b + n] - src[a + n]) * tx
        const lower = src[d + n] + (src[e + n] - src[d + n]) * tx
        out[o + n] = upper + (lower - upper) * ty
      }
    }
  }
  return out
}

function combine(a: Tensor, b: Tensor, multiply: boolean) {
  const out = new Float32Array(a.data.length)
  // The second input is either the same size or a single value per channel.
  const wrap = b.data.length
  for (let i = 0, j = 0; i < out.length; i++) {
    out[i] = multiply ? a.data[i] * b.data[j] : a.data[i] + b.data[j]
    if (++j === wrap) j = 0
  }
  return out
}

function mean(input: Tensor) {
  const [h, w, c] = input.shape
  const out = new Float32Array(c)
  for (let i = 0; i < input.data.length; i++) out[i % c] += input.data[i]
  for (let n = 0; n < c; n++) out[n] /= h * w
  return out
}

/** Takes a 256x256 RGBA picture and returns how likely each pixel is part of a person, 0 to 1. */
export function runPersonNet(rgba: Uint8ClampedArray, weights: Float32Array): Float32Array {
  const input = new Float32Array(PERSON_SIZE * PERSON_SIZE * 3)
  for (let i = 0, o = 0; i < rgba.length; i += 4) {
    input[o++] = rgba[i] / 255
    input[o++] = rgba[i + 1] / 255
    input[o++] = rgba[i + 2] / 255
  }
  const tensors = new Map<number, Tensor>()
  tensors.set(graph.input, { data: input, shape: [PERSON_SIZE, PERSON_SIZE, 3] })
  const lastUse = new Map<number, number>()
  OPS.forEach((op, i) => op[1].forEach((t) => lastUse.set(t, i)))
  const slice = (range?: number[]) => weights.subarray(range![0], range![0] + range![1])

  OPS.forEach((op, index) => {
    const [kind, inputs, output, shape, k = 1, stride = 1] = op
    const a = tensors.get(inputs[0])!
    let data: Float32Array
    if (kind === 'conv') data = conv(a, shape, k, stride, slice(op[6]), slice(op[7]))
    else if (kind === 'depth') data = depthwise(a, shape, k, stride, slice(op[6]), slice(op[7]))
    else if (kind === 'up') data = upsample(a, shape, slice(op[6]), slice(op[7]))
    else if (kind === 'resize') data = resize(a, shape)
    else if (kind === 'mean') data = mean(a)
    else if (kind === 'relu') data = a.data.map((v) => (v > 0 ? v : 0))
    else if (kind === 'hswish') data = a.data.map((v) => (v * Math.min(6, Math.max(0, v + 3))) / 6)
    else if (kind === 'sigmoid') data = a.data.map((v) => 1 / (1 + Math.exp(-v)))
    else {
      const b = tensors.get(inputs[1])!
      const [big, small] = a.data.length >= b.data.length ? [a, b] : [b, a]
      data = combine(big, small, kind === 'mul')
    }
    tensors.set(output, { data, shape })
    for (const t of inputs) if (lastUse.get(t) === index) tensors.delete(t)
  })
  return tensors.get(graph.output)!.data
}
