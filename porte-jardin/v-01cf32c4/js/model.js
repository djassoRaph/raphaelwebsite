// The numbers behind the plan. One source for the calculators, the charts and the figures quoted in the text.
// Pure functions, no DOM and no three.js. Money is in EUR; dollar sources are converted at FX.
//
// Every value marked ESTIMATE is a planning judgement, not a quote. The research notes behind them are listed
// in the Sources chapter of the page.

import { deckSplit, deckPlots, solarCount, zoneBox, DECK } from './scene/layout.js'

export const FX = 1.1 // USD per EUR, planning rate
const usd = (millions) => millions / FX

// ------------------------------------------------------------------ fixed assumptions

export const SOLAR = {
  moduleKw: 0.62, // one 620 W module
  moduleArea: 2.7, // m2
  moduleMass: 33, // kg
  plotCover: 0.85, // share of a solar plot actually under modules (east-west tents at 10 degrees, service aisles)
  capexPerKwp: 1600, // EUR installed, marine grade
}

export const TIDAL = {
  ratedMw: 1.0, // per rotor
  ratedSpeed: 2.5, // m/s at which a rotor reaches its rating
  diameter: 20, // m
  cp: 0.4, // share of the flow's power a rotor takes
  cutIn: 0.8, // m/s
  neapRatio: 0.55, // neap-tide peak speed as a share of the spring-tide peak
  fieldFactor: 0.75, // a real strait against a clean sine tide: shear, slack, turbulence, misalignment (calibrated on MeyGen)
  availability: 0.8, // share of the season a rotor is in the water and working (the pass mark of gate 2)
  thrustMn: 0.8, // MN on the mooring per rotor at rated speed
  capexPerMw: 7.5, // EUR M per MW installed (published range 6 to 9)
  omPerMwYear: 0.41, // EUR M per MW per year (GBP 350k, seabed-mounted benchmark)
}

export const SHIP = {
  seaShare: 0.67, // share of the year moored on station (8 months)
  coreCrew: 75, // mariners, engineers, growers and plant operators, before any LED racks' own hands
  baseLoadKw: 300, // crew of 80, pumps, galley, ventilation, navigation
  servicesShare: 0.12, // cold store, packing and general services, as a share of farm electricity
  gensetCost: 0.3, // EUR per kWh from the HVO back-up sets at sea
  shoreCost: 0.15, // EUR per kWh bought at the quay
  payloadT: 8000, // deadweight the hull can carry after conversion (6,000 to 10,000 t, ESTIMATE until a survey)
  batteryMwh: 10, // carries the ship across slack water, four times a day
  springNeapDays: 14.77, // one cycle from spring tides to the next
}

export const FARM = {
  ghNetShare: 0.8, // cropped share of a deck greenhouse plot
  ghYield: 42, // kg per m2 net per year, mixed tomato, cucumber, pepper, strawberry, lettuce
  ledYield: 60, // kg per m2 of canopy per year
  ledKwhPerKg: 16.5, // measured farms: 14 to 19
  ledFloor: 0.4, // the least light the racks get when the tide is weak, as a share of full light (ESTIMATE, untested)
  ledMaxCanopy: 7500, // what the hangar racks can hold (2,996 m2 floor, half under racks, 5 tiers)
  microT: 20, // microgreens and sprouts from the nursery, t per year
  microKwh: 60, // MWh per year
  mushroomBed: 3000, // m2 of bed (1,500 m2 of floor, 4 tiers)
  mushroomYield: 200, // kg per m2 of bed per year
  mushroomKwhPerKg: 1.0,
  compostPerKg: 2.7, // kg of compost loaded per kg of mushrooms
  casingPerCompost: 0.54, // t of casing soil per t of compost
  fishVolume: 4000, // m3 of tanks in the hold
  fishYield: 36, // kg per m3 per year (the one ship that reports its harvest)
  fishKwhPerKg: 8.8,
  fishFcr: 1.5, // kg of feed per kg of fish
  insectsKwh: 50, // MWh per year for the insect and compost loop
  desalKwhPerM3: 3.5, // whole plant; installed plants run 3.2 to 4.5
  desalInstalled: 1000, // m3 per day of reverse-osmosis capacity fitted
  vegRationKg: 146, // WHO: 400 g of fruit and vegetables a day
  postHarvestLoss: 0.15, // harvested but never sold: trimmed, spoiled, unsold (ESTIMATE)
  freshStoreT: 600, // fresh water kept aboard, two days of sales
  // What each kilogram costs in seed, substrate, feed, compost and packaging, EUR (ESTIMATE)
  inputCost: { veg: 0.35, greens: 0.5, micro: 3.0, mushrooms: 0.55, fish: 2.2 },
  coldChainFixed: 0.25, // EUR M a year: reefer boxes, ice, quay handling
  visitorCostShare: 0.5, // of every ticket, what guides, safety and ticketing cost (ESTIMATE)
  ledCanopyPerHand: 500, // m2 of LED canopy one more grower looks after
}

