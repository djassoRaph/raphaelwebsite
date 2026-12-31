// The short page. Its ship is a picture until someone asks for the 3D model: the model and three.js weigh
// far more than the rest of the page, so nothing of them is fetched before the button is pressed.
const figure = document.getElementById('ship')
const canvas = figure.querySelector('canvas')
const turn = document.getElementById('turn')
const views = figure.querySelector('.views')
const say = figure.querySelector('.say')

// The contact form reads this and picks the right subject.
document.getElementById('write').addEventListener('click', () => {
  try {
    sessionStorage.setItem('enquiry', 'porte-jardin')
  } catch {}
})

/** Back to the picture, with a word about why. */
function giveUp(text) {
  figure.classList.remove('live')
  figure.dataset.state = 'failed'
  canvas.hidden = true
  views.hidden = true
  turn.hidden = true
  say.textContent = text
}

async function start() {
  const [{ createStage }, { SITES }, ...built] = await Promise.all([
    import('./scene/core.js'),
    import('./model.js'),
    import('./scene/hull.js').then((m) => m.buildHull),
    import('./scene/deck.js').then((m) => m.buildDeck),
    import('./scene/interior.js').then((m) => m.buildInterior),
    import('./scene/underwater.js').then((m) => m.buildUnderwater),
  ])
  canvas.hidden = false
  const stage = createStage(canvas, {
    reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
    theme: document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light',
  })
  for (const build of built) {
    stage.add(build(stage))
    await new Promise((done) => setTimeout(done, 0)) // let the page breathe between two heavy builds
  }
  stage.setParam('rotors', 4)
  stage.setParam('flow', SITES.brittany.current)
  stage.setMode('harvest', { instant: true })
  // The named views leave room for the plan's panels: on a wide picture, stand closer.
  const look = (view, seconds) => {
    stage.setView(view, { seconds })
    const { pos, target } = stage.viewPose(view)
    const near = figure.clientWidth > figure.clientHeight * 1.6 ? 0.68 : 0.92
    stage.flyTo({ pos: pos.sub(target).multiplyScalar(near).add(target), target }, seconds)
  }
  look('ship', 0)

  // The page must still scroll: a sideways drag turns the ship, an upward one and the wheel move the page.
  canvas.style.touchAction = 'pan-y'
  figure.addEventListener('wheel', (e) => e.ctrlKey || e.stopPropagation(), { capture: true, passive: true })

  // No drawing while nobody can see it.
  let seen = true
  let lost = false
  const run = () => (seen && !lost && !document.hidden ? stage.start() : stage.stop())
  new IntersectionObserver(([e]) => {
    seen = e.isIntersecting
    run()
  }).observe(figure)
  document.addEventListener('visibilitychange', run)
  new ResizeObserver(() => stage.resize()).observe(figure)
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault()
    lost = true
    run()
    giveUp('The 3D ship stopped. Reload the page to turn her again.')
  })

  views.addEventListener('click', (e) => {
    const b = e.target.closest('button')
    if (!b) return
    look(b.dataset.view, 1.7)
    for (const other of views.children) other.setAttribute('aria-pressed', String(other === b))
  })

  await new Promise((drawn) => {
    let frames = 0
    stage.on('frame', () => ++frames === 3 && drawn())
    run()
  })
  if (lost) return
  figure.classList.add('live')
  figure.dataset.state = 'live'
  turn.hidden = true
  views.hidden = false
  views.firstElementChild.focus({ preventScroll: true })
  say.textContent = matchMedia('(pointer: coarse)').matches ? 'Swipe sideways to turn her' : 'Drag to turn her'
}

turn.addEventListener('click', async () => {
  turn.disabled = true
  turn.textContent = 'Loading the ship'
  try {
    await start()
  } catch (err) {
    console.error('[ship] failed to start', err)
    giveUp('The 3D ship does not run on this device.')
  }
})
