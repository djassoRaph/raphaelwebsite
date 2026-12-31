// The calculators. One shared set of choices (sea, rotors, solar plots, LED racks, solar glass); every live figure
// on the page is computed from it by the same model that wrote the text.

import {
  compute,
  DEFAULT_INPUT,
  SITES,
  PLOT_COUNT,
  TIDAL,
  SHIP,
  FARM,
  BASE,
  STAGES,
  tidalCapacityFactor,
  valueOfMwh,
  fundingStack,
  operatingBudget,
} from '../model.js'
import { deckPlots, solarPlotIds, DECK } from '../scene/layout.js'
import { deckOutline } from '../scene/shipgeom.js'
import { h, s, mount, rankedBars, meterList, segmentBar, shareBars, lineChart } from './charts.js'
import { int, d1, d2, pct, share, money, plural } from './format.js'

const SITE_KEYS = Object.keys(SITES)
const COUNT_WORDS = { 0: 'No', 2: 'Two', 4: 'Four', 6: 'Six', 8: 'Eight' }
const line = (group, key) => group.lines.find((l) => l.key === key)

// ------------------------------------------------------------------ the shared choices

function clean(raw) {
  // A value that is not a number (a mistyped address, say) falls back to the plan's own figure, not to zero.
  const snap = (v, lo, hi, step, fallback) => {
    const n = v === '' || v === null || v === undefined ? NaN : Number(v)
    return Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n / step) * step)) : fallback
  }
  return {
    site: SITE_KEYS.includes(raw.site) ? raw.site : DEFAULT_INPUT.site,
    rotors: snap(raw.rotors, 0, 8, 2, DEFAULT_INPUT.rotors),
    solarPlots: snap(raw.solarPlots, 0, PLOT_COUNT, 1, DEFAULT_INPUT.solarPlots),
    ledCanopy: snap(raw.ledCanopy, 0, FARM.ledMaxCanopy, 250, DEFAULT_INPUT.ledCanopy),
    clearRoof: raw.clearRoof === true || raw.clearRoof === 'true' || raw.clearRoof === '1',
  }
}
const same = (a, b) => a.site === b.site && a.rotors === b.rotors && a.solarPlots === b.solarPlots && a.ledCanopy === b.ledCanopy && a.clearRoof === b.clearRoof

export function createStore() {
  let input = { ...DEFAULT_INPUT }
  let result = BASE
  const subs = []
  let queued = false
  const flush = () => {
    queued = false
    for (const fn of subs) fn(result, input)
  }
  return {
    get input() {
      return input
    },
    get result() {
      return result
    },
    isBase: () => same(input, DEFAULT_INPUT),
    /** Change one or more choices. Listeners hear about it once per frame, however fast a slider moves. */
    set(patch) {
      const next = clean({ ...input, ...patch })
      if (same(next, input)) return
      input = next
      result = same(input, DEFAULT_INPUT) ? BASE : compute(input)
      if (!queued) {
        queued = true
        requestAnimationFrame(flush)
      }
    },
    subscribe(fn) {
      subs.push(fn)
      fn(result, input)
    },
  }
}

// ------------------------------------------------------------------ controls

