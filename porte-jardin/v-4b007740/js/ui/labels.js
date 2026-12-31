// Labels pinned to the model: a dot on the thing, a short lead, its name and one live figure.
// Each view has its own short list; a label that would sit on top of another, or under the controls,
// stays hidden rather than shuffle around.

import { h } from './charts.js'
import { int, plural } from './format.js'
import { PLOT_COUNT } from '../model.js'

const LEADS = [26, 50, 74, 98] // lengths a lead may take, px
const tonnes = (r, key) => int(r.food.lines.find((l) => l.key === key).tonnes)
const L = (anchor, title, sub = null, opt = {}) => ({ anchor, title, sub, ...opt })

const atSea = { modes: ['harvest'] }
const inPort = { modes: ['port'] }

// Listed in order of importance: when two labels collide, the earlier one wins.
const SETS = {
  ship: [
    L('deck.greenhouse', 'Greenhouses', (r) => `${plural(PLOT_COUNT - r.input.solarPlots, 'plot')}, ${tonnes(r, 'veg')} t a year`, { when: (r) => r.input.solarPlots <= 22 }),
    L('underwater.hinge', 'Tidal rotors', (r) => (r.input.rotors ? `${r.input.rotors} of 1 MW, below the surface` : 'none fitted'), atSea),
    L('underwater.hinge', 'Legs folded', () => 'rotors out of the water', { modes: ['transit', 'port'], when: (r) => r.input.rotors > 0 }),
    L('hull.island', 'Rebuilt island', () => 'bridge and visitor gallery'),
    L('deck.rotorSail', 'Rotor sails', () => 'wind help on passage'),
    L('deck.spine', 'Solar canopy', (r) => `${int(r.solar.modules)} modules with the solar plots`),
    L('port.tender', 'Supply tender', () => 'ashore once a week', atSea),
    L('underwater.turret', 'Mooring turret', () => 'she swings with the tide', atSea),
    L('underwater.pod', 'Electric pods', () => 'two of 2.5 MW', { modes: ['transit'] }),
    L('deck.grove', 'Bow grove', () => 'trees as a windbreak'),
  ],
  deck: [
    L('deck.greenhouse', 'Greenhouse plots', (r) => `${PLOT_COUNT - r.input.solarPlots} of ${PLOT_COUNT}, ${tonnes(r, 'veg')} t a year`, { when: (r) => r.input.solarPlots <= 22 }),
    L('deck.solar', 'Solar plots', (r) => `${r.input.solarPlots} of ${PLOT_COUNT}`, { when: (r) => r.input.solarPlots >= 2 }),
    L('deck.spine', 'Solar canopy over the lane', (r) => `${int(r.solar.modules)} modules in all`),
    L('hull.island', 'Rebuilt island'),
    L('deck.rotorSail', 'Rotor sail', () => '28 m tall'),
    L('deck.grove', 'Bow grove'),
    L('hull.helipad', 'Helipad'),
    L('deck.crane', 'Deck crane', () => 'lifts cargo and rotors'),
    L('deck.cart', 'Rail carts'),
  ],
  inside: [
    L('interior.hangarFarm', 'LED racks', (r) => `${int(r.input.ledCanopy)} m², not in the plan`, { when: (r) => r.input.ledCanopy > 0 }),
    L('interior.trialBays', 'Trial bays', () => 'let to research teams', { when: (r) => r.input.ledCanopy <= 2250 }),
    L('interior.chamber', 'Sealed growing chamber', () => 'space-farm trials', { when: (r) => r.input.ledCanopy <= 2250 }),
    L('interior.rotorShop', 'Rotor workshop', () => 'a spare nacelle and blades', { when: (r) => r.input.ledCanopy <= 2250 }),
    L('interior.fish', 'Fish tanks', (r) => `${tonnes(r, 'fish')} t a year`),
    L('interior.mushrooms', 'Mushroom rooms', (r) => `${tonnes(r, 'mushrooms')} t a year`),
    L('interior.desal', 'Watermaker', () => '1,000 m³ a day'),
    L('interior.battery', 'Battery', () => '10 MWh'),
    L('interior.quarters', 'Cabins', (r) => `${int(r.crew)} aboard`),
    L('interior.nursery', 'Nursery and packing'),
    L('interior.water', 'Fresh water', () => '600 t in store'),
    L('interior.coldStore', 'Cold stores'),
    L('interior.drive', 'Electric drive room'),
    L('interior.hatchery', 'Hatchery'),
    L('interior.insects', 'Insect and compost loop'),
    L('interior.clinic', 'Clinic and classrooms'),
    L('interior.stores', 'Stores'),
    L('interior.sternDock', 'Loading dock'),
  ],
  under: [
    L('underwater.rotor', 'Tidal rotor', () => '20 m across, 1 MW', { modes: ['harvest'], when: (r) => r.input.rotors > 0 }),
    L('underwater.hinge', 'Folding leg', () => 'lifts the rotor to the deck', { when: (r) => r.input.rotors > 0 }),
    L('underwater.turret', 'Mooring turret', null, atSea),
    L('underwater.pod', 'Electric pod', () => '2.5 MW, for moving'),
    L('underwater.mooring', 'Anchor chain', () => '260 m to the anchor', atSea),
    L('underwater.cable', 'Power cable and water hose', () => 'to the island', atSea),
    L('underwater.seabed', 'Seabed', () => '46 m down', atSea),
    L('underwater.intake', 'Sea-water intake'),
  ],
  port: [
    L('port.market', 'Quayside market', null, inPort),
    L('port.gangway', 'Visitors', (r) => `${int(r.visitors.n)} a year`, inPort),
    L('port.trucks', 'Cold-chain lorries', null, inPort),
    L('port.waterHose', 'Water to tankers', null, inPort),
    L('port.shoreCable', 'Shore power', () => 'she buys in port', inPort),
    L('hull.island', 'Rebuilt island'),
    L('deck.rotorSail', 'Rotor sails'),
  ],
  bow: [
    L('deck.grove', 'Bow grove', () => 'trees as a windbreak'),
    L('underwater.turret', 'Mooring turret', null, atSea),
    L('deck.rotorSail', 'Rotor sail'),
  ],
}

