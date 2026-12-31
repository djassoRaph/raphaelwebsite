// A small chart kit: bars and meters in HTML, one line chart in SVG, one shared tooltip.
// House rules: one hue for ranked bars, a fixed colour order for the parts of a whole, numbers in
// text ink beside the mark, a tooltip on every mark, and a table behind any chart where colour
// alone would carry the meaning.

import { pct, share } from './format.js'

const SVG = 'http://www.w3.org/2000/svg'

/** Categorical slots, in their validated order. Neighbouring parts take neighbouring slots. */
export const SLOTS = ['var(--s1)', 'var(--s2)', 'var(--s3)', 'var(--s4)', 'var(--s5)', 'var(--s6)']

function apply(node, attrs) {
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue
    if (k === 'text') node.textContent = v
    else if (k === 'style') for (const [p, val] of Object.entries(v)) node.style.setProperty(p, val)
    else if (k === 'tip') {
      node.dataset.tipV = v[0]
      node.dataset.tipN = v[1] ?? ''
    } else node.setAttribute(k, v === true ? '' : v)
  }
  return node
}

/** HTML element. h('p', { class: 'x', text: 'hello' }, child, ...) */
export function h(tag, attrs, ...kids) {
  const node = apply(document.createElement(tag), attrs)
  for (const k of kids.flat()) if (k != null && k !== false) node.append(k)
  return node
}

/** SVG element. */
export function s(tag, attrs, ...kids) {
  const node = apply(document.createElementNS(SVG, tag), attrs)
  for (const k of kids.flat()) if (k != null && k !== false) node.append(k)
  return node
}

const clamp01 = (v) => Math.min(1, Math.max(0, v))

// ------------------------------------------------------------------ tooltip

/**
 * One tooltip for the whole page. Any element with data-tip-v (the value, shown bold) and
 * data-tip-n (what it is) gets it on hover. Returns { show(value, name, x, y), hide() } for charts
 * that place it themselves.
 */
export function initTips(root = document) {
  const tip = document.getElementById('tip')
  if (!tip) return { show() {}, hide() {} }
  let owner = null

  function place(x, y) {
    const w = tip.offsetWidth
    const hh = tip.offsetHeight
    let left = x + 14
    if (left + w > innerWidth - 8) left = x - w - 14
    let top = y - hh - 12
    if (top < 8) top = y + 18
    tip.style.left = `${Math.max(8, left)}px`
    tip.style.top = `${top}px`
  }
  function show(value, name, x, y) {
    tip.replaceChildren(h('b', { text: value }), name || '')
    tip.classList.add('on')
    place(x, y)
  }
  function hide() {
    owner = null
    tip.classList.remove('on')
  }

  root.addEventListener('pointerover', (e) => {
    const node = e.target.closest?.('[data-tip-v]')
    if (node) {
      owner = node
      show(node.dataset.tipV, node.dataset.tipN, e.clientX, e.clientY)
    } else if (owner) hide()
  })
  root.addEventListener('pointermove', (e) => {
    if (owner && e.target.closest?.('[data-tip-v]') === owner) place(e.clientX, e.clientY)
  })
  root.addEventListener('pointerdown', (e) => {
    if (owner && !e.target.closest?.('[data-tip-v]')) hide()
  })
  document.addEventListener('keydown', (e) => e.key === 'Escape' && hide())
  document.getElementById('dossier')?.addEventListener('scroll', () => owner && hide(), { passive: true })
  return { show, hide }
}

// ------------------------------------------------------------------ mounting

/**
 * Put a chart into its host, with an optional table twin behind a disclosure.
 * The disclosure keeps its open state across redraws.
 */
export function mount(host, nodes, twin) {
  const wasOpen = host.querySelector(':scope > details.twin')?.open
  const kids = [...nodes]
  if (twin) {
    const table = h(
      'table',
      { class: 'data' },
      h('thead', {}, h('tr', {}, twin.head.map((t, i) => h('th', { class: i ? 'num' : null, scope: 'col', text: t })))),
      h(
        'tbody',
        {},
        twin.rows.map((row) =>
          h(
            'tr',
            { class: row.total ? 'total' : null },
            row.cells.map((c, i) => h(i ? 'td' : 'th', { class: i ? 'num' : null, scope: i ? null : 'row', text: c })),
          ),
        ),
      ),
    )
    kids.push(
      h('details', { class: 'twin', open: wasOpen || null }, h('summary', { text: twin.summary || 'Show the numbers' }), h('div', { class: 'tablewrap' }, table)),
    )
  }
  host.replaceChildren(...kids)
}

// ------------------------------------------------------------------ ranked bars

/**
 * Horizontal bars on one scale, value written at the end of each bar.
 * rows: [{ label, value, display, tip, tone: 'mute' | undefined, sub: boolean }]
 */