/**
 * See-through solar on the greenhouse roofs: an option, off in the plan. Figures from research/checked/clearpv.md.
 */
export const CLEAR = {
  roofShare: 0.9, // roof area per m2 of greenhouse plot
  wPerM2: 30, // rated watts per m2 of glazing: the one solar greenhouse glass with field data gave 30 to 33
  lightLoss: 0.25, // light kept from the crop: that glass passes about 60 to 70 %, a plain cover about 90 %
  extraCostPerM2: 320, // EUR per m2 above a plain cover (a 2021 trade article: USD 300 to 400 per m2 for the windows)
  extraKgPerM2: 20, // glazed units against a light plastic cover (ESTIMATE)
}

/** Three theatres. Prices and volumes are planning ESTIMATES anchored on the research notes. */
export const SITES = {
  brittany: {
    key: 'brittany',
    name: 'Fromveur strait, Brittany',
    short: 'Brittany',
    line: 'Strong tide, weak sun, cold water. Close to yards, funders and inspectors. The place to prove her.',
    current: 3.0, // peak spring-tide speed at the mooring, m/s
    sunYield: 845, // kWh per kWp per year: modules laid near-flat, 15 % lost to shade, salt and motion
    portSunShare: 0.18, // share of the year's sun that falls in the four months in port, November to February
    ghKwhPerM2: 110, // greenhouse electricity per m2 of plot per year
    coolingFactor: 1.0, // electricity of lit rooms against a farm on land
    yieldPerLight: 0.8, // harvest lost per unit of light lost: light is what limits a crop this far north (0.7 to 1)
    prices: { greens: 3.0, veg: 2.0, micro: 20, mushrooms: 2.5, fish: 8.0, water: 2.0, power: 0.11 },
    waterDemand: 300, // m3 per day a buyer exists for
    exportKw: 250, // the most the island grid takes at once from the tidal turbine already there
    powerDemand: 500, // MWh per year: what the island's own plan expected from that turbine
    crewCost: [0.0557, 0.0864, 0.105], // EUR M a year per person aboard: open-registry pay, French-waters pay, high
    tow: [2, 8, 26], // USD M: a short tow from a European donor, our base, a tow round Africa
    visitors: 30000,
    ticket: 12,
  },
  indonesia: {
    key: 'indonesia',
    name: 'Pantar strait, eastern Indonesia',
    short: 'Indonesia',
    line: 'Islands on diesel power, short of water and of vegetables, with fast straits between them.',
    current: 2.5, // a review cites more than 2.9 m/s from an older model; we plan lower until it is surveyed
    sunYield: 1400,
    portSunShare: 1 / 3, // no dark season: the sun is spread evenly
    ghKwhPerM2: 270, // a sealed, cooled house in hot humid air
    coolingFactor: 1.15,
    yieldPerLight: 0.3, // under strong sun shade costs much less (one desert trial: 37 % less light, 11 % less tomato)
    prices: { greens: 1.5, veg: 1.0, micro: 8, mushrooms: 1.8, fish: 3.0, water: 1.6, power: 0.18 }, // power: below the utility's diesel cost
    waterDemand: 1000,
    exportKw: 1000,
    powerDemand: 3000,
    crewCost: [0.03, 0.045, 0.0557], // a national flag and crew, with a few specialists from abroad
    tow: [2, 8, 20],
    visitors: 10000,
    ticket: 3,
  },
  tropics: {
    key: 'tropics',
    name: 'Mayotte and the Maldives',
    short: 'Indian Ocean',
    line: 'Islands short of fresh water and fresh food, under the best sun. We count on almost no current there.',
    current: 1.0,
    sunYield: 1420,
    portSunShare: 1 / 3,
    ghKwhPerM2: 270,
    coolingFactor: 1.15,
    yieldPerLight: 0.3,
    prices: { greens: 4.5, veg: 2.8, micro: 22, mushrooms: 3.5, fish: 6.0, water: 2.2, power: 0.13 },
    waterDemand: 1000,
    exportKw: 1000,
    powerDemand: 3000,
    crewCost: [0.0375, 0.0557, 0.0864],
    tow: [3, 8, 16],
    visitors: 30000,
    ticket: 10,
  },
}

export const DEFAULT_INPUT = { site: 'brittany', rotors: 4, solarPlots: 8, ledCanopy: 0, clearRoof: false }
export const PLOT_COUNT = deckPlots().length

// ------------------------------------------------------------------ energy

const profileCache = new Map()
/**
 * The tide over one spring-neap cycle, in equal steps of time. Each entry is the share of its rating a rotor
 * averages over one tide at that point of the cycle. The current swings as a sine twice a day and its peak
 * swells and fades between springs and neaps. One tide is the unit of account because the battery carries the
 * ship across slack water, but not across a neap week.
 */
