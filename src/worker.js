import { rgbToOklab } from './color.js'
import { kmeans } from './kmeans.js'

// 5 bits per channel: 32768 bins. Each bin keeps the mean of the pixels that fell in it,
// not the bin's centre, so nothing is lost to the rounding except speed.
const BINS = 1 << 15
const NONE = 0xffff
const LONG_SIDE = 900

let w = 0, h = 0
let pixelBin = null // bin index per pixel, NONE for transparent
let used = null // bins that have at least one pixel
let lab = null, weight = null

function load(bitmap) {
  const s = Math.min(1, LONG_SIDE / Math.max(bitmap.width, bitmap.height))
  w = Math.max(1, Math.round(bitmap.width * s))
  h = Math.max(1, Math.round(bitmap.height * s))
  const ctx = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true })
  ctx.drawImage(bitmap, 0, 0, w, h)
  bitmap.close()
  const rgba = ctx.getImageData(0, 0, w, h).data

  const count = new Uint32Array(BINS)
  const sums = new Uint32Array(BINS * 3)
  pixelBin = new Uint16Array(w * h)
  for (let p = 0, i = 0; p < pixelBin.length; p++, i += 4) {
    if (rgba[i + 3] < 128) { pixelBin[p] = NONE; continue }
    const r = rgba[i], g = rgba[i + 1], b = rgba[i + 2]
    const bin = (r >> 3) << 10 | (g >> 3) << 5 | b >> 3
    pixelBin[p] = bin
    count[bin]++
    sums[bin * 3] += r; sums[bin * 3 + 1] += g; sums[bin * 3 + 2] += b
  }

  const list = []
  for (let bin = 0; bin < BINS; bin++) if (count[bin]) list.push(bin)
  used = new Int32Array(BINS).fill(-1) // bin -> row in lab/weight
  lab = new Float64Array(list.length * 3)
  weight = new Float64Array(list.length)
  list.forEach((bin, row) => {
    const c = count[bin]
    lab.set(rgbToOklab(sums[bin * 3] / c, sums[bin * 3 + 1] / c, sums[bin * 3 + 2] / c), row * 3)
    weight[row] = c
    used[bin] = row
  })
  return rgba
}

function cluster(k) {
  const t0 = performance.now()
  const res = kmeans(lab, weight, k)
  const labels = new Uint8Array(pixelBin.length)
  for (let p = 0; p < labels.length; p++) {
    const bin = pixelBin[p]
    labels[p] = bin === NONE ? 255 : res.assign[used[bin]]
  }
  let total = 0
  for (const s of res.sizes) total += s
  const colors = []
  for (let c = 0; c < res.k; c++) {
    if (!res.sizes[c]) continue
    colors.push({ id: c, lab: Array.from(res.centroids.subarray(c * 3, c * 3 + 3)), share: res.sizes[c] / total })
  }
  return { labels, colors, iterations: res.iterations, distinct: weight.length, ms: performance.now() - t0 }
}

onmessage = ({ data }) => {
  const out = { id: data.id }
  const transfer = []
  if (data.bitmap) {
    out.rgba = load(data.bitmap)
    out.w = w
    out.h = h
    transfer.push(out.rgba.buffer)
  }
  if (!pixelBin) return
  Object.assign(out, cluster(data.k))
  transfer.push(out.labels.buffer)
  postMessage(out, transfer)
}