export function rankedBars(rows, { max } = {}) {
  const top = max ?? Math.max(...rows.map((r) => r.value), 1e-9)
  return h(
    'div',
    { class: 'bars', role: 'list' },
    rows.map((r) =>
      h(
        'div',
        {
          class: ['bar-row', r.sub && 'sub', r.tone].filter(Boolean).join(' '),
          role: 'listitem',
          tip: [r.tipValue ?? r.display, r.tip ?? r.label],
        },
        h('span', { class: 'bar-name', text: r.label }),
        h(
          'span',
          { class: 'bar-track' },
          h('i', { class: 'mark', style: { '--v': clamp01(r.value / top).toFixed(4) } }),
          h('b', { class: 'bar-val', text: r.display }),
        ),
      ),
    ),
  )
}

// ------------------------------------------------------------------ meters

/**
 * How full is each thing: a list of ratios. A ratio above one fills the track and says so in words.
 * rows: [{ label, ratio, note }]
 */
export function meterList(rows) {
  return h(
    'div',
    { class: 'meters', role: 'list' },
    rows.map((r) => {
      const known = Number.isFinite(r.ratio)
      const text = !known ? 'n/a' : r.ratio > 1 ? `${r.ratio.toFixed(1)} times over` : share(r.ratio)
      return h(
        'div',
        { class: 'meter', role: 'listitem', tip: [text, r.note ?? r.label] },
        h('div', { class: 'cap' }, h('span', { text: r.label }), h('b', { text: text })),
        h('div', { class: 'track' }, h('i', { style: { width: `${(clamp01(known ? r.ratio : 0) * 100).toFixed(2)}%` } })),
      )
    }),
  )
}

// ------------------------------------------------------------------ one whole, a few parts

/**
 * A tall segmented bar and a legend that carries the numbers.
 * parts: [{ label, value, display }], drawn in the order given, colours in slot order.
 */
export function segmentBar(parts, { label, total } = {}) {
  const live = parts.filter((p) => p.value > 0)
  const sum = total ?? live.reduce((a, p) => a + p.value, 0)
  const bar = h(
    'div',
    { class: 'split', role: 'img', 'aria-label': `${label}: ${live.map((p) => `${p.label} ${p.display}`).join(', ')}` },
    live.map((p, i) =>
      h('span', {
        style: { 'flex-grow': ((p.value / sum) * 100).toFixed(3), background: SLOTS[p.slot ?? i] },
        tip: [p.display, `${p.label}, ${share(p.value / sum)}`],
      }),
    ),
  )
  const legend = h(
    'ul',
    { class: 'legend values' },
    live.map((p, i) =>
      h(
        'li',
        {},
        h('i', { style: { background: SLOTS[p.slot ?? i] } }),
        h('span', { text: p.label }),
        h('b', { text: p.display }),
        h('small', { text: share(p.value / sum) }),
      ),
    ),
  )
  return [bar, legend]
}

/**
 * Several wholes compared by their mix: one full-width bar per row, same category order in each.
 * rows: [{ label, note, total, parts: { key: value } }]; cats: [{ key, label }] in slot order.
 */
export function shareBars(rows, cats, { money }) {
  const list = h(
    'div',
    { class: 'stack-rows' },
    rows.map((row) => {
      const present = cats.map((c, i) => ({ ...c, slot: i, v: row.parts[c.key] || 0 })).filter((c) => c.v > 0)
      return h(
        'div',
        { class: 'stack-row' },
        h('div', { class: 'stack-name' }, h('b', { text: row.label }), h('span', { text: row.note })),
        h(
          'div',
          {
            class: 'split thin',
            role: 'img',
            'aria-label': `${row.label}: ${present.map((c) => `${c.label} ${pct(c.v / row.total)}`).join(', ')}`,
          },
          present.map((c) =>
            h('span', {
              style: { 'flex-grow': ((c.v / row.total) * 100).toFixed(3), background: SLOTS[c.slot] },
              tip: [`${money(c.v)}`, `${c.label}: ${share(c.v / row.total)} of ${row.label.toLowerCase()}`],
            }),
          ),
        ),
      )
    }),
  )
  const legend = h(
    'ul',
    { class: 'legend' },
    cats.map((c, i) => h('li', {}, h('i', { style: { background: SLOTS[i] } }), c.label)),
  )
  return [list, legend]
}

// ------------------------------------------------------------------ line chart

/**
 * One line on plain axes, with named points on it and a crosshair that reads off any position.
 * Drawn at the host's own pixel width so the lettering never shrinks.
 * cfg: { xs, ys, xTicks, yTicks, yMax, xTitle, yTitle, marks: [{ x, label, on }], rule: { x, label },
 *        read(i) -> [value, name], label }
 */