export function tideProfile(peakSpring) {
  const key = Math.round(peakSpring * 100)
  if (profileCache.has(key)) return profileCache.get(key)
  const mean = (1 + TIDAL.neapRatio) / 2
  const swing = (1 - TIDAL.neapRatio) / 2
  const N = 96
  const profile = []
  for (let i = 0; i < N; i++) {
    const peak = peakSpring * (mean + swing * Math.cos((2 * Math.PI * (i + 0.5)) / N))
    let sum = 0
    for (let j = 0; j < N; j++) {
      const v = peak * Math.abs(Math.sin((Math.PI * (j + 0.5)) / N))
      if (v >= TIDAL.cutIn) sum += Math.min(1, Math.pow(v / TIDAL.ratedSpeed, 3))
    }
    profile.push(sum / N)
  }
  profileCache.set(key, profile)
  return profile
}

/** Share of its rating a rotor delivers over a whole cycle of tides, for a given spring-tide peak speed. */
export function tidalCapacityFactor(peakSpring) {
  const p = tideProfile(peakSpring)
  return p.reduce((sum, x) => sum + x, 0) / p.length
}

/** Power of one rotor in kW at a steady flow speed (before the rating caps it). */
export function rotorKw(speed) {
  const area = (Math.PI * TIDAL.diameter * TIDAL.diameter) / 4
  return Math.min(TIDAL.ratedMw * 1000, (0.5 * 1025 * area * Math.pow(speed, 3) * TIDAL.cp) / 1000)
}

function solarFor(plots, site) {
  const split = deckSplit(plots / PLOT_COUNT)
  const moduleArea = split.solar * SOLAR.plotCover + split.spine
  const modules = Math.floor(moduleArea / SOLAR.moduleArea)
  const kwp = modules * SOLAR.moduleKw
  return { split, modules, kwp, mwh: (kwp * site.sunYield) / 1000 }
}

// ------------------------------------------------------------------ the whole ship

/**
 * Run the plan for one set of choices.
 * input: { site: key of SITES, rotors: 0..8, solarPlots: 0..26, ledCanopy: m2 of LED canopy 0..7500,
 *          clearRoof: true to glaze the greenhouse roofs with see-through solar }
 */
