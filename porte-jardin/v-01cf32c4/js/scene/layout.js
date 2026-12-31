// Where everything sits on and in the ship. Pure data and small helpers, no three.js,
// so the 3D scene, the labels and the numbers model all read the same layout.
//
// Units: metres. Axes: +x toward the bow, +y up (waterline y = 0), +z to starboard.

import { G, deckEdgePort, deckEdgeStarboard, clearHalfWidth, keelY } from './shipgeom.js'

// ------------------------------------------------------------------ flight deck

export const DECK = {
  y: G.Y_DECK,
  lane: { z0: -1.6, z1: 1.6 }, // central service lane, on the old runway line
  island: { x0: -32, x1: 42, z0: 7.8, z1: 20.2 }, // footprint of the island (starboard)
  helipad: { x: -121, z: 0, r: 10 },
  grove: { x0: 114, x1: 131 }, // olive grove on the bow
  plots: { xStart: -106, pitch: 24, length: 21.5, count: 9, edgeMargin: 1.3, maxDepth: 14, rowGap: 1.4 },
  // Solar canopy over the service lane, on the old runway centreline: carts drive underneath.
  spine: { x0: -110, x1: 112, width: 4.0, clearance: 4.2, cover: 0.9 },
  rotorSails: [
    { x: -40.5, z: 18.3 },
    { x: 49, z: 13.5 },
  ],
  rotorSail: { height: 28, diameter: 4 },
}

function minEdge(fn, x0, x1) {
  let m = Infinity
  for (let x = x0; x <= x1 + 1e-6; x += 0.5) m = Math.min(m, fn(x))
  return m
}

/**
 * Growing plots on the flight deck: rectangles that fit inside the deck outline, clear of the lane,
 * the island, the helipad and the bow grove.
 * Each plot: { id, side: 'port' | 'stbd', col, row, x0, x1, z0, z1, area }.
 * Order is stern to bow, port before starboard, inner row before outer row.
 */
export function deckPlots() {
  const P = DECK.plots
  const out = []
  for (let col = 0; col < P.count; col++) {
    const x0 = P.xStart + col * P.pitch
    const x1 = x0 + P.length
    for (const side of ['port', 'stbd']) {
      const edge = side === 'port' ? minEdge(deckEdgePort, x0, x1) : minEdge(deckEdgeStarboard, x0, x1)
      let near = Math.abs(side === 'port' ? DECK.lane.z0 : DECK.lane.z1)
      let far = edge - P.edgeMargin
      if (side === 'stbd' && x1 > DECK.island.x0 - 1 && x0 < DECK.island.x1 + 1) far = DECK.island.z0 - 1.6
      const depth = far - near
      if (depth < 4.5) continue
      const rows = Math.max(1, Math.ceil(depth / P.maxDepth))
      const rowDepth = (depth - (rows - 1) * P.rowGap) / rows
      for (let row = 0; row < rows; row++) {
        const a = near + row * (rowDepth + P.rowGap)
        const b = a + rowDepth
        const z0 = side === 'port' ? -b : a
        const z1 = side === 'port' ? -a : b
        out.push({
          id: `${side === 'port' ? 'P' : 'S'}${col + 1}${rows > 1 ? String.fromCharCode(65 + row) : ''}`,
          side,
          col,
          row,
          x0,
          x1,
          z0,
          z1,
          area: (x1 - x0) * (z1 - z0),
        })
      }
    }
  }
  return out
}

export function deckPlotArea() {
  return deckPlots().reduce((s, p) => s + p.area, 0)
}

// Which plots go under solar panels first as the solar share rises: the narrow strips beside the island,
// then the two ends of the deck (helicopter downwash aft, spray over the bow), then the outer rows on the
// overhangs, and only then the wide sheltered plots that make the best greenhouses.
const SOLAR_RANK = [
  'S4', 'S5', 'S6', 'S7',
  'P1B', 'S1B', 'P1A', 'S1A',
  'P9', 'S9',
  'P2B', 'P3B', 'P4B', 'P5B',
  'S2B', 'S3B',
  'P2A', 'S2A', 'P3A', 'S3A', 'P4A', 'P5A', 'P6', 'P7', 'P8', 'S8',
]

/** Plot ids in the order they turn from greenhouse to solar. */
export function solarOrder() {
  return SOLAR_RANK.slice()
}

/** Number of plots under solar for a share between 0 and 1. */
export function solarCount(share) {
  return Math.max(0, Math.min(SOLAR_RANK.length, Math.round(share * SOLAR_RANK.length)))
}

/** Set of plot ids under solar panels for a share between 0 and 1. The rest are greenhouses. */
export function solarPlotIds(share) {
  return new Set(SOLAR_RANK.slice(0, solarCount(share)))
}

/** Deck areas for a solar share: { solar, greenhouse, spine } in m2 (spine = module area of the lane canopy). */
export function deckSplit(share) {
  const ids = solarPlotIds(share)
  let solar = 0
  let greenhouse = 0
  for (const p of deckPlots()) {
    if (ids.has(p.id)) solar += p.area
    else greenhouse += p.area
  }
  const sp = DECK.spine
  return { solar, greenhouse, spine: (sp.x1 - sp.x0) * sp.width * sp.cover, solarPlots: ids.size }
}

// ------------------------------------------------------------------ inside the hull

