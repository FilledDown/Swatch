import { chroma, contrast, hex, hue, oklabToRgb, ramp } from './color.js'
import { nameOf } from './names.js'

const MAX = 12
const $ = (s) => document.querySelector(s)
const root = document.documentElement
const frame = $('#frame'), base = $('#base'), maskCv = $('#mask'), tip = $('#tip')
const grid = $('#grid'), strip = $('#strip'), stats = $('#stats'), kOut = $('#k')
const detail = $('#detail'), toast = $('#toast')
const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' })
const ease = 'cubic-bezier(.2,.8,.2,1)'

const state = { k: 6, sort: 'share', w: 0, h: 0, rgba: null, labels: null, colors: [], hover: -1, req: 0, fresh: false }
const masks = new Map()
let picked = null

// a fixed pool of chips. new palettes get matched onto them by color, so a chip slides from its
// old color to the closest new one instead of the whole grid being rebuilt
const chips = []
for (let i = 0; i < MAX; i++) {
  const el = document.createElement('button')
  el.type = 'button'
  el.className = 'chip'
  el.innerHTML = '<span class="paint"></span><span class="label"><b></b><span class="hex"></span><span class="pct"></span></span>'
  const bar = document.createElement('i')
  grid.append(el)
  strip.append(bar)
  const chip = { el, bar, paint: el.querySelector('.paint'), name: el.querySelector('b'), hex: el.querySelector('.hex'), pct: el.querySelector('.pct'), color: null }
  el.addEventListener('pointerenter', () => chip.color && setHover(chip.color.id))
  el.addEventListener('pointerleave', () => setHover(-1))
  el.addEventListener('focus', () => chip.color && setHover(chip.color.id))
  el.addEventListener('blur', () => setHover(-1))
  el.addEventListener('click', () => chip.color && pick(chip))
  chips.push(chip)
}

const labDist = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2

function match(colors) {
  const pairs = []
  chips.forEach((c, r) => {
    if (c.color) colors.forEach((col, i) => pairs.push([labDist(c.color.lab, col.lab), r, i]))
  })
  pairs.sort((a, b) => a[0] - b[0])
  const slot = new Array(colors.length).fill(-1), taken = new Set()
  for (const [, r, i] of pairs) {
    if (slot[i] < 0 && !taken.has(r)) {
      slot[i] = r
      taken.add(r)
    }
  }
  colors.forEach((c, i) => {
    if (slot[i] < 0) {
      slot[i] = chips.findIndex((_, r) => !taken.has(r))
      taken.add(slot[i])
    }
  })
  const added = []
  chips.forEach((c, r) => {
    if (!taken.has(r)) c.color = null
  })
  colors.forEach((c, i) => {
    const chip = chips[slot[i]]
    if (!chip.color) added.push(chip)
    chip.color = c
  })
  return added
}

function sorted(colors) {
  const by = {
    share: (a, b) => b.share - a.share,
    light: (a, b) => b.lab[0] - a.lab[0],
    hue: (a, b) => {
      const ga = chroma(a.lab) < 0.03, gb = chroma(b.lab) < 0.03
      if (ga !== gb) return ga - gb
      return ga ? b.lab[0] - a.lab[0] : hue(a.lab) - hue(b.lab)
    },
  }
  return [...colors].sort(by[state.sort])
}

// FLIP: measure, change the layout, measure again, then animate from the old spot to the new one
function flip(change) {
  const before = chips.map((c) => c.el.getBoundingClientRect())
  change()
  chips.forEach((c, i) => {
    if (!c.color) return
    const now = c.el.getBoundingClientRect()
    const dx = before[i].left - now.left, dy = before[i].top - now.top
    if (Math.abs(dx) > 1 || Math.abs(dy) > 1) {
      c.el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], { duration: 560, easing: ease })
    }
  })
}

const pctText = (share) => (share < 0.01 ? '<1%' : Math.round(share * 100) + '%')