export function compute(input = {}) {
  const inp = { ...DEFAULT_INPUT, ...input }
  const site = SITES[inp.site] || SITES.brittany
  const P = site.prices
  const rotors = Math.max(0, Math.min(8, Math.round(inp.rotors / 2) * 2))
  const solarPlots = Math.max(0, Math.min(PLOT_COUNT, Math.round(inp.solarPlots)))
  const ledCanopy = Math.max(0, Math.min(FARM.ledMaxCanopy, inp.ledCanopy))
  const clearRoof = Boolean(inp.clearRoof)
  const sea = SHIP.seaShare
  const port = 1 - sea

  // --- supply
  const sol = solarFor(solarPlots, site)
  const solMax = solarFor(PLOT_COUNT, site)
  const cfTide = tidalCapacityFactor(site.current)
  const cfOnStation = cfTide * TIDAL.fieldFactor * TIDAL.availability
  const cfNet = cfOnStation * sea
  const tidalMwh = rotors * TIDAL.ratedMw * 8760 * cfNet
  // see-through solar on the greenhouse roofs: always worked out, counted only when switched on
  const clearArea = sol.split.greenhouse * CLEAR.roofShare
  const clearKwp = (clearArea * CLEAR.wPerM2) / 1000
  const clear = {
    on: clearRoof,
    area: clearArea,
    kwp: clearKwp,
    mwh: (clearKwp * site.sunYield) / 1000,
    cost: (clearArea * CLEAR.extraCostPerM2) / 1e6, // EUR M
    weightT: (clearArea * CLEAR.extraKgPerM2) / 1000,
    lightLoss: CLEAR.lightLoss,
    yieldLoss: CLEAR.lightLoss * site.yieldPerLight,
  }
  const solarMwh = sol.mwh + (clearRoof ? clear.mwh : 0)
  const supply = { tidal: tidalMwh, solar: solarMwh, panels: sol.mwh, clear: clearRoof ? clear.mwh : 0, total: tidalMwh + solarMwh }

  // --- food. The LED racks are counted at full light here and corrected after the balance.
  const ghNet = sol.split.greenhouse * FARM.ghNetShare
  const food = [
    { key: 'veg', label: 'Deck greenhouse vegetables', tonnes: (ghNet * FARM.ghYield * (clearRoof ? 1 - clear.yieldLoss : 1)) / 1000, price: P.veg },
    { key: 'greens', label: 'Leafy greens under LEDs', tonnes: (ledCanopy * FARM.ledYield) / 1000, price: P.greens },
    { key: 'micro', label: 'Microgreens and seedlings', tonnes: FARM.microT, price: P.micro },
    { key: 'mushrooms', label: 'Mushrooms', tonnes: (FARM.mushroomBed * FARM.mushroomYield) / 1000, price: P.mushrooms },
    { key: 'fish', label: 'Fish', tonnes: (FARM.fishVolume * FARM.fishYield) / 1000, price: P.fish },
  ]

  // --- water (made at sea only: no watermaking in harbour water)
  const waterDay = Math.min(FARM.desalInstalled, site.waterDemand)
  const waterYear = waterDay * 365 * sea
  const waterRevenue = (waterYear * P.water) / 1e6
  const waterMwh = (waterYear * FARM.desalKwhPerM3) / 1000

  // --- demand, MWh per year
  const ledFull = food[1].tonnes * FARM.ledKwhPerKg * site.coolingFactor // the racks at full light all year
  const farmLines = [
    { key: 'veg', label: 'Deck greenhouses', mwh: (sol.split.greenhouse * site.ghKwhPerM2) / 1000 },
    { key: 'greens', label: 'LED farm', mwh: ledFull },
    { key: 'micro', label: 'Nursery', mwh: FARM.microKwh },
    { key: 'mushrooms', label: 'Mushroom rooms', mwh: food[3].tonnes * FARM.mushroomKwhPerKg },
    { key: 'fish', label: 'Fish tanks', mwh: food[4].tonnes * FARM.fishKwhPerKg },
    { key: 'insects', label: 'Insect and compost loop', mwh: FARM.insectsKwh },
  ]
  const shipMwh = (SHIP.baseLoadKw * 8760) / 1000
  const servicesMwh = farmLines.reduce((sum, l) => sum + l.mwh, 0) * SHIP.servicesShare // sized for the farm at full light
  const steady = shipMwh + servicesMwh + farmLines.reduce((sum, l) => sum + l.mwh, 0) - ledFull // runs all year whatever the tide

  // --- balance. In port the ship is a customer of the quay. On station it is worked out tide by tide: a neap
  // tide gives a fraction of a spring tide, and no battery she can carry bridges a neap week. So the LED racks
  // follow the tide: full light when the rotors can give it, dimmed to FARM.ledFloor when they cannot.
  const hoursSea = 8760 * sea
  const solarSea = supply.solar * (1 - site.portSunShare)
  const solarPort = supply.solar * site.portSunShare
  const sunKw = (solarSea * 1000) / hoursSea
  const ledKw = (ledFull * 1000) / 8760 // the racks at full light
  const ledFlexKw = ledKw * (1 - FARM.ledFloor) // the part of it that can be dimmed away
  const firmKw = ((steady + waterMwh / sea) * 1000) / 8760 + ledKw * FARM.ledFloor // what must run on station
  const tideKw = (cf) => rotors * TIDAL.ratedMw * 1000 * cf * TIDAL.fieldFactor * TIDAL.availability
  const profile = tideProfile(site.current)
  const stepHours = hoursSea / profile.length
  let gensetMwh = 0
  let surplusMwh = 0
  let sellable = 0
  let ledFlexMwh = 0
  let gensetSteps = 0
  let dimSteps = 0
  for (const cf of profile) {
    const spare = tideKw(cf) + sunKw - firmKw // kW, averaged over one tide
    if (spare < 0) {
      gensetMwh += (-spare * stepHours) / 1000
      gensetSteps++
    }
    const lamps = Math.max(0, Math.min(spare, ledFlexKw))
    if (lamps < ledFlexKw - 1e-9) dimSteps++
    ledFlexMwh += (lamps * stepHours) / 1000
    const left = Math.max(0, spare - lamps)
    surplusMwh += (left * stepHours) / 1000
    sellable += (Math.min(left, site.exportKw) * stepHours) / 1000
  }
  const lightSea = ledFlexKw > 0 ? FARM.ledFloor + ((1 - FARM.ledFloor) * ledFlexMwh * 1000) / (ledFlexKw * hoursSea) : 1
  const ledYearShare = port + sea * lightSea // share of a full year's light the racks get
  food[1].tonnes *= ledYearShare
  farmLines[1].mwh = ledFull * ledYearShare
  for (const f of food) {
    f.sold = f.tonnes * (1 - FARM.postHarvestLoss) // tonnes that reach a buyer
    f.revenue = (f.sold * 1000 * f.price) / 1e6 // EUR M
  }
  const foodT = food.reduce((sum, f) => sum + f.tonnes, 0)
  const soldT = food.reduce((sum, f) => sum + f.sold, 0)
  const foodRevenue = food.reduce((sum, f) => sum + f.revenue, 0)
  const vegT = food[0].tonnes + food[1].tonnes + food[2].tonnes
  const vegRationPeople = (vegT * 1000 * (1 - FARM.postHarvestLoss)) / FARM.vegRationKg
  const farmMwh = farmLines.reduce((sum, l) => sum + l.mwh, 0)
  const demandLines = [
    { key: 'ship', label: 'The ship itself', mwh: shipMwh },
    ...farmLines,
    { key: 'services', label: 'Cold store and packing', mwh: servicesMwh },
    { key: 'water', label: 'Watermaker', mwh: waterMwh },
  ]
  const demandTotal = demandLines.reduce((sum, l) => sum + l.mwh, 0)
  const demandSea = steady * sea + ledFull * sea * lightSea + waterMwh
  const demandPort = (steady + ledFull) * port
  const supplySea = supply.tidal + solarSea
  const supplyPort = solarPort
  const exportMwh = Math.min(sellable, site.powerDemand)
  const shoreMwh = Math.max(0, demandPort - supplyPort)
  const ownMwh = demandTotal - gensetMwh - shoreMwh
  const balance = {
    demandSea,
    supplySea,
    demandPort,
    supplyPort,
    solarSea,
    solarPort,
    loadKw: (demandSea * 1000) / hoursSea, // what she draws on station, averaged over the season
    firmKw, // what must run whatever the tide
    sunKw,
    springKw: tideKw(Math.max(...profile)), // rotor output averaged over the strongest tide
    neapKw: tideKw(Math.min(...profile)), // and over the weakest
    lightSea, // share of full light the LED racks get on station
    dimDays: (dimSteps / profile.length) * SHIP.springNeapDays, // days in each spring-neap cycle with the racks dimmed
    gensetDays: (gensetSteps / profile.length) * SHIP.springNeapDays, // and with the generators running
    gensetMwh,
    surplusMwh,
    exportMwh,
    spilledMwh: surplusMwh - exportMwh,
    shoreMwh,
    selfSupply: demandTotal > 0 ? ownMwh / demandTotal : 1,
    selfSupplyAtSea: demandSea > 0 ? 1 - gensetMwh / demandSea : 1,
  }
  const powerRevenue = (exportMwh * 1000 * P.power) / 1e6

  // --- "how many panels": modules needed to carry each load on sun alone
  const perModule = (SOLAR.moduleKw * site.sunYield) / 1000 // MWh per module per year
  const panels = {
    perModuleMwh: perModule,
    fitted: sol.modules,
    fittedKwp: sol.kwp,
    wholeDeck: solMax.modules,
    wholeDeckKwp: solMax.kwp,
    wholeDeckMwh: solMax.mwh,
    forLed: Math.ceil(demandLines[2].mwh / perModule),
    forWater: Math.ceil(waterMwh / perModule),
    forShip: Math.ceil(demandTotal / perModule),
    decksNeeded: solMax.mwh > 0 ? demandTotal / solMax.mwh : Infinity,
    deckShare: demandTotal > 0 ? solMax.mwh / demandTotal : 0,
  }

  // --- visitors
  const visitorsRevenue = (site.visitors * site.ticket) / 1e6

  const revenue = {
    food: foodRevenue,
    water: waterRevenue,
    power: powerRevenue,
    visitors: visitorsRevenue,
    total: foodRevenue + waterRevenue + powerRevenue + visitorsRevenue,
  }

  // --- what it costs to build, EUR M. The hull is a gift: what is left is the handover.
  const farmV =
    (sol.split.greenhouse * 795 + ledCanopy * 1400 + FARM.mushroomBed * 500) / 1e6 +
    4.2 + // fish tanks and water treatment
    (FARM.desalInstalled * 2500) / FX / 1e6 +
    3.0 + // nursery, packing and cold store
    (clearRoof ? clear.cost : 0)
  const capexLines = [
    { key: 'hull', group: 'hull', label: 'Handover of a given hull: surveys, lawyers, the donor\u2019s conditions', v: usd(2) + 0.5, lo: usd(0.5), hi: usd(8) + usd(3) + 1 },
    // three separate estimates that happen to land on the same round base (research note 02)
    { key: 'hazmat', group: 'conversion', label: 'Asbestos, PCB and paint removal', v: usd(25), lo: usd(12), hi: usd(60) },
    { key: 'steel', group: 'conversion', label: 'Drydock, hull steel, coating', v: usd(25), lo: usd(11), hi: usd(60) },
    { key: 'strip', group: 'conversion', label: 'Strip-out and new structure', v: usd(25), lo: usd(10), hi: usd(60) },
    { key: 'power', group: 'conversion', label: 'Electric plant, pods, rotor sails, gensets', v: usd(35), lo: usd(14), hi: usd(100) },
    { key: 'systems', group: 'conversion', label: 'Civilian systems: fire, lifesaving, cabins, HVAC', v: usd(35), lo: usd(14), hi: usd(95) },
    { key: 'class', group: 'conversion', label: 'Engineering, class and flag', v: usd(17), lo: usd(8), hi: usd(45) },
    { key: 'tow', group: 'conversion', label: 'Tows: from the donor to the yard, then to station', v: usd(site.tow[1]), lo: usd(site.tow[0]), hi: usd(site.tow[2]) },
    { key: 'farm', group: 'farm', label: 'The farm: houses, beds, tanks, watermaker, cold store', v: farmV, lo: farmV * 0.5, hi: farmV * 2.3 },
    { key: 'solar', group: 'energy', label: 'Solar modules on deck', v: (sol.kwp * SOLAR.capexPerKwp) / 1e6, lo: (sol.kwp * 1200) / 1e6, hi: (sol.kwp * 2200) / 1e6 },
    { key: 'tidal', group: 'energy', label: 'Tidal rotors and folding legs', v: rotors * TIDAL.capexPerMw, lo: rotors * 6, hi: rotors * 9 },
    { key: 'mooring', group: 'energy', label: 'Mooring, shore cable and hose, one site', v: 40, lo: 20, hi: 90 },
    { key: 'battery', group: 'energy', label: `Battery, ${SHIP.batteryMwh} MWh, marine certified`, v: SHIP.batteryMwh * 0.3, lo: SHIP.batteryMwh * 0.15, hi: SHIP.batteryMwh * 0.45 },
  ]
  // Contingency. The one rebuild of a sister ship ran 2.4 times over, so the yard work carries half again.
  const sumOf = (group, k) => capexLines.filter((l) => l.group === group).reduce((s, l) => s + l[k], 0)
  const fitOf = (k) => sumOf('farm', k) + sumOf('energy', k)
  capexLines.push(
    { key: 'contYard', group: 'reserve', label: 'Contingency on the yard work, 50 %', v: sumOf('conversion', 'v') * 0.5, lo: sumOf('conversion', 'lo') * 0.15, hi: sumOf('conversion', 'hi') * 0.35 },
    { key: 'contFit', group: 'reserve', label: 'Contingency on farm and energy, 30 %', v: fitOf('v') * 0.3, lo: fitOf('lo') * 0.1, hi: fitOf('hi') * 0.3 },
  )
  const capex = {
    lines: capexLines,
    total: capexLines.reduce((s, l) => s + l.v, 0),
    lo: capexLines.reduce((s, l) => s + l.lo, 0),
    hi: capexLines.reduce((s, l) => s + l.hi, 0),
    byGroup: {},
    // the yard work with its own contingency, as chapter 2 tables it
    yard: { v: sumOf('conversion', 'v') * 1.5, lo: sumOf('conversion', 'lo') * 1.15, hi: sumOf('conversion', 'hi') * 1.35 },
  }
  for (const l of capexLines) capex.byGroup[l.group] = (capex.byGroup[l.group] || 0) + l.v

  // --- running cost, EUR M per year
  const crew = Math.round(SHIP.coreCrew + ledCanopy / FARM.ledCanopyPerHand)
  const inputs = food.reduce((s, f) => s + f.tonnes * 1000 * FARM.inputCost[f.key], 0) / 1e6 + FARM.coldChainFixed
  // Upkeep is 2.5 % a year of what is fitted (research note 09); the mooring has its own line. Insurance is hull
  // cover at 0.5 / 0.8 / 1.5 % of the build cost (the world's fleet averages 0.63 %) plus liability cover.
  const fitted = ['steel', 'strip', 'power', 'systems', 'farm', 'solar', 'battery'].reduce((sum, k) => sum + capexLines.find((l) => l.key === k).v, 0)
  const bought = (gensetMwh * 1000 * SHIP.gensetCost + shoreMwh * 1000 * SHIP.shoreCost) / 1e6
  const opexLines = [
    { key: 'crew', label: `Crew of ${crew} and their food`, v: site.crewCost[1] * crew, lo: site.crewCost[0] * crew, hi: site.crewCost[2] * crew },
    { key: 'maint', label: 'Maintenance and repair', v: fitted * 0.025, lo: fitted * 0.025 * (1.5 / 3.5), hi: fitted * 0.025 * (8 / 3.5) },
    { key: 'insurance', label: 'Insurance', v: capex.total * 0.008 + usd(0.5), lo: capex.total * 0.005 + usd(0.25), hi: capex.total * 0.015 + usd(0.8) },
    { key: 'dock', label: 'Drydock every 5 years, set aside yearly', v: usd(3.0), lo: usd(1.6), hi: usd(6.0) },
    { key: 'tidal', label: 'Rotor upkeep', v: rotors * TIDAL.omPerMwYear, lo: rotors * TIDAL.omPerMwYear * 0.5, hi: rotors * TIDAL.omPerMwYear * 1.3 },
    { key: 'office', label: 'Management, class, flag, shore office', v: usd(1.2), lo: usd(0.6), hi: usd(2.2) },
    { key: 'inputs', label: 'Seed, feed, compost, packaging, cold chain', v: inputs, lo: inputs * 0.45, hi: inputs * 2.1 },
    { key: 'stores', label: 'Ship stores and spares', v: usd(0.9), lo: usd(0.5), hi: usd(1.6) },
    { key: 'port', label: 'Port dues, pilots, tugs, berth', v: usd(0.8), lo: usd(0.35), hi: usd(2.0) },
    { key: 'marine', label: 'Mooring work, divers, cable and hose', v: usd(0.8), lo: usd(0.3), hi: usd(2.0) },
    { key: 'tender', label: 'Supply boat, chartered weekly in season', v: 0.5, lo: 0.25, hi: 1.0 },
    { key: 'energy', label: 'Quay electricity and generator fuel', v: 0.15 + bought, lo: 0.05 + bought * 0.8, hi: 0.4 + bought * 1.3 },
    { key: 'visitors', label: 'Receiving visitors: guides, safety, tickets', v: visitorsRevenue * FARM.visitorCostShare, lo: visitorsRevenue * 0.3, hi: visitorsRevenue * 0.9 },
  ]
  const sub = (k) => opexLines.reduce((s, l) => s + l[k], 0)
  opexLines.push({ key: 'contingency', label: 'Contingency, 10%', v: sub('v') * 0.1, lo: sub('lo') * 0.1, hi: sub('hi') * 0.1 })
  const opex = { lines: opexLines, total: sub('v'), lo: sub('lo'), hi: sub('hi') } // the contingency line is now part of the sum

  // --- weight carried, tonnes (the hull runs out of weight before it runs out of room)
  const compostT = food[3].tonnes * FARM.compostPerKg
  const weights = [
    { key: 'fish', label: 'Water in the fish tanks', t: FARM.fishVolume * 1.025 },
    { key: 'loop', label: 'Filters and pipework of the fish loop', t: 300 },
    { key: 'fresh', label: 'Fresh water in store', t: FARM.freshStoreT },
    { key: 'farm', label: 'Deck houses, racks, beds, growing media', t: sol.split.greenhouse * 0.15 + ledCanopy * 0.05 + FARM.mushroomBed * 0.16 + (clearRoof ? clear.weightT : 0) },
    { key: 'rotors', label: 'Rotors, legs and hinges', t: rotors * 190 },
    { key: 'sails', label: 'Rotor sails and their foundations', t: 160 },
    { key: 'solar', label: 'Solar modules and frames', t: (sol.modules * SOLAR.moduleMass * 1.6) / 1000 },
    { key: 'battery', label: 'Battery', t: 80 },
    { key: 'fuel', label: 'Generator fuel', t: 300 },
    { key: 'stores', label: 'Compost, feed and stores aboard', t: 450 },
  ]
  const payloadT = weights.reduce((s, w) => s + w.t, 0)
  const payload = { lines: weights, total: payloadT, limit: SHIP.payloadT, over: Math.max(0, payloadT - SHIP.payloadT) }

  return {
    input: { site: site.key, rotors, solarPlots, ledCanopy, clearRoof },
    site,
    crew,
    deck: sol.split,
    solar: sol,
    clear,
    tidal: { rotors, cfTide, cfInWater: cfTide * TIDAL.fieldFactor, cfOnStation, cfNet, mw: rotors * TIDAL.ratedMw, mwh: tidalMwh, kwAtPeak: rotorKw(site.current), thrustMn: rotors * TIDAL.thrustMn },
    supply,
    demand: { lines: demandLines, total: demandTotal, farm: farmMwh, averageKw: (demandTotal * 1000) / 8760 },
    balance,
    panels,
    food: { lines: food, tonnes: foodT, soldT, revenue: foodRevenue, vegT, vegRationPeople, compostT, casingT: compostT * FARM.casingPerCompost, feedT: food[4].tonnes * FARM.fishFcr },
    water: { perDay: waterDay, perYear: waterYear, revenue: waterRevenue, mwh: waterMwh },
    power: { exportMwh, revenue: powerRevenue },
    visitors: { n: site.visitors, ticket: site.ticket, revenue: visitorsRevenue, cost: visitorsRevenue * FARM.visitorCostShare },
    revenue,
    opex,
    capex,
    payload,
    coverage: revenue.total / opex.total,
    gap: opex.total - revenue.total,
  }
}

