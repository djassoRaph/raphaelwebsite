// The page around the model: calculators, the controls drawn over the ship, labels, and the link
// between the chapter being read and what the model shows.
// The calculators never wait for the 3D scene: startApp() makes them live at once and attach() joins
// the scene to them when it is ready.

import { initTips } from './charts.js'
import { initCalculators } from './calc.js'
import { initLabels } from './labels.js'
import { SITES, PLOT_COUNT } from '../model.js'

const COUNT_WORDS = { 2: 'Two', 4: 'Four', 6: 'Six', 8: 'Eight' }

export function startApp({ stage = null, mods = {}, query = new URLSearchParams() } = {}) {
  const dossier = document.getElementById('dossier')
  if (!dossier) return null // the bare scene page used by the render checks

  const root = document.documentElement
  const tips = initTips(document)
  const store = initCalculators({ tips })
  const chapters = trackChapters(dossier)
  landOnChapter(dossier)
  let scene = null

  // Choices in the address, used by the screenshot checks.
  const seed = {}
  if (query.has('rotors')) seed.rotors = query.get('rotors')
  if (query.has('solar')) seed.solarPlots = Math.round(Number(query.get('solar')) * PLOT_COUNT)
  if (query.has('led')) seed.ledCanopy = query.get('led')
  if (query.has('site')) seed.site = query.get('site')
  if (query.has('clear')) seed.clearRoof = query.get('clear') === '1'
  store.set(seed)

  function attach(st, md = {}) {
    if (scene || !st) return
    scene = st
    const go = makeGo(st)
    initHud({ stage: st, store, go, fixed: query.has('t') || query.get('still') === '1' })
    initLabels({ stage: st, mods: md, store })

    // The model follows the reader's choices.
    const last = {}
    const push = (name, value) => {
      if (last[name] === value) return
      last[name] = value
      st.setParam(name, value)
    }
    store.subscribe((r, input) => {
      push('rotors', input.rotors)
      push('solarShare', input.solarPlots / PLOT_COUNT)
      push('ledCanopy', input.ledCanopy)
      push('clearRoof', input.clearRoof)
      if (!query.has('flow')) push('flow', SITES[input.site].current)
    })

    // The model follows the reading: each chapter has a view of its own.
    const fromAddress = query.has('view') || query.has('mode')
    chapters.drive((view, mode) => go(view, mode || 'harvest'), !fromAddress)
    dossier.addEventListener('click', (e) => {
      const b = e.target.closest('button.see')
      if (b) go(b.dataset.view || null, b.dataset.mode || null)
    })
  }

  function sceneFailed() {
    root.classList.add('no-scene')
    const note = document.getElementById('stage-fallback')
    if (note) note.hidden = false
  }

  if (stage) attach(stage, mods)
  /** The graphics context came back (a phone that had put the tab to sleep): show the model again. */
  function sceneRestored() {
    root.classList.remove('no-scene')
    const note = document.getElementById('stage-fallback')
    if (note) note.hidden = true
  }

  const api = { attach, sceneFailed, sceneRestored, store }
  if (window.__pj) window.__pj.ui = api
  return api
}

// ------------------------------------------------------------------ view and mode, kept sensible

function makeGo(stage) {
  /** Move the model. Either argument may be null. The quay exists only in port, and so on. */
  return function go(view, mode) {
    const now = stage.state
    let v = view
    let m = mode
    if (v === 'port' && !m) m = 'port'
    if (m === 'port' && !v && now.view !== 'deck' && now.view !== 'inside') v = 'port'
    if (m && m !== 'port' && !v && now.view === 'port') v = 'ship'
    if (v === 'under' && !m && now.mode === 'port') m = 'harvest'
    if (v && v !== 'port' && !m && now.mode === 'port' && v === 'ship') m = 'harvest'
    if (m && m !== now.mode) stage.setMode(m)
    if (v) stage.setView(v)
  }
}

// ------------------------------------------------------------------ controls over the model

