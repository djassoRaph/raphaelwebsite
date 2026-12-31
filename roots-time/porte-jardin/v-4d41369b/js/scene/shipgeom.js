// Ship geometry as pure maths. No three.js in here, so Node can import it for checks.
//
// Units: metres. Axes: +x toward the bow, +y up, +z to starboard.
// The waterline is y = 0. The ship is centred on x = 0.
//
// The shape is a retired 273 m carrier of Kiev-class proportions (the Minsk), with the
// forward weapons deck plated flush so the whole top is one flat deck.

export const G = {
  LOA: 273,
  X_STERN: -136.5,
  X_BOW: 136.5,
  X_STEM_WL: 121, // where the stem crosses the waterline
  X_STEM_TOP: 135.5, // where the stem meets the deck
  DRAUGHT: 8.5,
  Y_KEEL: -8.5,
  Y_DECK: 14.0, // top of the flight-deck plating
  DECK_T: 0.8, // thickness of the flight-deck slab
  Y_TOP: 13.2, // top of the hull shell = underside of the deck slab
  Y_SPONSON: 6.0, // above this height the hull flares out to the deck edge
  BWL: 31, // beam at the waterline (Minsk: 31 m)
  HALF_BWL: 15.5,
  RHO_SEA: 1.025, // t/m3
}

const clamp01 = (t) => Math.max(0, Math.min(1, t))
const lerp = (a, b, t) => a + (b - a) * t
const smooth = (t) => t * t * (3 - 2 * t)
const seg = (x, x0, x1) => clamp01((x - x0) / (x1 - x0))

// ---------------------------------------------------------------- deck outline

function bowTaper(x) {
  const u = seg(x, 70, G.X_BOW)
  return Math.pow(Math.max(0, 1 - Math.pow(u, 2.2)), 0.75)
}

/** Distance from the centreline to the starboard deck edge at station x. */
export function deckEdgeStarboard(x) {
  if (x <= -128) return lerp(14, 17, smooth(seg(x, G.X_STERN, -128)))
  if (x <= -48) return 17
  if (x <= -40) return lerp(17, 21, smooth(seg(x, -48, -40)))
  if (x <= 44) return 21
  if (x <= 54) return lerp(21, 17, smooth(seg(x, 44, 54)))
  if (x <= 70) return 17
  return 17 * bowTaper(x)
}

/** Distance from the centreline to the port deck edge at station x (a positive number). */
export function deckEdgePort(x) {
  if (x <= -128) return lerp(13, 16.5, smooth(seg(x, G.X_STERN, -128)))
  if (x <= -105) return lerp(16.5, 19, seg(x, -128, -105))
  if (x <= 20) return lerp(19, 28.2, seg(x, -105, 20)) // the angled deck, about 4.2 degrees
  if (x <= 34) return lerp(28.2, 16.5, seg(x, 20, 34))
  if (x <= 70) return lerp(16.5, 17, seg(x, 34, 70))
  return 17 * bowTaper(x)
}

/** Stations where the outline changes direction, so polygons keep their corners. */
export const DECK_BREAKS = [-136.5, -128, -105, -48, -40, 20, 34, 44, 54, 70, 136.5]

/** x stations from stern to bow, evenly spaced plus every corner of the outline. */
export function deckStations(step = 2) {
  const xs = new Set(DECK_BREAKS)
  for (let x = G.X_STERN; x <= G.X_BOW + 1e-6; x += step) xs.add(Math.round(x * 1000) / 1000)
  // The bow tip closes fast: add stations there so it stays round.
  for (let x = 126; x < G.X_BOW; x += 0.5) xs.add(x)
  xs.add(G.X_BOW - 0.15)
  return [...xs].sort((a, b) => a - b)
}

/** Deck outline as [x, z] pairs, counter-clockwise seen from above (stern, starboard side, bow, port side). */
export function deckOutline(step = 2) {
  const xs = deckStations(step)
  const pts = []
  for (const x of xs) pts.push([x, deckEdgeStarboard(x)])
  for (let i = xs.length - 1; i >= 0; i--) {
    const z = -deckEdgePort(xs[i])
    // The two sides meet in a point at the bow: do not add it twice.
    if (i === xs.length - 1 && Math.abs(z) < 1e-6 && Math.abs(pts[pts.length - 1][1]) < 1e-6) continue
    pts.push([xs[i], z])
  }
  return pts
}

export function polygonArea(pts) {
  let a = 0
  for (let i = 0; i < pts.length; i++) {
    const [x1, z1] = pts[i]
    const [x2, z2] = pts[(i + 1) % pts.length]
    a += x1 * z2 - x2 * z1
  }
  return Math.abs(a) / 2
}

/** Flight-deck area in m2, from the same outline the 3D model draws. */
export function deckArea() {
  return polygonArea(deckOutline(0.5))
}

// ---------------------------------------------------------------- hull