/** What one megawatt-hour brings in sales, depending on what the ship turns it into. EUR per MWh, before any cost. */
export function valueOfMwh(siteKey = 'brittany') {
  const s = SITES[siteKey]
  const P = s.prices
  const ghKwhPerKg = s.ghKwhPerM2 / (FARM.ghNetShare * FARM.ghYield)
  const kept = 1 - FARM.postHarvestLoss // sales count only what reaches a buyer, as everywhere else in the model
  return [
    { key: 'mushrooms', label: 'Mushrooms', eur: (1000 / FARM.mushroomKwhPerKg) * P.mushrooms * kept },
    { key: 'fish', label: 'Fish', eur: (1000 / FARM.fishKwhPerKg) * P.fish * kept },
    { key: 'water', label: 'Drinking water', eur: (1000 / FARM.desalKwhPerM3) * P.water },
    { key: 'veg', label: 'Greenhouse vegetables', eur: (1000 / ghKwhPerKg) * P.veg * kept },
    { key: 'greens', label: 'LED leafy greens', eur: (1000 / (FARM.ledKwhPerKg * s.coolingFactor)) * P.greens * kept },
    { key: 'power', label: 'Sold as electricity', eur: 1000 * P.power },
  ]
}

// ------------------------------------------------------------------ the staged programme