function bindControls(store) {
  const $ = (id) => document.getElementById(id)
  const solar = $('solar-plots')
  const rotors = $('rotors')
  const led = $('led-canopy')
  const glass = $('clear-roof')
  const wheres = [...document.querySelectorAll('select[data-where]')]
  const radios = [...document.querySelectorAll('input[name="site"]')]

  // The page may have put the reader's earlier choices back into the controls before this script ran.
  const start = {}
  if (solar) start.solarPlots = solar.value
  if (rotors) start.rotors = rotors.value
  if (led) start.ledCanopy = led.value
  if (glass) start.clearRoof = glass.checked
  const chosen = [...radios.filter((r) => r.checked).map((r) => r.value), ...wheres.map((w) => w.value)].find((v) => v !== DEFAULT_INPUT.site)
  if (chosen) start.site = chosen
  store.set(start)

  solar?.addEventListener('input', () => store.set({ solarPlots: solar.value }))
  rotors?.addEventListener('input', () => store.set({ rotors: rotors.value }))
  led?.addEventListener('input', () => store.set({ ledCanopy: led.value }))
  glass?.addEventListener('change', () => store.set({ clearRoof: glass.checked }))
  for (const w of wheres) for (const ev of ['input', 'change']) w.addEventListener(ev, () => store.set({ site: w.value }))
  for (const r of radios) r.addEventListener('change', () => r.checked && store.set({ site: r.value }))
  for (const b of document.querySelectorAll('[data-reset]')) b.addEventListener('click', () => store.set({ ...DEFAULT_INPUT }))

  const put = (el, v) => {
    if (el && el.value !== String(v)) el.value = String(v)
  }
  return (input) => {
    put(solar, input.solarPlots)
    put(rotors, input.rotors)
    put(led, input.ledCanopy)
    if (glass && glass.checked !== input.clearRoof) glass.checked = input.clearRoof
    for (const w of wheres) put(w, input.site)
    for (const r of radios) r.checked = r.value === input.site
    solar?.setAttribute('aria-valuetext', `${input.solarPlots} of ${PLOT_COUNT} plots under solar panels`)
    rotors?.setAttribute('aria-valuetext', `${input.rotors} of 8 rotors`)
    led?.setAttribute('aria-valuetext', `${int(input.ledCanopy)} square metres of LED canopy`)
  }
}

function collectOuts() {
  const map = new Map()
  for (const el of document.querySelectorAll('[data-out]')) {
    if (!map.has(el.dataset.out)) map.set(el.dataset.out, [])
    map.get(el.dataset.out).push(el)
  }
  /** Write a figure into every place that shows it: out('gap', 'EUR 16.0 M', 'a year', isBad) */
  return (key, text, unit, bad) => {
    for (const el of map.get(key) || []) {
      if (unit) el.replaceChildren(`${text} `, h('small', { text: unit }))
      else el.textContent = text
      if (bad !== undefined) el.classList.toggle('bad', !!bad)
    }
  }
}

// ------------------------------------------------------------------ the deck, seen from above

function buildDeckMap(host) {
  const X = (x) => (x + 138).toFixed(2)
  const Z = (z) => (z + 27).toFixed(2)
  const plots = deckPlots()
  const rects = new Map()
  const trees = [
    [116, -5],
    [116.5, 4],
    [121, -1.5],
    [121.5, 5],
    [125, -3.5],
    [126, 2],
    [129.5, -0.5],
  ]
  const svg = s(
    'svg',
    { class: 'deckmap', viewBox: '0 0 276 54', role: 'img' },
    s('polygon', { class: 'deck-edge', points: deckOutline(4).map(([x, z]) => `${X(x)},${Z(z)}`).join(' ') }),
    s('rect', {
      class: 'island',
      x: X(DECK.island.x0),
      y: Z(DECK.island.z0),
      width: DECK.island.x1 - DECK.island.x0,
      height: DECK.island.z1 - DECK.island.z0,
      rx: 1,
    }),
    s('circle', { class: 'pad', cx: X(DECK.helipad.x), cy: Z(DECK.helipad.z), r: DECK.helipad.r - 2 }),
    trees.map(([x, z]) => s('circle', { class: 'tree', cx: X(x), cy: Z(z), r: 1.9 })),
    plots.map((p) => {
      const r = s('rect', { x: X(p.x0), y: Z(p.z0), width: (p.x1 - p.x0).toFixed(2), height: (p.z1 - p.z0).toFixed(2), rx: 0.9 })
      rects.set(p.id, r)
      return r
    }),
    s('rect', { class: 'pv lane', x: X(DECK.spine.x0), y: Z(-DECK.spine.width / 2 + 0.6), width: DECK.spine.x1 - DECK.spine.x0, height: DECK.spine.width - 1.2 }),
  )
  const gh = h('span')
  const pv = h('span')
  host.replaceChildren(svg, h('ul', { class: 'legend' }, h('li', {}, h('i', { class: 'k-gh' }), gh), h('li', {}, h('i', { class: 'k-pv' }), pv)))

  return (r, input) => {
    const ids = solarPlotIds(input.solarPlots / PLOT_COUNT)
    for (const p of plots) {
      const solar = ids.has(p.id)
      const node = rects.get(p.id)
      node.setAttribute('class', solar ? 'pv' : 'gh')
      node.dataset.tipV = `${int(p.area)} m²`
      node.dataset.tipN = solar ? 'A plot under solar panels' : 'A greenhouse plot'
    }
    const houses = PLOT_COUNT - input.solarPlots
    gh.textContent = `Greenhouse${input.clearRoof ? ' under solar glass' : ''}: ${plural(houses, 'plot')}, ${int(r.deck.greenhouse)} m²`
    pv.textContent = `Solar: ${plural(input.solarPlots, 'plot')} and the lane canopy, ${int(r.deck.solar + r.deck.spine)} m²`
    svg.setAttribute(
      'aria-label',
      `Plan of the flight deck, bow to the right: ${plural(houses, 'greenhouse plot')}, ${plural(input.solarPlots, 'solar plot')} and a solar canopy along the centre lane.`,
    )
  }
}