function render(added = []) {
  const order = sorted(state.colors)
  flip(() => {
    for (const c of chips) {
      const col = c.color
      c.el.classList.toggle('on', !!col)
      c.el.classList.toggle('picked', !!col && picked === c)
      c.bar.style.flexGrow = col ? col.share : 0
      c.bar.style.marginRight = col ? '3px' : '0'
      if (!col) {
        c.bar.style.order = 99
        continue
      }
      const at = order.indexOf(col)
      c.el.style.order = at
      c.bar.style.order = at
      c.paint.style.backgroundColor = col.hex
      c.bar.style.backgroundColor = col.hex
      c.name.textContent = col.name
      c.hex.textContent = col.hex.toUpperCase()
      c.pct.textContent = pctText(col.share)
      c.el.setAttribute('aria-label', `${col.name}, ${col.hex}, ${pctText(col.share)} of the image`)
    }
  })
  added.forEach((c, i) => {
    c.el.animate([{ opacity: 0, transform: 'translateY(18px) scale(.94)' }, { opacity: 1, transform: 'none' }], { duration: 520, delay: i * 45, easing: ease, fill: 'backwards' })
  })
  document.querySelectorAll('.mark b').forEach((b, i) => { b.style.backgroundColor = order[i] ? order[i].hex : '' })
  if (picked) showDetail(picked.color)
}

function tint() {
  const byShare = [...state.colors].sort((a, b) => b.share - a.share)
  const main = byShare[0]
  const vivid = byShare.filter((c) => c.share > 0.03).sort((a, b) => chroma(b.lab) - chroma(a.lab))[0] || main
  const [, a, b] = main.lab
  root.style.setProperty('--bg', hex(oklabToRgb(0.965, a * 0.12, b * 0.12)))
  root.style.setProperty('--card', hex(oklabToRgb(0.99, a * 0.05, b * 0.05)))
  const L = Math.min(0.56, Math.max(0.42, vivid.lab[0]))
  root.style.setProperty('--accent', hex(oklabToRgb(L, vivid.lab[1], vivid.lab[2])))
}

function pick(chip) {
  if (picked === chip) return closeDetail()
  picked = chip
  chips.forEach((c) => c.el.classList.toggle('picked', c === chip))
  showDetail(chip.color)
  detail.classList.add('shown')
}

function closeDetail() {
  picked = null
  chips.forEach((c) => c.el.classList.remove('picked'))
  detail.classList.remove('shown')
}

function showDetail(col) {
  if (!col) return closeDetail()
  const [r, g, b] = col.rgb
  const [L] = col.lab
  $('#d-dot').style.backgroundColor = col.hex
  $('#d-name').textContent = col.name
  $('#d-share').textContent = `${pctText(col.share)} of the image`

  const values = [
    ['HEX', col.hex.toUpperCase()],
    ['RGB', `rgb(${r} ${g} ${b})`],
    ['OKLCH', `oklch(${(L * 100).toFixed(1)}% ${chroma(col.lab).toFixed(3)} ${hue(col.lab).toFixed(1)})`],
  ]
  $('#d-values').innerHTML = values.map(([k, v]) => `<button type="button" data-copy="${v}"><span>${k}</span>${v}</button>`).join('')

  const onWhite = contrast(col.rgb, [255, 255, 255]), onBlack = contrast(col.rgb, [17, 17, 17])
  const grade = (x) => (x >= 7 ? 'AAA' : x >= 4.5 ? 'AA' : x >= 3 ? 'AA large' : 'Fail')
  $('#d-contrast').innerHTML = [['#FFFFFF', onWhite, 'on white'], ['#111111', onBlack, 'on black']]
    .map(([bg, x, label]) => `<div style="background:${bg};color:${col.hex}"><strong>Aa</strong><span>${x.toFixed(2)} ${label}</span><em class="${x >= 4.5 ? 'pass' : 'fail'}">${grade(x)}</em></div>`)
    .join('')

  $('#d-ramp').innerHTML = ramp(col.lab)
    .map((rgb, i) => {
      const h = hex(rgb)
      return `<button type="button" data-copy="${h}" style="background:${h};color:${i < 4 ? '#111' : '#fff'};animation-delay:${i * 30}ms"><span>${(i + 1) * 100}</span></button>`
    })
    .join('')
}

detail.addEventListener('click', (e) => {
  const b = e.target.closest('[data-copy]')
  if (b) copy(b.dataset.copy, `Copied ${b.dataset.copy}`)
})
$('#d-close').onclick = closeDetail