export function lineChart(host, cfg, tips) {
  const W = Math.max(280, Math.round(host.clientWidth || 520))
  const H = Math.round(Math.min(250, Math.max(180, W * 0.44)))
  const m = { l: 46, r: 18, t: 26, b: 38 }
  const x0 = cfg.xs[0]
  const x1 = cfg.xs[cfg.xs.length - 1]
  const px = (x) => m.l + ((x - x0) / (x1 - x0)) * (W - m.l - m.r)
  const py = (y) => H - m.b - (y / cfg.yMax) * (H - m.t - m.b)
  const at = (x) => {
    // value of the curve at any x, by straight-line reading between samples
    const f = ((x - x0) / (x1 - x0)) * (cfg.xs.length - 1)
    const i = Math.min(cfg.xs.length - 2, Math.max(0, Math.floor(f)))
    return cfg.ys[i] + (cfg.ys[i + 1] - cfg.ys[i]) * (f - i)
  }

  const grid = cfg.yTicks.map((t) => s('line', { class: t === 0 ? 'axis' : 'grid', x1: m.l, x2: W - m.r, y1: py(t), y2: py(t) }))
  const yLabels = cfg.yTicks.map((t) => s('text', { x: m.l - 8, y: py(t) + 4, 'text-anchor': 'end', text: cfg.yFormat(t) }))
  const xLabels = cfg.xTicks.map((t) => s('text', { x: px(t), y: H - m.b + 17, 'text-anchor': 'middle', text: String(t) }))
  const titles = [
    s('text', { x: m.l - 38, y: 12, 'text-anchor': 'start', text: cfg.yTitle }),
    s('text', { x: W - m.r, y: H - 4, 'text-anchor': 'end', text: cfg.xTitle }),
  ]
  const path = cfg.xs.map((x, i) => `${i ? 'L' : 'M'}${px(x).toFixed(1)} ${py(cfg.ys[i]).toFixed(1)}`).join(' ')
  const line = s('path', { class: 'line', d: path })

  const rule = cfg.rule
    ? [
        s('line', { class: 'rule', x1: px(cfg.rule.x), x2: px(cfg.rule.x), y1: m.t, y2: H - m.b }),
        s('text', { class: 'quiet', x: px(cfg.rule.x) + 5, y: H - m.b - 6, 'text-anchor': 'start', text: cfg.rule.label }),
      ]
    : []

  const marks = cfg.marks.map((k) => {
    const cx = px(k.x)
    const cy = py(at(k.x))
    // the curve climbs to the right, so the clear space is above and to the left of a point
    const roomLeft = cx - m.l > k.label.length * 7.4 + 14
    return s(
      'g',
      { class: k.on ? 'spot on' : 'spot' },
      s('circle', { class: 'ring', cx, cy, r: k.on ? 7.5 : 6 }),
      s('circle', { class: 'dot', cx, cy, r: k.on ? 5.5 : 4 }),
      s('text', { class: 'name', x: cx + (roomLeft ? -9 : 9), y: cy - 13, 'text-anchor': roomLeft ? 'end' : 'start', text: k.label }),
    )
  })

  const cross = s('g', { class: 'cross', visibility: 'hidden' }, s('line', { y1: m.t, y2: H - m.b }), s('circle', { class: 'ring', r: 6 }), s('circle', { class: 'dot', r: 4 }))
  const hit = s('rect', { class: 'hit', x: m.l, y: m.t, width: W - m.l - m.r, height: H - m.t - m.b })

  const svg = s(
    'svg',
    { viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: 'img', tabindex: 0, 'aria-label': cfg.label },
    grid,
    yLabels,
    xLabels,
    titles,
    rule,
    line,
    marks,
    cross,
    hit,
  )

  let index = -1
  function point(i, viaKeys) {
    index = Math.min(cfg.xs.length - 1, Math.max(0, i))
    const cx = px(cfg.xs[index])
    const cy = py(cfg.ys[index])
    cross.setAttribute('visibility', 'visible')
    cross.querySelector('line').setAttribute('x1', cx)
    cross.querySelector('line').setAttribute('x2', cx)
    for (const c of cross.querySelectorAll('circle')) {
      c.setAttribute('cx', cx)
      c.setAttribute('cy', cy)
    }
    const box = svg.getBoundingClientRect()
    const k = box.width / W
    const [value, name] = cfg.read(index)
    tips.show(value, name, box.left + cx * k, box.top + cy * k - (viaKeys ? 4 : 0))
  }
  function leave() {
    index = -1
    cross.setAttribute('visibility', 'hidden')
    tips.hide()
  }
  svg.addEventListener('pointermove', (e) => {
    const box = svg.getBoundingClientRect()
    const x = ((e.clientX - box.left) / box.width) * W
    if (x < m.l - 6 || x > W - m.r + 6) return leave()
    const f = (x - m.l) / (W - m.l - m.r)
    point(Math.round(f * (cfg.xs.length - 1)))
  })
  svg.addEventListener('pointerleave', leave)
  svg.addEventListener('blur', leave)
  svg.addEventListener('keydown', (e) => {
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
    if (!step) return
    e.preventDefault()
    point(index < 0 ? Math.round(cfg.xs.length / 2) : index + step * 2, true)
  })
  return svg
}