// ------------------------------------------------------------------ one rotor over a year of tides

const CURVE = (() => {
  const xs = []
  const ys = []
  const cf = []
  for (let i = 0; i <= 60; i++) {
    const v = 1 + i * 0.05
    const c = tidalCapacityFactor(v) * TIDAL.fieldFactor * TIDAL.availability * SHIP.seaShare
    xs.push(Number(v.toFixed(2)))
    cf.push(c)
    ys.push(c * 8760 * TIDAL.ratedMw)
  }
  return { xs, ys, cf, yMax: Math.ceil(Math.max(...ys) / 1000) * 1000 }
})()

function tideCurve(host, input, tips) {
  const yTicks = []
  for (let t = 0; t <= CURVE.yMax; t += 1000) yTicks.push(t)
  const svg = lineChart(
    host,
    {
      xs: CURVE.xs,
      ys: CURVE.ys,
      yMax: CURVE.yMax,
      xTicks: [1, 1.5, 2, 2.5, 3, 3.5, 4],
      yTicks,
      yFormat: int,
      yTitle: 'MWh a year',
      xTitle: 'Peak speed on spring tides, m/s',
      rule: { x: TIDAL.ratedSpeed, label: 'peak reaches the 1 MW rating' },
      marks: SITE_KEYS.map((k) => ({ x: SITES[k].current, label: SITES[k].short, on: k === input.site })),
      read: (i) => [`${int(CURVE.ys[i])} MWh a year`, `where springs peak at ${CURVE.xs[i].toFixed(2)} m/s: ${share(CURVE.cf[i])} of its rating`],
      label:
        'Line chart: yearly electricity from one rotor rises steeply with the peak speed of the current, from almost nothing at 1 metre per second to about ' +
        `${int(CURVE.ys[CURVE.ys.length - 1])} megawatt-hours at 4. Use the left and right arrow keys to read values.`,
    },
    tips,
  )
  const picks = [0, 10, 20, 30, 40, 50, 60]
  mount(host, [svg], {
    summary: 'Show the numbers',
    head: ['Peak speed, m/s', 'MWh a year', 'Share of rating'],
    rows: picks.map((i) => ({ cells: [CURVE.xs[i].toFixed(1), int(CURVE.ys[i]), share(CURVE.cf[i])] })),
  })
}

// ------------------------------------------------------------------ drawing

const FUND_CATS = [
  { key: 'foundation', label: 'Foundations and patrons' },
  { key: 'ngo', label: 'Partner NGOs and their donors' },
  { key: 'public', label: 'Public and international funds' },
  { key: 'sponsor', label: 'Equipment makers, in kind' },
  { key: 'crowd', label: 'Members and small donors' },
  { key: 'state', label: 'The donor state' },
]
const STAGE_NAMES = ['Stage 0, the paper ship', 'Stage 1, the barge', 'Stage 2, the half-scale ship', 'Stage 3, the carrier']
const CAPEX_GROUPS = [
  ['hull', 'The hull'],
  ['conversion', 'Cleaning and conversion'],
  ['farm', 'The farm'],
  ['energy', 'Rotors, solar, battery, mooring'],
  ['reserve', 'Contingency'],
]

