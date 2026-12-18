import { chroma, contrast, hex, hue, oklabToRgb } from './color.js'

const MAX = 12
const $ = (s) => document.querySelector(s)
const root = document.documentElement
const frame = $('#frame'), base = $('#base'), maskCv = $('#mask')
const paletteEl = $('#palette'), stats = $('#stats'), note = $('#note'), kOut = $('#k')
const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' })

const state = { k: 6, sort: 'share', w: 0, h: 0, rgba: null, labels: null, colors: [], hover: -1, req: 0 }
const masks = new Map()

// A fixed pool of swatch rows. A new palette is matched onto the rows by colour, so when the
// image or the count changes each row slides to its new colour instead of the list being rebuilt.
const rows = []
for (let i = 0; i < MAX; i++) {
  const li = document.createElement('li')
  li.className = 'swatch'
  li.innerHTML = '<button type="button" tabindex="-1"><span class="hex"></span><span class="share"></span></button>'
  paletteEl.append(li)
  const row = { el: li, btn: li.firstChild, hexEl: li.querySelector('.hex'), shareEl: li.querySelector('.share'), color: null }
  li.addEventListener('pointerenter', () => row.color && setHover(row.color.id))
  li.addEventListener('pointerleave', () => setHover(-1))
  row.btn.addEventListener('focus', () => row.color && setHover(row.color.id))
  row.btn.addEventListener('blur', () => setHover(-1))
  row.btn.addEventListener('click', () => row.color && copy(row.color.hex, `${row.color.hex} copied`))
  rows.push(row)
}

const labDist = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2

function match(colors) {
  const pairs = []
  rows.forEach((row, r) => {
    if (row.color) colors.forEach((c, i) => pairs.push([labDist(row.color.lab, c.lab), r, i]))
  })
  pairs.sort((a, b) => a[0] - b[0])
  const rowFor = new Array(colors.length).fill(-1), taken = new Set()
  for (const [, r, i] of pairs) {
    if (rowFor[i] < 0 && !taken.has(r)) { rowFor[i] = r; taken.add(r) }
  }
  colors.forEach((c, i) => {
    if (rowFor[i] < 0) {
      rowFor[i] = rows.findIndex((row, r) => !taken.has(r))
      taken.add(rowFor[i])
    }
  })
  rows.forEach((row, r) => { if (!taken.has(r)) row.color = null })
  colors.forEach((c, i) => { rows[rowFor[i]].color = c })
}

function sorted(colors) {
  const by = {
    share: (a, b) => b.share - a.share,
    light: (a, b) => b.lab[0] - a.lab[0],
    hue: (a, b) => {
      const ga = chroma(a.lab) < 0.03, gb = chroma(b.lab) < 0.03 // greys go last, light to dark
      if (ga !== gb) return ga - gb
      return ga ? b.lab[0] - a.lab[0] : hue(a.lab) - hue(b.lab)
    },
  }
  return [...colors].sort(by[state.sort])
}

// FLIP: measure, change, measure again, then play the difference backwards
function flip(change) {
  const before = rows.map((r) => r.el.getBoundingClientRect().top)
  change()
  rows.forEach((r, i) => {
    const dy = before[i] - r.el.getBoundingClientRect().top
    if (Math.abs(dy) > 1 && r.color) {
      r.el.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 520, easing: 'cubic-bezier(.2,.8,.2,1)' })
    }
  })
}

function renderPalette() {
  const order = sorted(state.colors)
  flip(() => {
    for (const row of rows) {
      const c = row.color
      row.el.classList.toggle('on', !!c)
      row.btn.tabIndex = c ? 0 : -1
      if (!c) { row.el.style.flexGrow = 0; continue }
      row.el.style.order = order.indexOf(c)
      row.el.style.flexGrow = Math.max(c.share, 0.002)
      row.el.style.backgroundColor = c.hex
      row.el.classList.toggle('dark', contrast(c.rgb, [255, 255, 255]) < contrast(c.rgb, [18, 18, 18]))
      row.hexEl.textContent = c.hex
      row.shareEl.textContent = c.share < 0.01 ? '<1%' : Math.round(c.share * 100) + '%'
      row.btn.setAttribute('aria-label', `${c.hex}, ${row.shareEl.textContent} of the image. Copy`)
    }
  })
  const top = order.slice(0, 3)
  document.querySelectorAll('.mark b').forEach((b, i) => { b.style.backgroundColor = top[i] ? top[i].hex : '' })
}