/** Internal levels: floor height and clear height above it. */
export const LEVELS = {
  hangar: { name: 'Hangar deck', floor: 6.4, clear: 6.6 },
  second: { name: 'Second deck', floor: 3.0, clear: 3.1 },
  third: { name: 'Third deck', floor: -0.4, clear: 3.1 },
  hold: { name: 'Hold', floor: -6.6, clear: 5.9 }, // the old machinery spaces, two decks high
}

/** Compartments, stern to bow on each level. kind picks what the 3D scene draws there. */
export const ZONES = [
  { id: 'sternDock', level: 'hangar', x0: -133, x1: -115, kind: 'dock', name: 'Stern dock' },
  { id: 'hangarFarm', level: 'hangar', x0: -112, x1: 18, kind: 'hall', name: 'Hangar hall' },
  { id: 'nursery', level: 'hangar', x0: 21, x1: 60, kind: 'nursery', name: 'Nursery and packing hall' },
  { id: 'quarters', level: 'hangar', x0: 63, x1: 104, kind: 'quarters', name: 'Crew and guest cabins' },

  { id: 'mushrooms', level: 'second', x0: -110, x1: -42, kind: 'mushroom', name: 'Mushroom rooms' },
  { id: 'insects', level: 'second', x0: -39, x1: 8, kind: 'insects', name: 'Insect and compost loop' },
  { id: 'coldStore', level: 'second', x0: 11, x1: 58, kind: 'cold', name: 'Cold stores' },
  { id: 'clinic', level: 'second', x0: 61, x1: 98, kind: 'clinic', name: 'Clinic and classrooms' },

  { id: 'drive', level: 'third', x0: -126, x1: -107, kind: 'drive', name: 'Electric drive room' },
  { id: 'desal', level: 'third', x0: -104, x1: -46, kind: 'desal', name: 'Desalination hall' },
  { id: 'hatchery', level: 'third', x0: -43, x1: 28, kind: 'hatchery', name: 'Hatchery and water treatment' },
  { id: 'stores', level: 'third', x0: 31, x1: 92, kind: 'stores', name: 'Seed, feed and substrate stores' },

  { id: 'battery', level: 'hold', x0: -88, x1: -32, kind: 'battery', name: 'Battery hall' },
  { id: 'fish', level: 'hold', x0: -29, x1: 38, kind: 'fish', name: 'Fish tanks' },
  { id: 'water', level: 'hold', x0: 41, x1: 86, kind: 'water', name: 'Fresh-water tanks' },
]

/**
 * Usable box of a zone inside the plating:
 * { x0, x1, y0 (floor), y1 (ceiling), halfWidth (clear on both sides), length, width, area, volume }.
 */
export function zoneBox(zoneOrId) {
  const z = typeof zoneOrId === 'string' ? ZONES.find((q) => q.id === zoneOrId) : zoneOrId
  const lv = LEVELS[z.level]
  const y0 = lv.floor
  const y1 = lv.floor + lv.clear
  // Fit a box: use the narrower of the two sides, measured a little above the floor and at the ceiling.
  const hw = Math.min(clearHalfWidth(z.x0, z.x1, y0 + 0.4, y1, 1), clearHalfWidth(z.x0, z.x1, y0 + 0.4, y1, -1)) - 0.9
  const length = z.x1 - z.x0
  const width = 2 * hw
  return { ...z, y0, y1, halfWidth: hw, length, width, area: length * width, volume: length * width * lv.clear }
}

export function zoneBoxes() {
  return ZONES.map(zoneBox)
}

// ------------------------------------------------------------------ under the waterline

export const UNDER = {
  seabedY: -46, // a tidal strait 40 to 50 m deep
  rotorDiameter: 20,
  hubDepth: -14, // rotor axis 14 m under the surface: blade tips stay 4 m down
  hingeY: 2.0, // leg hinges sit on the hull side just above the waterline
  // Legs alternate short and long. Fill order when fewer than 8 rotors are fitted: pairs 0, 3, 1, 2, so the
  // first four (short legs forward, long legs aft, a rotor width further out) all work in clean water.
  // From the third pair on, each new pair sits behind one already fitted.
  legs: [
    { x: 57, length: 26, pair: 0 },
    { x: 12, length: 43, pair: 1 },
    { x: -33, length: 26, pair: 2 },
    { x: -78, length: 43, pair: 3 },
  ],
  pods: [
    { x: -117, z: -6.2 },
    { x: -117, z: 6.2 },
  ],
  podY: -5.6,
  turret: { x: 124, y: -3.5 }, // mooring turret under the bow overhang
  buoyDepth: -16,
  anchorRadius: 260,
  intake: { x: -70, side: 1 },
}

/** Position of a rotor hub when its leg is fully lowered. side: +1 starboard, -1 port. */
export function rotorHub(leg, side) {
  const drop = UNDER.hingeY - UNDER.hubDepth
  const reach = Math.sqrt(leg.length * leg.length - drop * drop)
  const hingeZ = clearHalfWidth(leg.x - 2, leg.x + 2, UNDER.hingeY, UNDER.hingeY, side)
  return { x: leg.x, y: UNDER.hubDepth, z: side * (hingeZ + reach), hingeZ: side * hingeZ }
}

// ------------------------------------------------------------------ quay (in-port mode)

export const QUAY = {
  side: 1, // the ship lies starboard side to the quay
  gap: 9, // metres of water between the widest deck edge and the quay wall (spacer pontoons)
  y: 3.2, // quay level above the water
  x0: -170,
  x1: 170,
  depth: 90,
}

/** z coordinate of the quay wall. */
export function quayWallZ() {
  return 21 + QUAY.gap
}

export { G, keelY }