function drawFixed(fig) {
  // Funding and the yearly budget describe the base plan, whatever the reader does elsewhere.
  const funding = fig('funding')
  if (funding) {
    const stacks = fundingStack(BASE)
    const rows = stacks.map((st, i) => {
      const [a, b] = STAGES[i].years
      return {
        label: STAGE_NAMES[i],
        note: `EUR ${money(st.total)} M, ${a === b ? a : `${a} to ${b}`}`,
        total: st.total,
        parts: Object.fromEntries(st.parts.map((p) => [p.key, p.v])),
      }
    })
    mount(funding, shareBars(rows, FUND_CATS, { money: (v) => `EUR ${money(v)} M` }), {
      summary: 'Show the amounts, EUR million',
      head: ['Source', 'Stage 0', 'Stage 1', 'Stage 2', 'Stage 3'],
      rows: [
        ...FUND_CATS.map((c) => ({ cells: [c.label, ...rows.map((r) => (r.parts[c.key] ? money(r.parts[c.key]) : '0'))] })),
        { total: true, cells: ['Total', ...rows.map((r) => money(r.total))] },
      ],
    })
  }
  const budget = fig('budget')
  if (budget) {
    const b = operatingBudget(BASE)
    mount(
      budget,
      segmentBar(
        b.parts.map((p) => ({ label: p.label, value: p.v, display: `EUR ${d1(p.v)} M` })),
        { label: 'How a year is paid for', total: b.cost },
      ),
    )
  }
}