/** Stages of the programme. Cost in EUR M. */
export const STAGES = [
  { key: 's0', name: 'Paper ship', years: [2027, 2027], cost: 0.8, lo: 0.5, hi: 1.2, what: 'Feasibility study, legal home, the ask to donor states' },
  { key: 's1', name: 'The barge', years: [2028, 2030], cost: 10, lo: 7, hi: 14, what: 'A 60 m pilot: one greenhouse, one small rotor, one watermaker' },
  { key: 's2', name: 'The half-scale ship', years: [2030, 2034], cost: 60, lo: 40, hi: 90, what: 'A retired ferry or cargo ship of 120 to 150 m, first full seasons' },
  // the carrier's cost and range are the build estimate itself: compute().capex total, lo and hi
  { key: 's3', name: 'The carrier', years: [2033, 2038], cost: null, lo: null, hi: null, what: 'Receive, clean, convert and moor the carrier' },
]

/**
 * Who could pay for each stage, EUR M. Shares are planning ESTIMATES, not pledges.
 * A state gives the hull. Non-profits carry the rest. No stage borrows: sales never cover the running cost,
 * so nothing could repay a loan.
 */
export function fundingStack(base) {
  const carrier = base.capex.total
  const clean = base.capex.lines.find((l) => l.key === 'hazmat').v // the donor state hands her over clean
  const rest = carrier - clean
  const stacks = [
    {
      stage: 's0',
      total: STAGES[0].cost,
      parts: [
        { key: 'foundation', label: 'A first foundation grant', v: 0.4 },
        { key: 'ngo', label: 'Host NGO: staff and office in kind', v: 0.2 },
        { key: 'crowd', label: 'Founding members', v: 0.2 },
      ],
    },
    {
      stage: 's1',
      total: STAGES[1].cost,
      parts: [
        { key: 'foundation', label: 'Foundations', v: 4.0 },
        { key: 'public', label: 'Public and international funds', v: 3.0 },
        { key: 'sponsor', label: 'Equipment makers, in kind', v: 2.0 },
        { key: 'crowd', label: 'Members and small donors', v: 1.0 },
      ],
    },
    {
      stage: 's2',
      total: STAGES[2].cost,
      parts: [
        { key: 'foundation', label: 'Foundations and patrons', v: 24 },
        { key: 'public', label: 'Public and international funds', v: 14 },
        { key: 'ngo', label: 'Partner NGOs and their donors', v: 10 },
        { key: 'sponsor', label: 'Equipment makers, in kind', v: 8 },
        { key: 'crowd', label: 'Members and small donors', v: 4 },
      ],
    },
    {
      stage: 's3',
      total: carrier,
      parts: [
        { key: 'state', label: 'The donor state: the hull, handed over clean', v: clean },
        { key: 'foundation', label: 'Foundations and patrons', v: rest * 0.45 },
        { key: 'ngo', label: 'Partner NGOs and their donors', v: rest * 0.2 },
        { key: 'public', label: 'Public and international funds', v: rest * 0.17 },
        { key: 'sponsor', label: 'Equipment makers, in kind', v: rest * 0.12 },
        { key: 'crowd', label: 'Members and small donors', v: rest * 0.06 },
      ],
    },
  ]
  for (const st of stacks) {
    const of = (k) => (st.parts.find((p) => p.key === k)?.v ?? 0) / st.total
    st.publicShare = of('public') + of('state')
    st.givenShare = of('foundation') + of('ngo') + of('crowd') // what non-profits and their donors carry
  }
  return stacks
}