/** Height of the bottom of the hull at station x: the keel, the forefoot, the raked stem and the stern run. */
export function keelY(x) {
  if (x <= -72) {
    const t = seg(x, G.X_STERN, -72)
    return G.Y_KEEL + (1.2 - G.Y_KEEL) * (1 - t) * (1 - t)
  }
  if (x <= 88) return G.Y_KEEL
  if (x <= G.X_STEM_WL) {
    const u = seg(x, 88, G.X_STEM_WL)
    return G.Y_KEEL * Math.pow(Math.max(0, 1 - Math.pow(u, 2.2)), 1 / 2.2)
  }
  const w = seg(x, G.X_STEM_WL, G.X_STEM_TOP)
  return G.Y_TOP * Math.pow(w, 1 / 1.1)
}

/** Half-breadth of the hull on the waterline. */
export function halfBreadthWL(x) {
  if (x >= G.X_STEM_WL) return 0
  if (x >= 5) return G.HALF_BWL * (1 - Math.pow(seg(x, 5, G.X_STEM_WL), 1.5))
  if (x >= -30) return G.HALF_BWL
  const v = seg(-x, 30, -G.X_STERN)
  return G.HALF_BWL - 5.6 * Math.pow(v, 1.7)
}

function flare(x) {
  return 0.8 + 5.2 * smooth(seg(x, 40, 118))
}
function bilgePower(x) {
  if (x < -40) return lerp(2.2, 2.8, seg(x, G.X_STERN, -40))
  return lerp(2.8, 1.4, smooth(seg(x, 10, 100)))
}
function bilgeHeight(x) {
  if (x < -100) return lerp(3.5, 6.5, seg(x, G.X_STERN, -100))
  return lerp(6.5, 8, smooth(seg(x, 20, 100)))
}

/**
 * Half-breadth of the hull shell at station x and height y.
 * side: +1 for starboard, -1 for port (the two differ only above Y_SPONSON, where the
 * shell flares out to meet the asymmetric deck edge).
 * Returns 0 below the hull bottom.
 */
export function hullHalfBreadth(x, y, side = 1) {
  const bottom = keelY(x)
  if (y < bottom) return 0
  const bw = halfBreadthWL(x)
  let b = bw
  if (y > 0) b = bw + flare(x) * Math.pow(Math.min(y, G.Y_TOP) / G.Y_TOP, 1.3)
  if (y > G.Y_SPONSON) {
    const w = clamp01((y - G.Y_SPONSON) / (G.Y_TOP - G.Y_SPONSON))
    const edge = side >= 0 ? deckEdgeStarboard(x) : deckEdgePort(x)
    b = lerp(b, edge, Math.pow(w, 1.5))
  }
  const p = bilgePower(x)
  const t = clamp01((y - bottom) / bilgeHeight(x))
  const closure = Math.pow(Math.max(0, 1 - Math.pow(1 - t, p)), 1 / p)
  return b * closure
}

/** Stations for lofting the shell: denser at the ends, and on every deck-outline corner. */
export function hullStations() {
  const xs = new Set(DECK_BREAKS)
  for (let x = G.X_STERN; x <= -100; x += 1.5) xs.add(x)
  for (let x = -100; x <= 90; x += 3) xs.add(x)
  for (let x = 90; x <= 120; x += 1.5) xs.add(x)
  for (let x = 120; x <= G.X_BOW; x += 0.5) xs.add(x)
  return [...xs].filter((x) => x >= G.X_STERN && x <= G.X_BOW).sort((a, b) => a - b)
}

/** Immersed section area (m2) at station x for a waterline at height wl. */
export function sectionArea(x, wl = 0, n = 60) {
  const bottom = keelY(x)
  if (bottom >= wl) return 0
  let a = 0
  const dy = (wl - bottom) / n
  for (let i = 0; i < n; i++) {
    const y = bottom + (i + 0.5) * dy
    a += (hullHalfBreadth(x, y, 1) + hullHalfBreadth(x, y, -1)) * dy
  }
  return a
}

/** Displacement in tonnes of sea water for a waterline at height wl (0 = design draught). */
export function displacement(wl = 0, dx = 1) {
  let v = 0
  for (let x = G.X_STERN; x < G.X_BOW; x += dx) v += sectionArea(x + dx / 2, wl) * dx
  return v * G.RHO_SEA
}

/**
 * Outline of an internal deck at height y between stations xa and xb, as [x, z] pairs
 * (starboard side going forward, then port side coming back). inset keeps the floor inside the plating.
 */
export function deckFloorOutline(y, xa, xb, inset = 0.6, step = 3) {
  const xs = []
  for (let x = xa; x < xb; x += step) xs.push(x)
  xs.push(xb)
  const pts = []
  for (const x of xs) pts.push([x, Math.max(0.2, hullHalfBreadth(x, y, 1) - inset)])
  for (let i = xs.length - 1; i >= 0; i--) pts.push([xs[i], -Math.max(0.2, hullHalfBreadth(xs[i], y, -1) - inset)])
  return pts
}

/** Narrowest clear half-width of the hull between xa and xb at heights y0..y1 (for fitting boxes inside). */
export function clearHalfWidth(xa, xb, y0, y1, side = 1) {
  let w = Infinity
  for (let x = xa; x <= xb + 1e-6; x += Math.max(1, (xb - xa) / 12)) {
    w = Math.min(w, hullHalfBreadth(x, y0, side), hullHalfBreadth(x, y1, side))
  }
  return w
}
