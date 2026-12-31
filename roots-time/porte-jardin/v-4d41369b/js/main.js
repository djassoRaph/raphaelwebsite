// Page entry. The text and the calculators start first and never wait for the 3D model: three.js
// comes from a CDN and needs WebGL, and the plan has to stay readable when either is missing.
import { startApp } from './ui/app.js'

const q = new URLSearchParams(location.search)
const root = document.documentElement
const pj = (window.__pj = { ready: false, errors: [] })

if (q.get('ui') === '0') root.classList.add('bare')
if (q.get('labels') === '0') root.classList.add('no-labels')

let ui = null
if (!root.classList.contains('bare')) {
  try {
    ui = startApp({ query: q })
  } catch (err) {
    pj.errors.push('ui')
    console.error('[ui] failed to start', err)
  }
}

function pageTheme() {
  const forced = root.getAttribute('data-theme')
  if (forced === 'dark' || forced === 'light') return forced
  return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

// Scene modules. Each one is { group, update(state, dt), anchors }.
const MODULES = [
  ['deck', () => import('./scene/deck.js'), 'buildDeck'],
  ['interior', () => import('./scene/interior.js'), 'buildInterior'],
  ['underwater', () => import('./scene/underwater.js'), 'buildUnderwater'],
  ['port', () => import('./scene/port.js'), 'buildPort'],
]

async function bootScene() {
  const canvas = document.getElementById('scene')
  const only = q.get('only')
  const wanted = MODULES.filter(([name]) => !only || only === name || only === 'all')
  // Fetch everything at once; build in a fixed order.
  const [core, hull, ...loaded] = await Promise.all([
    import('./scene/core.js'),
    import('./scene/hull.js'),
    ...wanted.map(([name, load]) =>
      load().catch((err) => {
        pj.errors.push(name)
        console.error(`[scene] ${name} failed to load`, err)
        return null
      }),
    ),
  ])
  const { createStage, VIEWS, MODES } = core

  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches
  const fixedTime = q.has('t') ? Number(q.get('t')) : q.get('still') === '1' ? 2 : null
  const stage = createStage(canvas, { reducedMotion, fixedTime, theme: pageTheme() })
  pj.stage = stage

  const mods = (pj.mods = {})
  mods.hull = stage.add(hull.buildHull(stage))
  for (let i = 0; i < wanted.length; i++) {
    const [name, , fn] = wanted[i]
    if (!loaded[i]) continue
    try {
      mods[name] = stage.add(loaded[i][fn](stage))
    } catch (err) {
      pj.errors.push(name)
      console.error(`[scene] ${name} failed to build`, err)
    }
    // let the page breathe between two heavy builds
    await new Promise((done) => setTimeout(done, 0))
  }

  // Start-up state from the address (used by the screenshot checks) or the defaults. A value that is not
  // a number, or a view that does not exist, is ignored.
  const num = (key) => (q.has(key) && q.get(key) !== '' && Number.isFinite(Number(q.get(key))) ? Number(q.get(key)) : null)
  stage.setParam('rotors', num('rotors') ?? 4)
  if (num('flow') !== null) stage.setParam('flow', num('flow'))
  if (num('solar') !== null) stage.setParam('solarShare', num('solar'))
  stage.setMode(Object.hasOwn(MODES, q.get('mode') ?? '') ? q.get('mode') : 'harvest', { instant: true })
  stage.setView(Object.hasOwn(VIEWS, q.get('view') ?? '') ? q.get('view') : 'ship', { instant: true })
  if (num('cut') !== null) {
    stage.goal.cut = num('cut')
    stage.state.cut = stage.goal.cut
  }

  new ResizeObserver(() => stage.resize()).observe(canvas.parentElement)
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => stage.setTheme(pageTheme()))
  new MutationObserver(() => stage.setTheme(pageTheme())).observe(root, { attributes: true, attributeFilter: ['data-theme'] })

  // Do not burn the battery while the page is in a background tab.
  let lost = false
  document.addEventListener('visibilitychange', () => (document.hidden || lost ? stage.stop() : stage.start()))

  // A lost graphics context leaves a frozen picture: say so instead of pretending. If the browser gives
  // the context back (a phone waking the tab), carry on.
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault()
    lost = true
    stage.stop()
    pj.errors.push('context')
    ui?.sceneFailed()
  })
  canvas.addEventListener('webglcontextrestored', () => {
    lost = false
    pj.errors = pj.errors.filter((e) => e !== 'context')
    ui?.sceneRestored()
    stage.resize()
    stage.invalidateShadows(4)
    if (!document.hidden) stage.start()
  })

  let frames = 0
  stage.on('frame', () => {
    if (++frames === 3) {
      pj.ready = true
      root.classList.add('scene-ready')
    }
  })

  ui?.attach(stage, mods)
  stage.start()
}

try {
  await bootScene()
} catch (err) {
  pj.errors.push('scene')
  console.error('[scene] failed to start', err)
  ui?.sceneFailed()
  pj.ready = true
}
