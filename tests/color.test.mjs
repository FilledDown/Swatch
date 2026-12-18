// node --test tests/
import assert from 'node:assert/strict'
import test from 'node:test'
import { contrast, hex, oklabToRgb, rgbToOklab } from '../src/color.js'
import { kmeans, rng } from '../src/kmeans.js'

test('sRGB -> OKLab -> sRGB is exact for every 8 bit colour we try', () => {
  const rand = rng(3)
  for (let i = 0; i < 20000; i++) {
    const c = [0, 0, 0].map(() => Math.floor(rand() * 256))
    assert.deepEqual(oklabToRgb(...rgbToOklab(...c)), c)
  }
})

test('OKLab reference points', () => {
  const [L, a, b] = rgbToOklab(255, 255, 255)
  assert.ok(Math.abs(L - 1) < 1e-4 && Math.abs(a) < 1e-4 && Math.abs(b) < 1e-4)
  assert.ok(Math.abs(rgbToOklab(0, 0, 0)[0]) < 1e-9)
  assert.ok(Math.abs(rgbToOklab(255, 0, 0)[0] - 0.62796) < 1e-4) // published value for sRGB red
})

test('hex and contrast', () => {
  assert.equal(hex([255, 8, 0]), '#ff0800')
  assert.equal(hex([0, 0, 0]), '#000000')
  assert.ok(Math.abs(contrast([0, 0, 0], [255, 255, 255]) - 21) < 1e-9)
  assert.ok(Math.abs(contrast([118, 118, 118], [255, 255, 255]) - 4.54) < 0.01)
})

test('k-means finds three separated blobs, weighted', () => {
  const rand = rng(9)
  const centres = [[0.2, 0.1, 0], [0.8, -0.1, 0.05], [0.5, 0, -0.2]]
  const pts = [], w = []
  centres.forEach((c, ci) => {
    for (let i = 0; i < 200; i++) {
      pts.push(...c.map((v) => v + (rand() - 0.5) * 0.02))
      w.push(ci + 1) // blob 3 carries three times the weight of blob 1
    }
  })
  const res = kmeans(Float64Array.from(pts), Float64Array.from(w), 3)
  const found = [0, 1, 2].map((c) => Array.from(res.centroids.subarray(c * 3, c * 3 + 3)))
  for (const c of centres) {
    const best = Math.min(...found.map((f) => Math.hypot(f[0] - c[0], f[1] - c[1], f[2] - c[2])))
    assert.ok(best < 0.01, `no centroid near ${c}`)
  }
  assert.deepEqual([...res.sizes].sort((a, b) => a - b), [200, 400, 600])
})

test('k larger than the number of distinct points', () => {
  const res = kmeans(Float64Array.from([0, 0, 0, 1, 1, 1]), Float64Array.from([5, 5]), 6)
  assert.equal(res.k, 2)
  assert.deepEqual([...res.sizes], [5, 5])
})