function maskFor(id) {
  if (masks.has(id)) return masks.get(id)
  const { rgba, labels, w, h } = state
  const img = new ImageData(w, h), d = img.data
  for (let p = 0, i = 0; p < labels.length; p++, i += 4) {
    if (labels[p] === id) {
      d[i] = rgba[i]; d[i + 1] = rgba[i + 1]; d[i + 2] = rgba[i + 2]
    } else {
      const y = (rgba[i] * 0.2126 + rgba[i + 1] * 0.7152 + rgba[i + 2] * 0.0722) * 0.25 + 190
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
  for (const c of chips) c.el.classList.toggle('lit', id >= 0 && c.color?.id === id)
  grid.classList.toggle('hovering', id >= 0)
  strip.classList.toggle('hovering', id >= 0)
  for (const c of chips) c.bar.classList.toggle('lit', id >= 0 && c.color?.id === id)
  if (id >= 0) maskCv.getContext('2d').putImageData(maskFor(id), 0, 0)
  frame.classList.toggle('masked', id >= 0)
}

let pending = null
frame.addEventListener('pointermove', (e) => {
  if (!state.labels) return
  pending = e
  requestAnimationFrame(() => {
    if (!pending) return
    const r = base.getBoundingClientRect()
    const s = Math.min(r.width / state.w, r.height / state.h)
    const ox = (r.width - state.w * s) / 2, oy = (r.height - state.h * s) / 2
    const x = Math.floor((pending.clientX - r.left - ox) / s)
    const y = Math.floor((pending.clientY - r.top - oy) / s)
    const inside = x >= 0 && y >= 0 && x < state.w && y < state.h
    const id = inside ? state.labels[y * state.w + x] : 255
    const col = state.colors.find((c) => c.id === id)
    if (col) {
      tip.querySelector('i').style.backgroundColor = col.hex
      tip.querySelector('span').textContent = `${col.name} · ${pctText(col.share)}`
      tip.style.transform = `translate(${pending.clientX - r.left + 14}px, ${pending.clientY - r.top + 14}px)`
      tip.classList.add('show')
    } else {
      tip.classList.remove('show')
    }
    pending = null
    setHover(col ? id : -1)
  })
})
frame.addEventListener('pointerleave', () => {
  pending = null
  tip.classList.remove('show')
  setHover(-1)
})
frame.addEventListener('click', () => {
  const chip = chips.find((c) => c.color && c.color.id === state.hover)
  if (chip) pick(chip)
})

worker.onmessage = ({ data }) => {
  if (data.id !== state.req) return
  if (data.rgba) {
    state.rgba = data.rgba
    state.w = data.w
    state.h = data.h
    for (const cv of [base, maskCv]) {
      cv.width = data.w
      cv.height = data.h
    }
    frame.style.setProperty('--ar', data.w / data.h)
    base.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(data.rgba.buffer), data.w, data.h), 0, 0)
    frame.classList.add('ready')
    frame.animate([{ opacity: 0, transform: 'scale(.97)', filter: 'blur(8px)' }, { opacity: 1, transform: 'none', filter: 'none' }], { duration: 600, easing: ease })
  }
  state.labels = data.labels
  masks.clear()
  state.colors = data.colors.map((c) => {
    const rgb = oklabToRgb(...c.lab)
    return { ...c, rgb, hex: hex(rgb), name: nameOf(c.lab) }
  })
  state.hover = -2
  setHover(-1)
  if (data.rgba) closeDetail()
  render(match(state.colors))
  tint()
  stats.textContent = `${state.w} × ${state.h} px · ${data.distinct.toLocaleString()} distinct colors · k-means settled in ${data.iterations} rounds · ${data.ms.toFixed(1)} ms`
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
  kOut.animate([{ transform: `translateY(${k > state.k ? 8 : -8}px)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 260, easing: ease })
  state.k = k
  kOut.value = k
  $('#fewer').disabled = k === 2
  $('#more').disabled = k === MAX
  if (state.labels) worker.postMessage({ id: ++state.req, k })
}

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
    if (state.colors.length) render()
  }
})
addEventListener('resize', () => placeKnob($('.seg [aria-pressed="true"]')))
document.fonts.ready.then(() => placeKnob($('.seg [aria-pressed="true"]')))

let toastTimer
function flash(text) {
  toast.textContent = text
  toast.classList.add('show')
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => toast.classList.remove('show'), 1700)
}

async function copy(text, message) {
  try {
    await navigator.clipboard.writeText(text)
    flash(message)
  } catch {
    flash('The browser blocked the clipboard.')
  }
}

const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-')

function uniqueNames(list) {
  const seen = {}
  return list.map((c) => {
    const s = slug(c.name)
    seen[s] = (seen[s] || 0) + 1
    return seen[s] > 1 ? `${s}-${seen[s]}` : s
  })
}

function exportPng(list) {
  const cv = document.createElement('canvas')
  cv.width = 1200
  cv.height = 630
  const g = cv.getContext('2d')
  g.fillStyle = '#F6F5F2'
  g.fillRect(0, 0, 1200, 630)
  const pad = 48, gap = 12
  const w = (1200 - pad * 2 - gap * (list.length - 1)) / list.length
  list.forEach((c, i) => {
    const x = pad + i * (w + gap)
    g.fillStyle = c.hex
    g.beginPath()
    g.roundRect(x, pad, w, 430, 14)
    g.fill()
    g.fillStyle = '#141414'
    g.font = `600 ${Math.min(22, w / 6)}px "Instrument Sans", sans-serif`
    g.fillText(c.name, x, 520, w)
    g.fillStyle = '#6b6b6b'
    g.font = `${Math.min(16, w / 7)}px "JetBrains Mono", monospace`
    g.fillText(c.hex.toUpperCase(), x, 548, w)
    g.fillText(pctText(c.share), x, 572, w)
  })
  cv.toBlob((blob) => {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = 'palette.png'
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
    flash('Saved palette.png')
  })
}

document.querySelectorAll('[data-export]').forEach((b) => {
  b.onclick = () => {
    if (!state.colors.length) return
    const list = sorted(state.colors)
    const names = uniqueNames(list)
    const kind = b.dataset.export
    if (kind === 'css') {
      copy(`:root {\n${list.map((c, i) => `  --${names[i]}: ${c.hex};`).join('\n')}\n}\n`, 'CSS variables copied')
    } else if (kind === 'tailwind') {
      copy(`colors: {\n${list.map((c, i) => `  '${names[i]}': '${c.hex}',`).join('\n')}\n}\n`, 'Tailwind colors copied')
    } else if (kind === 'json') {
      copy(JSON.stringify(list.map((c) => ({ name: c.name, hex: c.hex, share: +c.share.toFixed(4) })), null, 2), 'JSON copied')
    } else {
      exportPng(list)
    }
  }
})

function pickSample(btn) {
  document.querySelectorAll('.sample').forEach((b) => b.classList.toggle('on', b === btn))
  fetch(btn.dataset.src).then((r) => r.blob()).then(open)
}
document.querySelectorAll('.sample').forEach((btn) => { btn.onclick = () => pickSample(btn) })
const clearSample = () => document.querySelectorAll('.sample').forEach((b) => b.classList.remove('on'))

$('#file').onchange = (e) => {
  if (e.target.files[0]) {
    clearSample()
    open(e.target.files[0])
  }
  e.target.value = ''
}

let depth = 0
addEventListener('dragenter', (e) => {
  e.preventDefault()
  if (depth++ === 0) root.classList.add('dragging')
})
addEventListener('dragleave', () => {
  if (--depth === 0) root.classList.remove('dragging')
})
addEventListener('dragover', (e) => e.preventDefault())
addEventListener('drop', (e) => {
  e.preventDefault()
  depth = 0
  root.classList.remove('dragging')
  const file = [...e.dataTransfer.files].find((f) => f.type.startsWith('image/'))
  if (file) {
    clearSample()
    open(file)
  }
})
addEventListener('paste', (e) => {
  const item = [...e.clipboardData.items].find((i) => i.type.startsWith('image/'))
  if (item) {
    clearSample()
    open(item.getAsFile())
  }
})

addEventListener('keydown', (e) => {
  if (e.target.closest('input, textarea')) return
  if (e.key === '[' || e.key === '-') setK(state.k - 1)
  if (e.key === ']' || e.key === '=' || e.key === '+') setK(state.k + 1)
  if (e.key === 'Escape') closeDetail()
})

pickSample(document.querySelector('.sample'))
window.swatch = state