function tint() {
  const byShare = [...state.colors].sort((a, b) => b.share - a.share)
  const main = byShare[0]
  const vivid = byShare.filter((c) => c.share > 0.03).sort((a, b) => chroma(b.lab) - chroma(a.lab))[0] || main
  const [, a, b] = main.lab
  root.style.setProperty('--bg', hex(oklabToRgb(0.2, a * 0.3, b * 0.3)))
  root.style.setProperty('--panel', hex(oklabToRgb(0.245, a * 0.3, b * 0.3)))
  root.style.setProperty('--accent', hex(oklabToRgb(Math.max(vivid.lab[0], 0.76), vivid.lab[1], vivid.lab[2])))
}

// --- the picture --------------------------------------------------------------

function maskFor(id) {
  if (masks.has(id)) return masks.get(id)
  const { rgba, labels, w, h } = state
  const img = new ImageData(w, h), d = img.data
  for (let p = 0, i = 0; p < labels.length; p++, i += 4) {
    if (labels[p] === id) {
      d[i] = rgba[i]; d[i + 1] = rgba[i + 1]; d[i + 2] = rgba[i + 2]
    } else {
      const y = (rgba[i] * 0.2126 + rgba[i + 1] * 0.7152 + rgba[i + 2] * 0.0722) * 0.2
      d[i] = d[i + 1] = d[i + 2] = y
    }
    d[i + 3] = rgba[i + 3]
  }
  masks.set(id, img)
  return img
}

function setHover(id) {
  if (id === state.hover) return
  state.hover = id
  for (const row of rows) row.el.classList.toggle('lit', id >= 0 && row.color?.id === id)
  paletteEl.classList.toggle('hovering', id >= 0)
  if (id >= 0) maskCv.getContext('2d').putImageData(maskFor(id), 0, 0)
  frame.classList.toggle('masked', id >= 0)
}

// point at the picture: which swatch is this pixel in? object-fit: contain letterboxes, so undo that
let pending = null
frame.addEventListener('pointermove', (e) => {
  if (!state.labels) return
  pending = e
  requestAnimationFrame(() => {
    if (!pending) return
    const r = base.getBoundingClientRect()
    const s = Math.min(r.width / state.w, r.height / state.h)
    const x = Math.floor((pending.clientX - r.left - (r.width - state.w * s) / 2) / s)
    const y = Math.floor((pending.clientY - r.top - (r.height - state.h * s) / 2) / s)
    pending = null
    const inside = x >= 0 && y >= 0 && x < state.w && y < state.h
    const id = inside ? state.labels[y * state.w + x] : 255
    setHover(id === 255 ? -1 : id)
  })
})
frame.addEventListener('pointerleave', () => { pending = null; setHover(-1) })

// --- talking to the worker ----------------------------------------------------

worker.onmessage = ({ data }) => {
  if (data.id !== state.req) return // a newer request is on its way
  if (data.rgba) {
    state.rgba = data.rgba; state.w = data.w; state.h = data.h
    for (const cv of [base, maskCv]) { cv.width = data.w; cv.height = data.h }
    frame.style.setProperty('--ar', data.w / data.h)
    base.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(data.rgba.buffer), data.w, data.h), 0, 0)
    frame.classList.remove('empty')
    frame.animate([{ opacity: 0.4, transform: 'scale(.985)' }, { opacity: 1, transform: 'none' }], { duration: 480, easing: 'cubic-bezier(.2,.8,.2,1)' })
  }
  state.labels = data.labels
  masks.clear()
  state.colors = data.colors.map((c) => {
    const rgb = oklabToRgb(...c.lab)
    return { ...c, rgb, hex: hex(rgb) }
  })
  state.hover = -2
  setHover(-1)
  match(state.colors)
  renderPalette()
  tint()
  stats.textContent = `${state.w} × ${state.h} px · ${data.distinct.toLocaleString()} distinct colours · ` +
    `k-means converged in ${data.iterations} rounds · ${data.ms.toFixed(1)} ms`
}