export const MISSION = {
  sponsor: 1.0, // EUR M a year from sponsoring companies (a target, not a forecast)
  services: 1.0, // research berths, training berths, rotor test berths (a target, not a forecast)
  fundraisingShare: 0.19, // of every euro given, what it costs to raise it (a large ship charity: 19 %)
}

/** How a year is paid for once the carrier works. EUR M. The gifts must also pay for the work of raising them. */
export function operatingBudget(base) {
  const sales = base.revenue.total
  const short = Math.max(0, base.opex.total - sales - MISSION.sponsor - MISSION.services)
  const gifts = short / (1 - MISSION.fundraisingShare)
  const fundraising = gifts - short
  return {
    running: base.opex.total,
    fundraising,
    cost: base.opex.total + fundraising,
    gifts,
    parts: [
      { key: 'sales', label: 'Sales: food, water, power, tickets', v: sales },
      { key: 'services', label: 'Research, training and test berths', v: MISSION.services },
      { key: 'sponsor', label: 'Sponsoring companies', v: MISSION.sponsor },
      { key: 'gifts', label: 'NGOs, foundations and donors', v: gifts },
    ],
  }
}

export const BASE = compute(DEFAULT_INPUT)

// ------------------------------------------------------------------ the ship as modelled

export const SHIP_FACTS = {
  name: 'Minsk', // the hull we drew: an example, not the target
  class: 'Kiev class (Project 1143)',
  length: 273,
  beamWl: 31,
  beamMax: 49.2,
  draught: 8.94,
  standardT: 30535,
  fullT: 41380,
  hangar: { l: 130, w: 22.5, h: 6.6 },
  ldt: 27000, // light displacement, estimate
  hangarFarmFloor: Math.round(zoneBox('hangarFarm').area),
  spineModules: Math.floor(((DECK.spine.x1 - DECK.spine.x0) * DECK.spine.width * DECK.spine.cover) / SOLAR.moduleArea),
}

export { solarCount }