export function initCalculators({ tips }) {
  const store = createStore()
  const writeControls = bindControls(store)
  const out = collectOuts()
  const fig = (name) => document.querySelector(`[data-fig="${name}"]`)
  const deckHost = fig('deck-split')
  const deckMap = deckHost ? buildDeckMap(deckHost) : null
  const resets = [...document.querySelectorAll('[data-reset]')]
  let curveKey = ''

  drawFixed(fig)

  function draw(r, input) {
    const site = r.site
    const b = r.balance
    const base = store.isBase()
    const settings =
      `${plural(input.rotors, 'rotor')}, ${plural(input.solarPlots, 'solar plot')}, ` +
      (input.ledCanopy ? `${int(input.ledCanopy)} m² of LED racks` : 'no LED racks') +
      (input.clearRoof ? ', solar glass on the greenhouses' : '')
    const over = r.payload.over > 0 ? ` She would be ${int(r.payload.over)} t over her weight limit: something else would have to come off.` : ''
    writeControls(input)

    // ---- solar
    const veg = line(r.food, 'veg')
    const sun = r.supply.solar // the modules, plus the glass roofs when they are fitted
    const sunCover = sun / r.demand.total
    out('solarPlotsText', `${input.solarPlots} of ${PLOT_COUNT}`)
    out('modules', int(r.solar.modules))
    out('kwp', `${int(r.solar.kwp)} kWp`)
    out('solarMwh', `${int(sun)} MWh`, 'a year')
    out('glassMwh', input.clearRoof ? `${int(r.clear.mwh)} MWh` : 'Not fitted', input.clearRoof ? 'a year' : null)
    out('vegT', `${int(veg.tonnes)} t`, 'a year')
    deckMap?.(r, input)
    const cover = fig('solar-cover')
    if (cover) {
      const ghMwh = line(r.demand, 'veg').mwh
      mount(cover, [
        h('p', { class: 'meters-title', text: 'What her solar covers in a year' }),
        meterList([
          { label: 'All the electricity she uses', ratio: sunCover, note: `${int(sun)} of ${int(r.demand.total)} MWh` },
          { label: 'The deck greenhouses alone', ratio: ghMwh > 0 ? sun / ghMwh : NaN, note: ghMwh > 0 ? `${int(sun)} MWh made, ${int(ghMwh)} needed` : 'No greenhouse left' },
          { label: 'The watermaker alone', ratio: sun / r.water.mwh, note: `${int(sun)} MWh made, ${int(r.water.mwh)} needed` },
        ]),
      ])
    }
    let solarText =
      input.solarPlots === PLOT_COUNT
        ? `Every plot under panels: ${int(r.solar.modules)} modules cover ${share(sunCover)} of what she uses, and the deck grows nothing. Sun alone would take ${int(r.panels.forShip)} modules.`
        : `To run on sun alone here she would need ${int(r.panels.forShip)} modules: ${d1(r.panels.decksNeeded)} flight decks. Her solar covers ${share(sunCover)} of what she uses.`
    if (input.clearRoof && r.deck.greenhouse > 0) {
      const plain = compute({ ...input, clearRoof: false })
      const lostT = line(plain.food, 'veg').tonnes - veg.tonnes
      solarText += ` Solar glass on ${int(r.clear.area)} m² of greenhouse roof adds ${int(r.clear.mwh)} MWh a year, costs EUR ${d1(r.clear.cost)} million more than plain covers and takes ${int(lostT)} t off the vegetable harvest.`
    }
    out('solarVerdict', solarText + over)

    // ---- tide
    out('rotorsText', `${input.rotors} of 8`)
    out('peakSpeed', `${d1(site.current)} m/s`)
    out('rotorKw', `${int(r.tidal.kwAtPeak)} kW`)
    out('tidalMwh', `${int(r.tidal.mwh)} MWh`, 'a year')
    out('seaCover', share(b.selfSupplyAtSea), null, b.selfSupplyAtSea < 0.995)
    out('thrust', `${d1(r.tidal.thrustMn)} MN`)
    out('rotorUpkeep', `EUR ${d1(line(r.opex, 'tidal').v)} M`, 'a year')
    const curveHost = fig('tide-curve')
    if (curveHost) {
      const key = `${input.site}|${Math.round(curveHost.clientWidth)}`
      if (key !== curveKey) {
        curveKey = key
        tideCurve(curveHost, input, tips)
      }
    }
    const n = COUNT_WORDS[input.rotors]
    let tideText
    if (input.rotors === 0) tideText = `With no rotors she is a ship on generators: ${int(b.gensetMwh)} MWh a year of fuel-made electricity on station.`
    else if (b.gensetMwh > 1) {
      tideText =
        `${n} rotors cover ${share(b.selfSupplyAtSea)} of her needs on station here. Around neap tides the generators run, about ${d1(b.gensetDays)} days in every fortnight: ${int(b.gensetMwh)} MWh a year.` +
        (b.surplusMwh > 1 ? ` Around springs she has ${int(b.surplusMwh)} MWh to spare and the shore takes ${int(b.exportMwh)}.` : '')
    } else tideText = `${n} rotors make ${int(r.tidal.mwh)} MWh a year here, more than she needs on station on every tide. The shore takes ${int(b.exportMwh)} MWh by cable and ${int(b.spilledMwh)} MWh is spilled.`
    if (input.rotors > 4) tideText += ' Beyond four, each new pair works behind one already fitted and we count no loss for that: read this as a ceiling.'
    out('tideVerdict', tideText + over)

    // ---- LED racks
    const greens = line(r.food, 'greens')
    const ledMwh = line(r.demand, 'greens').mwh
    out('ledText', `${int(input.ledCanopy)} m²`)
    out('greensT', `${int(greens.tonnes)} t`, 'a year')
    out('ledMwh', `${int(ledMwh)} MWh`, 'a year')
    out('ledShare', share(ledMwh / r.demand.total))
    out('ledSales', `EUR ${d2(greens.revenue)} M`, 'a year')
    out('crew', int(r.crew))
    out('gap', `EUR ${d1(r.gap)} M`)
    let farm
    if (input.ledCanopy === 0) farm = 'No racks: this is the plan. Slide to see what lit shelves of salad would add and cost.'
    else {
      const ref = compute({ ...input, ledCanopy: 0 })
      const dGap = r.gap - ref.gap
      farm =
        `${int(input.ledCanopy)} m² of racks grow ${int(greens.tonnes)} t of greens a year and ` +
        (dGap >= 0 ? `add EUR ${d2(dGap)} million a year to the gap.` : `take EUR ${d2(-dGap)} million a year off the gap.`) +
        (b.lightSea < 0.995 ? ` On weak tides the lamps dim: on station the crop gets ${share(b.lightSea)} of full light.` : '') +
        ` The generators make ${int(Math.max(0, b.gensetMwh - ref.balance.gensetMwh))} MWh more.`
    }
    out('farmVerdict', farm + over)

    // ---- the energy budget
    out('settingsLine', `${settings}, ${site.short}. ${base ? 'This is the base case.' : 'Your settings, not the base case.'}`)
    out('demandTotal', `${int(r.demand.total)} MWh`, 'a year')
    out('supplyTotal', `${int(r.supply.total)} MWh`, 'a year')
    out('shoreMwh', `${int(b.shoreMwh)} MWh`)
    out('gensetMwh', `${int(b.gensetMwh)} MWh`, null, b.gensetMwh > 1)
    const selfHost = fig('self-supply')
    if (selfHost) {
      mount(selfHost, [
        meterList([
          { label: 'On station, eight months', ratio: b.selfSupplyAtSea, note: `${int(b.demandSea * b.selfSupplyAtSea)} of ${int(b.demandSea)} MWh` },
          { label: 'In port, four months', ratio: b.supplyPort / b.demandPort, note: `${int(b.supplyPort)} of ${int(b.demandPort)} MWh` },
          { label: 'Over the whole year', ratio: b.selfSupply, note: 'Tidal and solar electricity she uses herself' },
          { label: 'Her surplus that finds a buyer', ratio: b.surplusMwh > 1 ? b.exportMwh / b.surplusMwh : NaN, note: b.surplusMwh > 1 ? `${int(b.exportMwh)} of ${int(b.surplusMwh)} MWh` : 'No surplus' },
        ]),
      ])
    }
    const demandHost = fig('demand')
    if (demandHost) {
      const rows = [...r.demand.lines]
        .sort((x, y) => y.mwh - x.mwh)
        .filter((l) => l.mwh > 0.5)
        .map((l) => ({ label: l.label, value: l.mwh, display: int(l.mwh), tipValue: `${int(l.mwh)} MWh a year`, tip: `${share(l.mwh / r.demand.total)} of what she uses` }))
      mount(demandHost, [rankedBars(rows)])
    }
    out(
      'balanceVerdict',
      (b.gensetMwh > 1
        ? `On station the generators make ${int(b.gensetMwh)} MWh a year, around the neap tides. Around springs she has ${int(b.surplusMwh)} MWh to spare. `
        : `On station she makes ${int(b.surplusMwh)} MWh more than she uses and the generators stay off. `) + `In port she buys ${int(b.shoreMwh)} MWh from the quay.`,
    )
    out('loadKw', `${int(b.loadKw)} kW`)
    out('neapKw', `${int(b.neapKw)} kW`)
    out('springKw', `${int(b.springKw)} kW`)
    out('gensetDays', `${d1(b.gensetDays)} days`, 'in every 15')

    // ---- what one MWh earns
    out('siteName', site.short)
    const valueHost = fig('mwh-value')
    if (valueHost) {
      const rows = [...valueOfMwh(input.site)]
        .sort((x, y) => y.eur - x.eur)
        .map((v) => ({
          label: v.label,
          value: v.eur,
          display: int(v.eur),
          tipValue: `EUR ${int(v.eur)}`,
          tip: v.key === 'power' ? 'from one MWh sold as it is' : `from one MWh turned into ${v.label.toLowerCase()}`,
          tone: v.key === 'power' ? 'mute' : null,
        }))
      mount(valueHost, [rankedBars(rows)])
    }

    // ---- the three seas
    out('settingsShort', `${settings}.`)
    const seas = fig('theatres')?.tBodies[0]
    if (seas) {
      seas.replaceChildren(
        ...SITE_KEYS.map((k) => {
          const x = k === input.site ? r : compute({ ...input, site: k })
          const cells = [`${d1(x.site.current)} m/s`, int(x.site.sunYield), share(x.balance.selfSupplyAtSea), d1(x.revenue.total), pct(x.coverage)]
          return h('tr', { class: k === input.site ? 'on' : null }, h('th', { scope: 'row', text: x.site.short }), cells.map((c) => h('td', { class: 'num', text: c })))
        }),
      )
    }

    // ---- the money
    const note = base ? '' : `Shown for your settings: ${settings}, ${site.short}.`
    out('settingsNote', note)
    for (const btn of resets) {
      // a button that hides itself must not take the keyboard focus with it
      if (base && btn === document.activeElement) {
        const near = btn.closest('.calc, figure')
        const next = near?.querySelector('input, select, summary') ?? near
        if (next === near && near) near.tabIndex = -1
        next?.focus({ preventScroll: true })
      }
      btn.hidden = base
    }
    out('capexTotal', int(r.capex.total))
    const capexHost = fig('capex')
    if (capexHost) {
      const parts = CAPEX_GROUPS.map(([k, label]) => ({ label, value: r.capex.byGroup[k], display: `EUR ${money(r.capex.byGroup[k])} M` }))
      mount(
        capexHost,
        [...segmentBar(parts, { label: 'Build cost by part', total: r.capex.total }), h('p', { class: 'note', text: `The honest range is EUR ${int(r.capex.lo)} to ${int(r.capex.hi)} million.` })],
        {
          summary: 'Show every line, EUR million',
          head: ['Line', 'Base', 'Range'],
          rows: [
            ...r.capex.lines.map((l) => ({ cells: [l.label, d1(l.v), `${d1(l.lo)} to ${d1(l.hi)}`] })),
            { total: true, cells: ['Total', d1(r.capex.total), `${int(r.capex.lo)} to ${int(r.capex.hi)}`] },
          ],
        },
      )
    }
    const opex = fig('opex')?.tBodies[0]
    if (opex) {
      const top = Math.max(...r.opex.lines.map((l) => l.v))
      opex.replaceChildren(
        ...[...r.opex.lines]
          .sort((x, y) => y.v - x.v)
          .map((l) =>
          h(
            'tr',
            {},
            h('th', { scope: 'row', text: l.label }),
            h('td', { class: 'num', text: d2(l.v) }),
            h('td', { class: 'num small', text: `${d1(l.lo)} to ${d1(l.hi)}` }),
            h('td', { class: 'bar', 'aria-hidden': 'true' }, h('i', { style: { width: `${((l.v / top) * 100).toFixed(1)}%` } })),
          ),
        ),
        h(
          'tr',
          { class: 'total' },
          h('th', { scope: 'row', text: 'Total' }),
          h('td', { class: 'num', text: d2(r.opex.total) }),
          h('td', { class: 'num small', text: `${d1(r.opex.lo)} to ${d1(r.opex.hi)}` }),
          h('td', { class: 'bar' }),
        ),
      )
    }
    out('coverage', pct(r.coverage))
    const coverHost = fig('coverage')
    if (coverHost) {
      const rev = r.revenue
      const parts = [
        ['Food', rev.food],
        ['Visitors', rev.visitors],
        ['Electricity', rev.power],
        ['Fresh water', rev.water],
      ].sort((x, y) => y[1] - x[1])
      const rows = [
        { label: 'Running cost', value: r.opex.total, display: d1(r.opex.total), tipValue: `EUR ${d1(r.opex.total)} million a year`, tip: 'What she costs to run', tone: 'mute' },
        { label: 'All sales', value: rev.total, display: d1(rev.total), tipValue: `EUR ${d1(rev.total)} million a year`, tip: `${pct(r.coverage)} of the running cost` },
        ...parts.map(([label, v]) => ({ label, value: v, display: d2(v), tipValue: `EUR ${d2(v)} million a year`, tip: `${share(v / rev.total)} of sales`, sub: true })),
      ]
      mount(coverHost, [rankedBars(rows, { max: r.opex.total })])
    }
  }

  store.subscribe(draw)
  // The line chart is drawn at its own pixel width, so it follows the column.
  const curveHost = fig('tide-curve')
  if (curveHost && 'ResizeObserver' in window) new ResizeObserver(() => draw(store.result, store.input)).observe(curveHost)
  return store
}