function initHud({ stage, store, go, fixed }) {
  const hud = document.getElementById('hud')
  if (!hud) return
  const modeBtns = [...hud.querySelectorAll('[data-set-mode]')]
  const viewBtns = [...hud.querySelectorAll('[data-set-view]')]
  const card = document.getElementById('hud-state')
  const see = document.getElementById('see-through')
  const labels = document.getElementById('show-labels')
  const root = document.documentElement

  hud.addEventListener('click', (e) => {
    const b = e.target.closest('button')
    if (!b) return
    if (b.dataset.setMode) go(null, b.dataset.setMode)
    else if (b.dataset.setView) go(b.dataset.setView, null)
  })

  function paint() {
    const { mode, view } = stage.state
    for (const b of modeBtns) b.setAttribute('aria-pressed', String(b.dataset.setMode === mode))
    for (const b of viewBtns) b.setAttribute('aria-pressed', String(b.dataset.setView === view))
    if (!card) return
    const input = store.input
    const site = SITES[input.site]
    let title = 'On station'
    let text = input.rotors
      ? `Moored by the bow ${{ brittany: 'off Brittany', indonesia: 'in an Indonesian strait', tropics: 'off an Indian Ocean island' }[input.site]}. ${COUNT_WORDS[input.rotors]} rotors in a ${site.current.toFixed(1)} m/s spring tide.`
      : 'Moored by the bow. No rotors fitted: the generators run.'
    if (mode === 'transit') {
      title = 'Under way'
      text = 'Legs folded. Two electric pods and two rotor sails, about 8 knots.'
    } else if (mode === 'port') {
      title = 'In port'
      text = 'Alongside for the winter: selling, refitting, open to visitors.'
    }
    const b = card.querySelector('b')
    const span = card.querySelector('span')
    if (b.textContent !== title) b.textContent = title
    if (span.textContent !== text) span.textContent = text
  }

  // Looking through the sea surface. Each new view resets it, so it is put back after every move.
  function water() {
    if (!see) return
    const clear = see.checked || stage.state.view === 'inside'
    stage.goal.xray = clear ? 1 : 0
    if (fixed) stage.state.xray = stage.goal.xray
  }
  see?.addEventListener('change', water)

  const showLabels = () => labels && root.classList.toggle('no-labels', !labels.checked)
  labels?.addEventListener('change', showLabels)
  if (labels && root.classList.contains('no-labels')) labels.checked = false
  showLabels()

  stage.on('mode', paint)
  stage.on('view', () => {
    paint()
    water()
  })
  store.subscribe(paint)
  water()
}

// ------------------------------------------------------------------ arriving on a chapter by its address

/** Fonts and charts change the heights above the chapter while the browser scrolls to it, so land again once they are in. */
function landOnChapter(dossier) {
  const target = location.hash.length > 1 && document.getElementById(location.hash.slice(1))
  if (!target || !dossier.contains(target)) return
  let moved = false // the reader has taken over
  for (const type of ['wheel', 'touchstart', 'pointerdown', 'keydown']) {
    addEventListener(type, () => (moved = true), { once: true, passive: true, capture: true })
  }
  const land = () => requestAnimationFrame(() => moved || target.scrollIntoView({ behavior: 'instant', block: 'start' }))
  land()
  document.fonts?.ready.then(land)
  if (document.readyState !== 'complete') addEventListener('load', land, { once: true })
}

// ------------------------------------------------------------------ which chapter is being read

function trackChapters(dossier) {
  const sections = [...dossier.querySelectorAll('header.cover, section.chapter')]
  const nav = document.getElementById('chapnav')
  const links = new Map([...(nav?.querySelectorAll('a[data-chapter]') ?? [])].map((a) => [a.dataset.chapter, a]))
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
  let current = null
  let onChange = null
  let ticking = false

  function pick() {
    const box = dossier.getBoundingClientRect()
    // at the very end the last chapter may be too short to reach the reading line
    if (dossier.scrollTop + dossier.clientHeight >= dossier.scrollHeight - 4) return sections[sections.length - 1]
    const mark = box.top + box.height * 0.36
    let found = sections[0]
    for (const sec of sections) {
      if (sec.getBoundingClientRect().top <= mark) found = sec
      else break
    }
    return found
  }

  function update(apply) {
    ticking = false
    const sec = pick()
    if (!sec || sec === current) return
    current = sec
    for (const [id, a] of links) {
      if (id === sec.id) a.setAttribute('aria-current', 'true')
      else a.removeAttribute('aria-current')
    }
    const a = links.get(sec.id)
    if (a && nav) nav.scrollTo({ left: a.offsetLeft - (nav.clientWidth - a.offsetWidth) / 2, behavior: calm ? 'auto' : 'smooth' })
    if (apply && onChange && sec.dataset.view) onChange(sec.dataset.view, sec.dataset.mode || null)
  }

  dossier.addEventListener(
    'scroll',
    () => {
      if (ticking) return
      ticking = true
      requestAnimationFrame(() => update(true))
    },
    { passive: true },
  )
  update(false)

  return {
    /** Call fn(view, mode) whenever the reader moves into another chapter. */
    drive(fn, now) {
      onChange = fn
      if (now && current?.dataset.view) fn(current.dataset.view, current.dataset.mode || null)
    },
  }
}