async function open(blob) {
  try {
    const bitmap = await createImageBitmap(blob)
    worker.postMessage({ id: ++state.req, bitmap, k: state.k }, [bitmap])
  } catch {
    flash("That file isn't an image this browser can read.")
  }
}

function setK(k) {
  k = Math.max(2, Math.min(MAX, k))
  if (k === state.k) return
  state.k = k
  kOut.value = k
  $('#fewer').disabled = k === 2
  $('#more').disabled = k === MAX
  if (state.labels) worker.postMessage({ id: ++state.req, k })
}

// --- controls -------------------------------------------------------------------

$('#fewer').onclick = () => setK(state.k - 1)
$('#more').onclick = () => setK(state.k + 1)

const knob = $('.seg .knob')
function placeKnob(btn) {
  knob.style.width = btn.offsetWidth + 'px'
  knob.style.transform = `translateX(${btn.offsetLeft}px)`
}
document.querySelectorAll('.seg button').forEach((btn) => {
  btn.onclick = () => {
    document.querySelectorAll('.seg button').forEach((b) => b.setAttribute('aria-pressed', b === btn))
    placeKnob(btn)
    state.sort = btn.dataset.sort
    if (state.colors.length) renderPalette()
  }
})
addEventListener('resize', () => placeKnob($('.seg [aria-pressed="true"]')))
requestAnimationFrame(() => placeKnob($('.seg [aria-pressed="true"]')))

let flashTimer
function flash(text) {
  note.textContent = text
  note.classList.add('show')
  clearTimeout(flashTimer)
  flashTimer = setTimeout(() => note.classList.remove('show'), 1600)
}

async function copy(text, message) {
  try {
    await navigator.clipboard.writeText(text)
    flash(message)
  } catch {
    flash('The browser blocked the clipboard.')
  }
}

$('#css').onclick = () => {
  const lines = sorted(state.colors).map((c, i) => `  --swatch-${i + 1}: ${c.hex}; /* ${(c.share * 100).toFixed(1)}% */`)
  copy(`:root {\n${lines.join('\n')}\n}\n`, 'CSS copied')
}
$('#json').onclick = () => {
  const out = sorted(state.colors).map((c) => ({ hex: c.hex, share: +c.share.toFixed(4), oklab: c.lab.map((v) => +v.toFixed(4)) }))
  copy(JSON.stringify(out, null, 2), 'JSON copied')
}

// --- getting images in ------------------------------------------------------------

function pickSample(btn) {
  document.querySelectorAll('.sample').forEach((b) => b.classList.toggle('on', b === btn))
  fetch(btn.dataset.src).then((r) => r.blob()).then(open)
}
document.querySelectorAll('.sample').forEach((btn) => { btn.onclick = () => pickSample(btn) })

$('#file').onchange = (e) => {
  if (e.target.files[0]) { clearSample(); open(e.target.files[0]) }
  e.target.value = ''
}
const clearSample = () => document.querySelectorAll('.sample').forEach((b) => b.classList.remove('on'))

let depth = 0
addEventListener('dragenter', (e) => { e.preventDefault(); if (depth++ === 0) root.classList.add('dragging') })
addEventListener('dragleave', () => { if (--depth === 0) root.classList.remove('dragging') })
addEventListener('dragover', (e) => e.preventDefault())
addEventListener('drop', (e) => {
  e.preventDefault()
  depth = 0
  root.classList.remove('dragging')
  const file = [...e.dataTransfer.files].find((f) => f.type.startsWith('image/'))
  if (file) { clearSample(); open(file) }
})
addEventListener('paste', (e) => {
  const item = [...e.clipboardData.items].find((i) => i.type.startsWith('image/'))
  if (item) { clearSample(); open(item.getAsFile()) }
})

addEventListener('keydown', (e) => {
  if (e.target.closest('input, textarea')) return
  if (e.key === '[' || e.key === '-') setK(state.k - 1)
  if (e.key === ']' || e.key === '=' || e.key === '+') setK(state.k + 1)
})

pickSample(document.querySelector('.sample'))
window.swatch = state // poke at it from the console
