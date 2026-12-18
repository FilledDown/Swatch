// Weighted k-means with k-means++ seeding. points is a flat Float64Array of xyz triples and
// weights says how many pixels each point stands for, so 30k histogram bins can stand in
// for a million pixels and give the same answer.

export function rng(seed) { // mulberry32
  return () => {
    seed = (seed + 0x6D2B79F5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function pickWeighted(w, total, rand) {
  let r = rand() * total
  for (let i = 0; i < w.length; i++) {
    r -= w[i]
    if (r <= 0) return i
  }
  return w.length - 1
}

const dist2 = (p, i, c, j) => {
  const x = p[i * 3] - c[j * 3], y = p[i * 3 + 1] - c[j * 3 + 1], z = p[i * 3 + 2] - c[j * 3 + 2]
  return x * x + y * y + z * z
}

export function kmeans(points, weights, k, seed = 1, maxIter = 60) {
  const n = weights.length
  k = Math.min(k, n)
  const rand = rng(seed)
  const C = new Float64Array(k * 3)
  const near = new Float64Array(n).fill(Infinity)
  const score = new Float64Array(n)

  // k-means++: each new centre is picked with probability weight * (distance to nearest centre)^2,
  // which spreads them out and stops two centres starting inside the same blob
  let total = 0
  for (let i = 0; i < n; i++) total += weights[i]
  let pick = pickWeighted(weights, total, rand)
  for (let c = 0; c < k; c++) {
    C.set(points.subarray(pick * 3, pick * 3 + 3), c * 3)
    total = 0
    for (let i = 0; i < n; i++) {
      const d = dist2(points, i, C, c)
      if (d < near[i]) near[i] = d
      score[i] = weights[i] * near[i]
      total += score[i]
    }
    if (total === 0) { k = c + 1; break } // fewer distinct colours than k
    pick = pickWeighted(score, total, rand)
  }

  const assign = new Uint8Array(n)
  const sum = new Float64Array(k * 4)
  let iter = 0
  for (; iter < maxIter; iter++) {
    sum.fill(0)
    for (let i = 0; i < n; i++) {
      let best = 0, bd = Infinity
      for (let c = 0; c < k; c++) {
        const d = dist2(points, i, C, c)
        if (d < bd) { bd = d; best = c }
      }
      assign[i] = best
      const w = weights[i]
      sum[best * 4] += points[i * 3] * w
      sum[best * 4 + 1] += points[i * 3 + 1] * w
      sum[best * 4 + 2] += points[i * 3 + 2] * w
      sum[best * 4 + 3] += w
    }
    let moved = 0
    for (let c = 0; c < k; c++) {
      const w = sum[c * 4 + 3]
      if (!w) continue // an empty cluster keeps its centre
      for (let a = 0; a < 3; a++) {
        const v = sum[c * 4 + a] / w
        moved = Math.max(moved, Math.abs(v - C[c * 3 + a]))
        C[c * 3 + a] = v
      }
    }
    if (moved < 1e-5) { iter++; break }
  }

  const sizes = new Float64Array(k)
  for (let i = 0; i < n; i++) sizes[assign[i]] += weights[i]
  return { centroids: C.subarray(0, k * 3), sizes, assign, iterations: iter, k }
}