const overlap = (a, b) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1]

export function initLabels({ stage, mods, store }) {
  const host = document.getElementById('tags')
  const frameEl = document.getElementById('stage')
  if (!host || !frameEl) return
  const root = document.documentElement
  let tags = []
  let result = store.result
  let quietUntil = 0
  let W = host.clientWidth
  let H = host.clientHeight
  let blocked = []

  const anchorOf = (path) => {
    const [m, a] = path.split('.')
    return mods[m]?.anchors?.[a] ?? null
  }

  /** The controls drawn over the model: labels keep out of them. */
  function measure() {
    W = host.clientWidth
    H = host.clientHeight
    const o = frameEl.getBoundingClientRect()
    blocked = [...frameEl.querySelectorAll('.hud-top > *, .hud-bottom > *')].map((el) => {
      const b = el.getBoundingClientRect()
      return [b.left - o.left - 4, b.top - o.top - 4, b.right - o.left + 4, b.bottom - o.top + 4]
    })
    // label sizes change with the layout too (and read as zero while the labels are switched off)
    for (const t of tags) {
      t.w = t.lbl.offsetWidth
      t.hh = t.lbl.offsetHeight
      t.flip = null
    }
  }

  function retext() {
    for (const t of tags) {
      if (t.small) t.small.textContent = t.def.sub(result)
      if (typeof t.def.title === 'function') t.name.textContent = t.def.title(result)
      t.w = t.lbl.offsetWidth
      t.hh = t.lbl.offsetHeight
      t.flip = null
    }
  }

  function rebuild() {
    const { view, mode } = stage.state
    tags = []
    const nodes = []
    for (const def of SETS[view] || []) {
      if (def.modes && !def.modes.includes(mode)) continue
      const pos = anchorOf(def.anchor)
      if (!pos) continue
      const small = def.sub ? h('small') : null
      const name = h('b', { text: typeof def.title === 'function' ? def.title(result) : def.title })
      const lbl = h('span', { class: 'lbl' }, name, small)
      const lead = h('i', { class: 'lead' })
      const el = h('div', { class: 'tag' }, h('i', { class: 'pin' }), lead, lbl)
      nodes.push(el)
      tags.push({ def, pos, el, lead, lbl, name, small, w: 0, hh: 0, tier: -1, flip: null, on: false, p: null })
    }
    host.replaceChildren(...nodes)
    retext()
    measure()
    quietUntil = performance.now() + 950 // let the camera get most of the way first
  }

  function frame() {
    if (!tags.length || root.classList.contains('no-labels')) return
    const quiet = performance.now() < quietUntil
    const taken = blocked.slice()
    // first every dot: a label must never sit on another label's dot
    for (const t of tags) {
      t.p = null
      if (quiet || (t.def.when && !t.def.when(result))) continue
      const p = stage.project(t.pos)
      if (!p.visible || p.x < 10 || p.x > W - 10 || p.y < 34 || p.y > H - 10) continue
      t.p = p
      taken.push([p.x - 6, p.y - 6, p.x + 6, p.y + 6])
    }
    for (const t of tags) {
      const p = t.p
      let show = !!p
      if (show) {
        const flip = p.x + t.w > W - 8
        const left = flip ? p.x - t.w + 9 : p.x - 9
        let tier = -1
        // try the lead it had last frame first, so labels do not hop while the model turns
        for (let k = -1; k < LEADS.length && tier < 0; k++) {
          const i = k < 0 ? t.tier : k
          if (i < 0 || (k >= 0 && i === t.tier)) continue
          const top = p.y - LEADS[i] - t.hh
          if (top < 6 || left < 4) continue
          const box = [left - 3, top - 2, left + t.w + 3, top + t.hh + 2]
          const lead = [p.x - 2, top + t.hh, p.x + 2, p.y - 7]
          if (taken.some((b) => overlap(b, box) || overlap(b, lead))) continue
          tier = i
          taken.push(box, lead)
        }
        if (tier < 0) show = false
        else {
          if (tier !== t.tier) {
            t.tier = tier
            t.lead.style.height = `${LEADS[tier]}px`
            t.lbl.style.bottom = `${LEADS[tier]}px`
          }
          if (flip !== t.flip) {
            t.flip = flip
            t.lbl.style.left = flip ? `${9 - t.w}px` : ''
          }
          t.el.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px)`
        }
      }
      if (show !== t.on) {
        t.on = show
        t.el.classList.toggle('on', show)
      }
    }
  }

  stage.on('view', rebuild)
  stage.on('mode', rebuild)
  stage.on('frame', frame)
  store.subscribe((r) => {
    result = r
    retext()
  })
  if ('ResizeObserver' in window) new ResizeObserver(measure).observe(frameEl)
  // switched back on, the labels have a size again: measure them once the page has laid them out
  document.getElementById('show-labels')?.addEventListener('change', () => requestAnimationFrame(measure))
  rebuild()
}
