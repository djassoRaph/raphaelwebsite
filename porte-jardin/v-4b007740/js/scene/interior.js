// What the cutaway shows inside the hull: four levels of floors and bulkheads, and the content of the
// fifteen compartments of layout.js. Nothing here is cut by the cutaway plane.
//
// Almost everything is painted into a few merged meshes that share one material. Every vertex carries
// its paint colour and a "glow": lamps glow in their own colour, and everything else glows a little in
// the light of the room it stands in. That is what lets each zone read by its light without real lamps.
//
// The camera looks in from the port side and from above, so the port edge of every level is the shop
// window: content follows the hull line there, a walkway in from the edge.
import * as THREE from 'three'
import { hullHalfBreadth } from './shipgeom.js'
import { zoneBoxes, UNDER } from './layout.js'
import { PAL } from './mats.js'

const SLAB = 0.25 // floor plate thickness
const PLATE_INSET = 0.5 // floors stop this far inside the shell plating
const DUSK_GLOW = 2.6 // what the stage gives glow materials at dusk (see the note in update)
const AXIS_X = new THREE.Vector3(1, 0, 0)
const AXIS_Y = new THREE.Vector3(0, 1, 0)

// The light each kind of room lends to what stands in it: [colour, strength].
const ROOM_LIGHT = {
  dock: [0xfff0d8, 0.14],
  led: [PAL.led, 0.75],
  hall: [0xfff1d6, 0.3],
  nursery: [PAL.ledWarm, 0.3],
  quarters: [0xffc98a, 0.26],
  mushroom: [0xff9a3c, 0.3],
  insects: [0xffe2a0, 0.3],
  cold: [0xbfe2ff, 0.42],
  clinic: [0xeafff2, 0.42],
  drive: [0xdfe9ff, 0.3],
  desal: [0xcfe8ff, 0.4],
  hatchery: [0x8fe8e0, 0.4],
  stores: [0xffe6c0, 0.32],
  battery: [0xe6f2ff, 0.46],
  fish: [0x6fd6e6, 0.42],
  water: [0xbfe4ff, 0.42],
}

// The goods lift that links the four levels: half-width of its shaft, car height, seconds at a deck, m/s.
const LIFT = { half: 1.25, car: 2.3, dwell: 4, speed: 1.2 }

const COLD_BLUE = 0x7fd0ff
const AMBER = 0xffa040
const STATUS_GREEN = 0x4dff88
const CRATES = [PAL.orange, PAL.container[0], PAL.sand, PAL.orange, PAL.leafDeep]

const clamp01 = (t) => Math.max(0, Math.min(1, t))
const smooth = (t) => t * t * (3 - 2 * t)

/** Repeatable random numbers, so two screenshots of the same state match. */
function seeded(seed) {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function cached(make) {
  const store = new Map()
  return (...args) => {
    const key = args.join(':')
    if (!store.has(key)) store.set(key, make(...args))
    return store.get(key)
  }
}

// ----------------------------------------------------------------- geometry kit

const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1)
const unitCyl = cached((sides, taper) => new THREE.CylinderGeometry(taper, 1, 1, sides))
const unitDisc = cached((sides) => new THREE.CircleGeometry(1, sides).rotateX(-Math.PI / 2))
const BODY = new THREE.CapsuleGeometry(0.17, 1.08, 2, 8).translate(0, 0.71, 0)
const HEAD = new THREE.SphereGeometry(0.14, 8, 5).translate(0, 1.6, 0)

/**
 * Collects painted solids into one geometry: position, normal, a colour and a glow per vertex.
 * Sizes in metres; for boxes and upright cylinders y is the underside of the part.
 * emit > 0 makes a lamp of the part: it glows in its own colour whatever the room light is.
 */
function solidKit() {
  const pos = []
  const nor = []
  const rgb = []
  const glo = []
  const idx = []
  const m = new THREE.Matrix4()
  const mf = new THREE.Matrix4()
  const nm = new THREE.Matrix3()
  const v = new THREE.Vector3()
  const p = new THREE.Vector3()
  const s = new THREE.Vector3()
  const q = new THREE.Quaternion()
  const e = new THREE.Euler()
  const ex = new THREE.Vector3()
  const ey = new THREE.Vector3()
  const ez = new THREE.Vector3()
  const c = new THREE.Color()
  const room = new THREE.Color(0, 0, 0)
  const tint = new Float32Array(7)
  const local = new THREE.Matrix4()
  let framed = false

  /** The light of the room being furnished: every part added from now on is lit by it a little. */
  function light(colour = 0, k = 0) {
    room.set(colour).multiplyScalar(k)
  }

  /** Build the next parts in a frame of their own: origin (x, y, z), turned by yaw. No arguments: back to the ship. */
  function frame(x = 0, y = 0, z = 0, yaw = 0) {
    framed = x !== 0 || y !== 0 || z !== 0 || yaw !== 0
    local.makeRotationY(yaw).setPosition(x, y, z)
  }

  /** Paint and glow of the part about to be added, worked out once: [r, g, b, glow r, g, b, lamp]. */
  function mix(colour, emit) {
    c.set(colour)
    const lamp = emit > 0
    const k = lamp ? 0.4 : 1
    tint[0] = c.r * k
    tint[1] = c.g * k
    tint[2] = c.b * k
    tint[3] = c.r * (lamp ? emit : room.r)
    tint[4] = c.g * (lamp ? emit : room.g)
    tint[5] = c.b * (lamp ? emit : room.b)
    tint[6] = lamp ? 1 : 0
  }

  function paint() {
    rgb.push(tint[0], tint[1], tint[2])
    glo.push(tint[3], tint[4], tint[5], tint[6])
  }

  /** Any geometry under a matrix. */
  function add(geo, matrix, colour, emit = 0) {
    if (framed) matrix = mf.multiplyMatrices(local, matrix)
    const base = pos.length / 3
    const P = geo.attributes.position
    const N = geo.attributes.normal
    nm.getNormalMatrix(matrix)
    mix(colour, emit)
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i).applyMatrix4(matrix)
      pos.push(v.x, v.y, v.z)
      v.fromBufferAttribute(N, i).applyMatrix3(nm).normalize()
      nor.push(v.x, v.y, v.z)
      paint()
    }
    if (geo.index) for (let i = 0; i < geo.index.count; i++) idx.push(base + geo.index.getX(i))
    else for (let i = 0; i < P.count; i++) idx.push(base + i)
  }

  /** A flat sheet a-b-c-d (each [x, y, z], ship coordinates), counter-clockwise seen from its front. */
  function quad(a, b, c4, d, colour, emit = 0) {
    const base = pos.length / 3
    v.set(b[0] - a[0], b[1] - a[1], b[2] - a[2])
    p.set(d[0] - a[0], d[1] - a[1], d[2] - a[2])
    v.cross(p).normalize()
    mix(colour, emit)
    for (const k of [a, b, c4, d]) {
      pos.push(k[0], k[1], k[2])
      nor.push(v.x, v.y, v.z)
      paint()
    }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3)
  }

  /** A box w (along x) by h by d (along z) standing on y, centred on (x, z), optionally turned by yaw. */
  function box(w, h, d, x, y, z, colour, emit = 0, yaw = 0) {
    q.setFromAxisAngle(AXIS_Y, yaw)
    add(UNIT_BOX, m.compose(p.set(x, y + h / 2, z), q, s.set(w, h, d)), colour, emit)
  }

  /** A bar from a to b, w wide and h deep. The section stays upright, as a rolled steel member would. */
  function beam(a, b, w, h, colour, emit = 0) {
    ex.set(b[0] - a[0], b[1] - a[1], b[2] - a[2])
    const len = ex.length()
    ex.divideScalar(len)
    ez.crossVectors(ex, Math.abs(ex.y) > 0.999 ? AXIS_X : AXIS_Y).normalize()
    ey.crossVectors(ez, ex)
    m.makeBasis(ex, ey, ez).scale(s.set(len, h, w))
    m.setPosition((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2)
    add(UNIT_BOX, m, colour, emit)
  }

  /** An upright cylinder of radius r standing on y. taper is the top radius as a share of r. */
  function cyl(r, h, x, y, z, colour, sides = 16, emit = 0, taper = 1) {
    add(unitCyl(sides, taper), m.compose(p.set(x, y + h / 2, z), q.identity(), s.set(r, h, r)), colour, emit)
  }

  /** A cylinder lying along x (axis 'x') or across the ship (axis 'z'), centred on (x, y, z). */
  function tube(r, len, x, y, z, colour, axis = 'x', sides = 12, emit = 0) {
    q.setFromEuler(axis === 'x' ? e.set(0, 0, -Math.PI / 2) : e.set(Math.PI / 2, 0, 0))
    add(unitCyl(sides, 1), m.compose(p.set(x, y, z), q, s.set(r, len, r)), colour, emit)
  }

  /** A level disc of radius r, seen from above: a water surface. */
  function disc(r, x, y, z, colour, sides = 20, emit = 0) {
    add(unitDisc(sides), m.compose(p.set(x, y, z), q.identity(), s.set(r, 1, r)), colour, emit)
  }

  /** Someone 1.75 m tall standing on y, the head a shade lighter than the workwear. */
  function person(x, y, z, colour) {
    add(BODY, m.makeTranslation(x, y, z), colour)
    c.set(colour).multiplyScalar(1.25)
    add(HEAD, m.makeTranslation(x, y, z), c.getHex())
  }

  function geometry() {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
    g.setAttribute('color', new THREE.Float32BufferAttribute(rgb, 3))
    g.setAttribute('glow', new THREE.Float32BufferAttribute(glo, 4))
    g.setIndex(idx)
    return g
  }

  return { light, frame, add, quad, box, beam, cyl, tube, disc, person, geometry, count: () => idx.length }
}

/**
 * Makes a vertex-coloured glow material shine by its "glow" attribute: lamps (w = 1) follow the
 * material's own intensity, which the stage raises at dusk; room light (w = 0) follows uRoom.
 */
function glowPerVertex(material, uRoom) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uRoom = uRoom
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 glow;\nvarying vec4 vGlow;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = glow;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec4 vGlow;\nuniform float uRoom;')
      .replace(
        '#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\ntotalEmissiveRadiance = vGlow.rgb * mix(vec3(uRoom), totalEmissiveRadiance, vGlow.a);'
      )
  }
  material.customProgramCacheKey = () => 'interior-glow-per-vertex'
  return material
}

function interiorMaterials(mats) {
  const uRoom = { value: 1 }
  const water = { transparent: true, depthWrite: false }
  return {
    uRoom,
    paint: glowPerVertex(mats.glow('interior:paint', 0xffffff, 1, { color: 0xffffff, vertexColors: true, roughness: 0.85 }), uRoom),
    tankWater: mats.glow('interior:tankWater', PAL.tank, 0.42, { ...water, color: PAL.tank, opacity: 0.5, roughness: 0.15 }),
    tankSurface: mats.glow('interior:tankSurface', 0x9fe0ee, 0.5, { ...water, color: 0x9fe0ee, opacity: 0.62, roughness: 0.08 }),
  }
}

function mesh(geometry, material, { cast = false, receive = true, order = 0 } = {}) {
  const m = new THREE.Mesh(geometry, material)
  m.castShadow = cast
  m.receiveShadow = receive
  m.renderOrder = order
  return m
}

// ----------------------------------------------------------------- where things fit

/** Half-width of a floor plate at station x, inside the plating of that side. */
function plateEdge(x, y, side = -1) {
  return Math.max(0.3, Math.min(hullHalfBreadth(x, y, side), hullHalfBreadth(x, y - SLAB, side)) - PLATE_INSET)
}

/** Narrowest half-width of a zone's floor between xa and xb: what a row of things there can use. */
function fit(z, xa, xb) {
  let w = plateEdge(xb, z.y0)
  for (let x = xa; x < xb; x += 0.5) w = Math.min(w, plateEdge(x, z.y0))
  return w
}

// ----------------------------------------------------------------- structure

/** Stations of a floor plate as [x, port edge, starboard edge]. A shaft slot pulls the port edge in. */
function plateStations(y, xa, xb, slot) {
  const cut = slot && slot.x0 > xa && slot.x1 < xb ? slot : null
  const xs = []
  for (let x = xa; x < xb - 0.5; x += 2) if (!cut || x < cut.x0 - 0.1 || x > cut.x1 + 0.1) xs.push(x)
  xs.push(xb)
  if (cut) xs.push(cut.x0, cut.x1)
  xs.sort((a, b) => a - b)
  const rows = []
  for (const x of xs) {
    const port = -plateEdge(x, y, -1)
    const stbd = plateEdge(x, y, 1)
    if (cut && x === cut.x0) rows.push([x, port, stbd], [x, cut.z, stbd])
    else if (cut && x === cut.x1) rows.push([x, cut.z, stbd], [x, port, stbd])
    else rows.push([x, port, stbd])
  }
  return rows
}

/**
 * A floor plate from xa to xb that follows the hull on both sides: pale on top, steel underneath.
 * Only the top is lit by the room that stands on it.
 */
function addPlate(S, y, xa, xb, slot, room) {
  const rows = plateStations(y, xa, xb, slot)
  const yb = y - SLAB
  S.light(...room)
  for (let i = 0; i < rows.length - 1; i++) {
    const [x0, p0, s0] = rows[i]
    const [x1, p1, s1] = rows[i + 1]
    if (x1 - x0 > 1e-6) S.quad([x0, y, p0], [x0, y, s0], [x1, y, s1], [x1, y, p1], PAL.hazeLight)
  }
  S.light()
  for (let i = 0; i < rows.length - 1; i++) {
    const [x0, p0, s0] = rows[i]
    const [x1, p1, s1] = rows[i + 1]
    if (x1 - x0 > 1e-6) {
      S.quad([x0, yb, p0], [x1, yb, p1], [x1, yb, s1], [x0, yb, s0], PAL.steel)
      S.quad([x0, y, s0], [x0, yb, s0], [x1, yb, s1], [x1, y, s1], PAL.steel)
    }
    S.quad([x0, y, p0], [x1, y, p1], [x1, yb, p1], [x0, yb, p0], PAL.steel)
  }
  const [x0, p0, s0] = rows[0]
  const [x1, p1, s1] = rows[rows.length - 1]
  S.quad([x0, y, p0], [x0, yb, p0], [x0, yb, s0], [x0, y, s0], PAL.steel)
  S.quad([x1, y, p1], [x1, y, s1], [x1, yb, s1], [x1, yb, p1], PAL.steel)
}

/** Frames on the inside of the starboard shell, every 4 m, so the bare plating reads as a ship's side. */
function addRibs(S, G) {
  for (let x = G.X_STERN + 4.5; x < G.X_STEM_WL - 2; x += 4) {
    let last = null
    for (let j = 0; j <= 9; j++) {
      const y = -7.4 + (j / 9) * (G.Y_TOP - 0.1 + 7.4)
      const b = hullHalfBreadth(x, y, 1)
      const at = b > 0.6 ? [x, y, b - 0.24] : null
      if (last && at) S.beam(last, at, 0.14, 0.4, PAL.hazeLight)
      last = at
    }
  }
}

/** Floors, a bulkhead at both ends of every zone, pillars along the open edge under every deck, ribs. */
function buildStructure(zones, M, G, slot) {
  const S = solidKit()
  for (const z of zones) {
    const level = zones.filter((o) => o.level === z.level)
    const before = level.filter((o) => o.x1 <= z.x0).pop()
    const after = level.find((o) => o.x0 >= z.x1)
    const xa = before ? (before.x1 + z.x0) / 2 : z.x0 - 0.2
    const xb = after ? (after.x0 + z.x1) / 2 : z.x1 + 0.2
    addPlate(S, z.y0, xa, xb, z.level === 'hold' ? null : slot, ROOM_LIGHT[z.kind])
    S.light(...ROOM_LIGHT[z.kind])
    for (const [x, dir] of [[z.x0, 1], [z.x1, -1]]) {
      // A bulkhead in line with the lift stops at the inboard side of the shaft.
      const atShaft = slot && x > slot.x0 - 0.3 && x < slot.x1 + 0.3
      const port = atShaft ? -slot.z : plateEdge(x, z.y0, -1)
      const stbd = plateEdge(x, z.y0, 1)
      S.box(0.16, z.y1 - z.y0, port + stbd, x - dir * 0.08, z.y0, (stbd - port) / 2, PAL.inner)
    }
    // Pillars along the open edge, wherever there is a deck above to carry.
    for (let x = z.x0 + 6; x < z.x1 - 3; x += 12) {
      const above = zones.find((o) => o.y0 > z.y1 && o.y0 < z.y1 + 1 && o.x0 - 1 < x && o.x1 + 1 > x)
      if (!above || (slot && Math.abs(x - (slot.x0 + slot.x1) / 2) < 4)) continue
      S.box(0.24, above.y0 - SLAB - z.y0, 0.24, x, z.y0, -(plateEdge(x, z.y0) - 0.2), PAL.hazeLight)
    }
  }
  S.light()
  addRibs(S, G)
  return mesh(S.geometry(), M.paint, { cast: true })
}

// ----------------------------------------------------------------- shared furniture

/** A block of pallet bins, nx by nz, stacked up to `high`. (x, z) is its low corner. */
function addCrates(S, rng, x, y, z, nx, nz, high = 3, colours = CRATES) {
  for (let i = 0; i < nx; i++) {
    for (let j = 0; j < nz; j++) {
      const cx = x + 0.6 + i * 1.32
      const cz = z + 0.5 + j * 1.12
      const n = 1 + Math.floor(rng() * high)
      for (let k = 0; k < n; k++) {
        S.box(1.2, 0.72, 1.0, cx, y + 0.12 + k * 0.84, cz, colours[Math.floor(rng() * colours.length)])
        S.box(1.14, 0.12, 0.94, cx, y + k * 0.84, cz, PAL.rope) // pallet feet
      }
      if (rng() < 0.6) S.box(1.04, 0.1, 0.84, cx, y + n * 0.84 - 0.04, cz, rng() < 0.7 ? PAL.leafLight : PAL.red)
    }
  }
}

/** A pallet with one load on it, centred on (x, z). */
function addPallet(S, x, y, z, colour, h = 0.95, w = 1.1, d = 1.0) {
  S.box(1.2, 0.14, 1.0, x, y, z, PAL.wood)
  S.box(w, h, d, x, y + 0.14, z, colour)
}

/** A roller conveyor along x at waist height. */
function addRollers(S, xa, xb, y, zc, w = 0.9) {
  const len = xb - xa
  for (const side of [-1, 1]) S.box(len, 0.14, 0.07, (xa + xb) / 2, y + 0.66, zc + side * (w / 2), PAL.steelDark)
  for (let x = xa + 0.5; x < xb; x += 2.2) for (const side of [-1, 1]) S.box(0.07, 0.66, 0.07, x, y, zc + side * (w / 2), PAL.steelDark)
  for (let x = xa + 0.2; x < xb; x += 0.4) S.tube(0.05, w - 0.1, x, y + 0.76, zc, PAL.hazeLight, 'z', 6)
}

/** A belt conveyor along x. */
function addBelt(S, xa, xb, y, zc, w = 0.8) {
  const len = xb - xa
  S.box(len, 0.1, w, (xa + xb) / 2, y + 0.82, zc, PAL.rope)
  for (const side of [-1, 1]) S.box(len, 0.2, 0.06, (xa + xb) / 2, y + 0.76, zc + side * (w / 2 + 0.03), PAL.steel)
  for (let x = xa + 0.4; x < xb; x += 2.4) S.box(0.08, 0.76, w, x, y, zc, PAL.steelDark)
}

/** A counterbalance forklift, 2.4 m long, facing +x before the yaw. */
function addForklift(S, x, y, z, yaw, load) {
  S.frame(x, y, z, yaw)
  S.box(1.5, 0.75, 1.1, -0.05, 0.25, 0, PAL.yellow)
  S.box(0.55, 0.95, 1.1, -1.05, 0.25, 0, PAL.steelDark) // counterweight
  for (const sx of [-0.8, 0.5]) for (const sz of [-0.5, 0.5]) S.tube(0.3, 0.22, sx, 0.3, sz, PAL.rope, 'z', 10)
  for (const sz of [-0.38, 0.38]) {
    S.box(0.1, 2.3, 0.1, 0.8, 0.1, sz, PAL.steelDark) // mast
    S.box(1.1, 0.06, 0.12, 1.4, 0.16, sz * 0.8, PAL.steel) // forks
    for (const sx of [-0.75, 0.35]) S.box(0.06, 1.15, 0.06, sx, 1.0, sz * 1.3, PAL.steelDark) // overhead guard
  }
  S.box(1.3, 0.06, 1.1, -0.2, 2.15, 0, PAL.steelDark)
  S.box(0.5, 0.45, 0.5, -0.35, 1.0, 0, PAL.rope) // seat
  if (load) S.box(1.0, 0.72, 1.0, 1.45, 0.22, 0, load)
  S.frame()
}

/** A hand pallet truck. */
function addPalletTruck(S, x, y, z, yaw) {
  S.frame(x, y, z, yaw)
  for (const sz of [-0.22, 0.22]) S.box(1.15, 0.08, 0.16, 0.2, 0.06, sz, PAL.orange)
  S.box(0.3, 0.4, 0.5, -0.5, 0.06, 0, PAL.orange)
  S.beam([-0.55, 0.4, 0], [-0.9, 1.15, 0], 0.05, 0.05, PAL.rope)
  S.frame()
}

// ----------------------------------------------------------------- hangar level: the LED farm

const RACK = { depth: 1.75, pitch: 3.2, rows: 7, tiers: 5, first: 0.45, tier: 1.1, height: 6.0, blocks: 4, cross: 2.6, end: 0.4, canopy: 7500 }
const CROPS = [PAL.leaf, PAL.leafLight, PAL.leafDeep, PAL.leaf, PAL.leafLight, 0x6fb86a]

/** Length of one rack block: four blocks and three cross aisles fill the hangar. */
function rackBlockLength(z) {
  return (z.length - 2 * RACK.end - (RACK.blocks - 1) * RACK.cross) / RACK.blocks
}

/** Middle of the cross aisle after block n (counted from the stern end). */
function crossAisleX(z, n) {
  return z.x0 + RACK.end + n * rackBlockLength(z) + (n - 0.5) * RACK.cross
}

/**
 * Rack blocks in the order the hangar is fitted out: row by row from the port side, each row from the
 * packing hall aft. Racks cover half the hangar floor on five tiers: the 7,500 m2 of canopy the numbers
 * model allows.
 */
function rackBlocks(z) {
  const len = rackBlockLength(z)
  const list = []
  for (let r = 0; r < RACK.rows; r++) {
    for (let b = RACK.blocks - 1; b >= 0; b--) {
      const x0 = z.x0 + RACK.end + b * (len + RACK.cross)
      list.push({ x0, x1: x0 + len, zc: (r - (RACK.rows - 1) / 2) * RACK.pitch })
    }
  }
  return list
}

/** One block of racks: five trays of greens, each under two bars of magenta light, round a glowing spine. */
function addRack(S, y0, b, rng) {
  const len = b.x1 - b.x0
  const xc = (b.x0 + b.x1) / 2
  const bays = Math.round(len / 3)
  const face = RACK.depth / 2 - 0.05
  for (let i = 0; i <= bays; i++) {
    for (const side of [-1, 1]) S.box(0.1, RACK.height, 0.1, b.x0 + (i * len) / bays, y0, b.zc + side * face, PAL.steelDark)
  }
  // The middle of the rack is a sheet of light: what the eye takes for the pink of the whole hall.
  S.box(len, RACK.height - RACK.first - 0.2, 0.04, xc, y0 + RACK.first, b.zc, PAL.led, 0.75)
  for (let t = 0; t < RACK.tiers; t++) {
    const y = y0 + RACK.first + t * RACK.tier
    const top = t === RACK.tiers - 1
    S.box(len, 0.1, RACK.depth, xc, y, b.zc, PAL.white)
    // Leaves under magenta light go almost black: the crop keeps a light of its own so it stays green.
    S.light(0xf4ffe8, 0.32)
    for (let k = 0; k < bays; k++) {
      const crop = CROPS[Math.floor(rng() * CROPS.length)]
      S.box(len / bays - 0.16, 0.3 + rng() * 0.16, RACK.depth - 0.2, b.x0 + ((k + 0.5) * len) / bays, y + 0.1, b.zc, crop)
    }
    S.light(...ROOM_LIGHT.led)
    for (const side of [-1, 1]) S.box(len, 0.08, 0.16, xc, y + RACK.tier - 0.16, b.zc + side * 0.46, PAL.led, 2.6)
    // Over the top tier the bars hang under a lit diffuser: it is what the hall shows to a camera above the deck.
    if (top) S.box(len, 0.04, 1.3, xc, y + RACK.tier - 0.08, b.zc, PAL.led, 1.1)
  }
  for (const side of [-1, 1]) S.box(len, 0.08, 0.08, xc, y0 + RACK.height - 0.08, b.zc + side * face, PAL.steelDark)
}

/** The racks as a mesh of their own, block after block, so a part-fitted hangar is one draw range. */
function buildLedFarm(z, M, rng) {
  const S = solidKit()
  S.light(...ROOM_LIGHT.led)
  const ends = []
  for (const b of rackBlocks(z)) {
    addRack(S, z.y0, b, rng)
    ends.push(S.count())
  }
  const farm = mesh(S.geometry(), M.paint, { cast: true })
  return { farm, ends }
}

/** The lift gantry that works the port face of the first rack row: a portal on a rail, and its platform. */
function buildGantry(z, M) {
  const h = RACK.height + 0.35
  const F = solidKit()
  F.light(...ROOM_LIGHT.led)
  for (const sx of [-1.25, 1.25]) F.box(0.16, h, 0.16, sx, 0, 0, PAL.yellow)
  F.box(2.66, 0.2, 0.22, 0, h - 0.2, 0, PAL.yellow)
  F.box(3.0, 0.24, 0.86, 0, 0, 0, PAL.steelDark)
  F.box(0.4, 0.5, 0.5, -1.25, 0.24, 0, PAL.steelDark) // drive
  const C = solidKit()
  C.light(...ROOM_LIGHT.led)
  C.box(2.2, 0.1, 0.84, 0, 0, 0, PAL.orange)
  for (const sx of [-1.05, 1.05]) C.box(0.05, 1.05, 0.05, sx, 0.1, -0.38, PAL.orange)
  C.box(2.15, 0.05, 0.05, 0, 1.1, -0.38, PAL.orange)
  C.box(2.15, 0.05, 0.05, 0, 0.6, -0.38, PAL.orange)
  C.box(0.7, 0.5, 0.5, -0.6, 0.1, 0, CROPS[1]) // a tray on its way to a tier
  C.person(0.45, 0.1, -0.05, PAL.white)
  const gantry = new THREE.Group()
  gantry.position.set(0, z.y0, -((RACK.rows - 1) / 2) * RACK.pitch - RACK.depth / 2 - 0.55)
  const carriage = mesh(C.geometry(), M.paint)
  gantry.add(mesh(F.geometry(), M.paint), carriage)
  return { gantry, carriage }
}

// ----------------------------------------------------------------- hangar level: the open hall

/** A lab module the size of a 40 ft container: white, one coloured band, a lit window strip, a door. */
function addLabModule(S, x, y, zc, colour, len = 12) {
  S.box(len, 2.9, 3.0, x, y + 0.25, zc, PAL.white)
  S.box(len + 0.04, 0.5, 3.04, x, y + 2.45, zc, colour)
  S.box(len * 0.55, 0.7, 0.06, x - len * 0.12, y + 1.45, zc - 1.52, PAL.ledWarm, 1.6)
  S.box(1.1, 2.1, 0.08, x + len / 2 - 1.4, y + 0.25, zc - 1.52, PAL.steelDark)
  for (const sx of [-len / 2 + 0.5, len / 2 - 0.5]) for (const sz of [-1.2, 1.2]) S.box(0.3, 0.25, 0.3, x + sx, y, zc + sz, PAL.steelDark)
  S.box(1.4, 0.5, 1.2, x - len / 2 + 1.6, y + 3.15, zc, PAL.hazeLight) // air handler on the roof
}

/**
 * What the hangar holds when no LED racks are fitted, in three bands from the open port side inboard.
 * Racks are fitted row by row from the port side, so a band is cleared when the racks reach its first row.
 * Returns [{ mesh, row }] and the anchors of the three things worth a label.
 */
function buildHall(z, M, rng) {
  const y = z.y0
  const bands = []
  const kit = () => {
    const S = solidKit()
    S.light(...ROOM_LIGHT.hall)
    return S
  }
  const done = (S, row) => bands.push({ mesh: mesh(S.geometry(), M.paint, { cast: true }), row })

  // Band 0, by the open side: kept low so the hall reads behind it. A marked lane, pallets, forklifts.
  let S = kit()
  for (let x = z.x0 + 4; x < z.x1 - 4; x += 6) S.box(3.2, 0.03, 0.18, x, y + 0.005, -7.2, PAL.yellow)
  addCrates(S, rng, z.x0 + 2, y, -9.6, 5, 1, 2)
  addCrates(S, rng, -22, y, -9.6, 4, 1, 2)
  addForklift(S, -92, y, -8.4, 0.2, PAL.container[3])
  addPalletTruck(S, -14, y, -8.2, 2.6)
  for (const x of [-96.5, -58, -36.5, -3]) S.person(x, y, -8.6 + (x % 2), PAL.white)
  done(S, 0)

  // Band 1, the middle of the hall: rotor workshop aft, trial bays amidships, the open floor forward.
  S = kit()
  // Rotor workshop: a spare nacelle on trestles, its three blades on a rack beside it.
  const nx = -96
  for (const sx of [-2.2, 2.2]) {
    S.box(0.3, 1.5, 2.4, nx + sx, y, -1.6, PAL.yellow)
    S.box(0.9, 0.2, 2.8, nx + sx, y, -1.6, PAL.steelDark)
  }
  S.tube(1.15, 7.2, nx, y + 2.65, -1.6, PAL.white, 'x', 16)
  S.tube(1.18, 0.9, nx + 2.2, y + 2.65, -1.6, PAL.yellow, 'x', 16)
  S.tube(0.8, 1.4, nx + 4.2, y + 2.65, -1.6, PAL.hazeDark, 'x', 12) // hub, blades off
  for (let k = 0; k < 3; k++) {
    const zc = 2.2 + k * 1.7
    for (const sx of [-3.6, 3.6]) S.box(0.25, 0.9, 1.3, nx + sx, y, zc, PAL.steelDark)
    S.box(9.6, 0.32, 1.25, nx, y + 0.9, zc, PAL.white)
    S.box(1.1, 0.34, 1.0, nx + 4.4, y + 0.9, zc, PAL.red) // tip
    S.box(0.9, 0.5, 0.9, nx - 4.7, y + 0.82, zc, PAL.hazeDark) // root
  }
  S.box(2.4, 1.0, 0.9, nx - 9, y, 0.6, PAL.container[0]) // tool chest
  S.person(nx - 5.6, y, -3.4, PAL.orange)
  S.person(nx + 6.4, y, 0.4, PAL.orange)
  // Trial bays: lab modules let to research teams, and one sealed growing chamber.
  const bays = [[-74, -1.2, PAL.container[0]], [-74, 3.4, PAL.container[3]], [-59.5, 3.4, PAL.container[4]]]
  for (const [x, zc, colour] of bays) addLabModule(S, x, y, zc, colour)
  const cx = -31
  for (const sx of [-3.6, 0, 3.6]) S.box(0.5, 0.9, 3.4, cx + sx, y, 1.2, PAL.steelDark) // cradles
  S.tube(1.75, 10.5, cx, y + 2.45, 1.2, PAL.white, 'x', 20)
  for (const sx of [-5.3, 5.3]) S.tube(1.78, 0.35, cx + sx, y + 2.45, 1.2, PAL.hazeLight, 'x', 20)
  for (const sx of [-3, -1, 1, 3]) S.box(0.7, 0.7, 0.06, cx + sx, y + 2.2, -0.56, PAL.led, 1.5) // portholes glowing with plant light
  S.box(2.2, 2.6, 2.6, cx + 6.6, y + 0.3, 1.2, PAL.hazeLight) // airlock
  S.box(0.9, 1.9, 0.08, cx + 6.6, y + 0.3, -0.12, PAL.steelDark)
  S.box(1.6, 1.3, 0.8, cx - 7.4, y, -0.4, PAL.steelDark) // gas and water skid
  S.person(cx + 8.6, y, -1.2, PAL.white)
  S.person(-66.5, y, -3.6, PAL.white)
  S.person(-52.5, y, 1.0, PAL.sand)
  // The open floor forward: display boards and a model of the ship, for classes and for visitors in port.
  for (let k = 0; k < 5; k++) {
    const x = -13 + k * 4.6
    S.box(3.4, 2.2, 0.12, x, y + 0.3, k % 2 ? 3.6 : 1.8, [PAL.container[0], PAL.leaf, PAL.yellow, PAL.white, PAL.orange][k], 0, k % 2 ? 0.25 : -0.25)
    for (const sx of [-1.5, 1.5]) S.box(0.08, 0.3, 0.6, x + sx, y, k % 2 ? 3.6 : 1.8, PAL.steelDark)
  }
  S.box(7.0, 0.9, 1.9, 0, y, -2.4, PAL.wood) // model table
  S.box(6.2, 0.35, 0.8, 0, y + 0.9, -2.4, PAL.haze)
  S.box(5.6, 0.12, 0.95, 0.1, y + 1.25, -2.4, PAL.leaf)
  S.box(0.9, 0.5, 0.35, 0.4, y + 1.37, -2.15, PAL.hazeLight)
  for (const [x, zc] of [[-4.5, -3.9], [-2.2, -4.1], [2.6, -4.0], [5.2, -0.6], [-9.5, 0.4], [9.8, 0.2]]) S.person(x, y, zc, [PAL.red, PAL.container[0], PAL.yellow, PAL.sand, PAL.leafDeep, PAL.white][Math.floor(rng() * 6)])
  done(S, 2)

  // Band 2, along the starboard wall: tall pallet racking and workbenches. Nothing stands behind it.
  S = kit()
  const zr = Math.min(z.halfWidth - 1.3, 8.9)
  for (let x = -106; x < -40; x += 3.1) {
    for (const sx of [0, 3.0]) S.box(0.12, 5.2, 1.3, x + sx - 1.5, y, zr, PAL.orange)
    for (let lv = 0; lv < 3; lv++) {
      S.box(3.0, 0.1, 1.3, x, y + 0.1 + lv * 1.7, zr, PAL.steel)
      if (rng() < 0.85) S.box(1.2, 0.8 + rng() * 0.5, 1.0, x - 0.7, y + 0.2 + lv * 1.7, zr, CRATES[Math.floor(rng() * CRATES.length)])
      if (rng() < 0.7) S.box(1.2, 0.7 + rng() * 0.6, 1.0, x + 0.7, y + 0.2 + lv * 1.7, zr, CRATES[Math.floor(rng() * CRATES.length)])
    }
  }
  for (let x = -36; x < 10; x += 5.2) {
    S.box(4.2, 0.1, 1.0, x, y + 0.9, zr, PAL.wood)
    for (const sx of [-1.9, 1.9]) S.box(0.1, 0.9, 0.9, x + sx, y, zr, PAL.steelDark)
    S.box(4.2, 1.5, 0.08, x, y + 1.0, zr + 0.55, PAL.hazeLight) // tool board
    S.box(0.8, 0.5, 0.5, x - 1.2, y + 1.0, zr, [PAL.red, PAL.container[0], PAL.yellow][Math.floor(rng() * 3)])
  }
  for (const x of [-30, -9.5, 6]) S.person(x, y, zr - 1.2, PAL.container[0])
  done(S, 5)

  const anchors = {
    rotorShop: new THREE.Vector3(nx, y + 4.2, -1.6),
    trialBays: new THREE.Vector3(-70, y + 3.7, 1.2),
    chamber: new THREE.Vector3(cx, y + 4.4, 1.2),
  }
  return { bands, anchors }
}

// ----------------------------------------------------------------- hangar level: dock, nursery, cabins

/** The stern dock where the supply tender is worked: pallets, two forklifts, rollers leading forward. */
function addDock(S, z, rng) {
  const y = z.y0
  const zc = -(fit(z, z.x0 + 2, z.x1) - 1.7)
  addRollers(S, z.x0 + 2.2, z.x1 - 0.2, y, zc)
  for (const [x, colour] of [[-129.4, PAL.orange], [-125.2, PAL.container[0]], [-119.3, PAL.orange]]) S.box(1.0, 0.6, 0.8, x, y + 0.81, zc, colour)
  addCrates(S, rng, z.x0 + 1.6, y, zc + 1.6, 3, 3)
  addCrates(S, rng, z.x0 + 1.6, y, 1.4, 4, 4)
  addCrates(S, rng, -121.4, y, 4.6, 3, 3)
  addForklift(S, -124.2, y, zc + 3.4, -0.5, PAL.orange)
  addForklift(S, -118.4, y, zc + 5.6, 2.5, null)
  S.person(-127.4, y, zc - 0.9, PAL.orange)
  S.person(-121.2, y, zc + 1.2, PAL.orange)
  S.person(-117.2, y, zc - 0.95, PAL.hazeDark)
}

/** Seedling benches under warm-white light, then the packing hall: belt, tables, crates ready to go. */
function addNursery(S, z, rng) {
  const y = z.y0
  const greens = [PAL.leafLight, 0xb4e08c, PAL.leafLight, 0xa3d77e]
  // Benches: rows along the ship, pale green under bars of light.
  const xa = z.x0 + 1.4
  const benchLen = 8.2
  const first = -(fit(z, xa, xa + 2 * benchLen + 1) - 2.3)
  for (let zc = first; zc < z.halfWidth - 1; zc += 2.3) {
    for (const x0 of [xa, xa + benchLen + 1]) {
      const xc = x0 + benchLen / 2
      for (const sx of [0.3, benchLen / 2, benchLen - 0.3]) for (const sz of [-0.7, 0.7]) S.box(0.08, 0.8, 0.08, x0 + sx, y, zc + sz, PAL.steel)
      S.box(benchLen, 0.1, 1.7, xc, y + 0.8, zc, PAL.hazeLight)
      for (let k = 0; k < 13; k++) S.box(0.56, 0.08, 1.56, x0 + 0.34 + k * 0.627, y + 0.9, zc, greens[Math.floor(rng() * greens.length)])
      for (const sx of [0.1, benchLen - 0.1]) S.box(0.05, 2.1, 0.05, x0 + sx, y, zc, PAL.steel)
      S.box(benchLen, 0.07, 0.14, xc, y + 2.05, zc, PAL.ledWarm, 2.2)
    }
  }
  // Packing: a belt down the hall, tables along it, pallets of crates by the open side.
  const xp = xa + 2 * benchLen + 3
  const xe = z.x1 - 0.8
  const edge = fit(z, xp, xe)
  addBelt(S, xp, xe, y, -(edge - 4.6))
  for (let x = xp + 1; x < xe - 1; x += 2.6) S.box(0.6, 0.36, 0.44, x, y + 0.92, -(edge - 4.6), CRATES[Math.floor(rng() * 3)])
  for (let i = 0; i < 4; i++) {
    const x = xp + 1.6 + i * 3.1
    const zc = -(edge - 2.9)
    S.box(2.3, 0.06, 0.9, x, y + 0.88, zc, PAL.white)
    for (const sx of [-1.0, 1.0]) for (const sz of [-0.35, 0.35]) S.box(0.06, 0.88, 0.06, x + sx, y, zc + sz, PAL.steel)
    S.box(0.6, 0.3, 0.4, x - 0.6, y + 0.94, zc, PAL.orange)
    S.box(0.5, 0.14, 0.36, x + 0.5, y + 0.94, zc, PAL.leaf)
  }
  addCrates(S, rng, xe - 5.6, y, -(edge - 0.5), 4, 2)
  addCrates(S, rng, xp + 0.4, y, -(edge - 0.5), 3, 1, 2)
  addCrates(S, rng, xp + 2, y, 3.2, 6, 3)
  S.person(xp + 1.6, y, -(edge - 2.0), PAL.white)
  S.person(xp + 7.8, y, -(edge - 2.0), PAL.white)
  S.person(xa + 4.0, y, first - 1.15, PAL.white)
  S.person(xa + 13.2, y, first + 1.15, PAL.sand)
}

const CABIN = { w: 3.05, h: 2.7, half: 3.3, n: 9 }

/** Two tiers of timber cabin modules with lit windows, a gallery to the upper tier, and the mess. */
function addQuarters(S, z, rng) {
  const y = z.y0
  const xa = z.x1 - 0.35 - CABIN.n * CABIN.w
  const len = CABIN.n * CABIN.w
  const xm = xa + len / 2
  for (let tier = 0; tier < 2; tier++) {
    const yt = y + tier * CABIN.h
    for (let i = 0; i < CABIN.n; i++) {
      const x = xa + (i + 0.5) * CABIN.w
      for (const side of [-1, 1]) {
        S.box(CABIN.w - 0.06, CABIN.h - 0.12, CABIN.half - 0.02, x, yt, side * (CABIN.half / 2 + 0.01), (i + tier) % 2 ? PAL.wood : 0xa98860)
        const lit = rng() < 0.8
        S.box(1.15, 0.95, 0.08, x + 0.55, yt + 1.0, side * CABIN.half, lit ? PAL.ledWarm : PAL.solar, lit ? 1.7 : 0)
        S.box(0.82, 2.0, 0.06, x - 0.85, yt + 0.02, side * CABIN.half, PAL.white)
      }
    }
    S.box(len + 0.3, 0.12, 2 * CABIN.half + (tier ? 0.5 : 2.3), xm, yt + CABIN.h - 0.12, 0, tier ? PAL.hazeLight : PAL.steel)
  }
  // Gallery rails and the stair up to the upper tier, on the side the cutaway shows.
  for (const side of [-1, 1]) {
    const zr = side * (CABIN.half + 1.1)
    S.box(len, 0.05, 0.05, xm, y + CABIN.h + 1.0, zr, PAL.white)
    for (let i = 0; i <= CABIN.n; i++) S.box(0.05, 1.0, 0.05, xa + i * CABIN.w, y + CABIN.h, zr, PAL.white)
  }
  const zs = -(CABIN.half + 0.6)
  S.beam([xa - 4.1, y + 0.1, zs], [xa + 0.1, y + CABIN.h - 0.05, zs], 0.95, 0.14, PAL.steel)
  S.beam([xa - 4.1, y + 1.1, zs - 0.45], [xa + 0.1, y + CABIN.h + 0.95, zs - 0.45], 0.05, 0.05, PAL.white)

  // The mess: tables with a lantern each, and the galley counter against the bulkhead.
  const edge = fit(z, z.x0, xa - 4.5)
  S.box(0.9, 0.95, 6.4, z.x0 + 0.75, y, 0, PAL.hazeLight)
  S.box(1.0, 0.05, 6.5, z.x0 + 0.75, y + 0.95, 0, PAL.steel)
  S.box(0.6, 2.1, 3.0, z.x0 + 0.5, y, 5.2, PAL.steel)
  for (let i = 0; i < 3; i++) {
    for (let zc = -(edge - 1.9); zc < 4; zc += 2.5) {
      const x = z.x0 + 3.3 + i * 2.7
      S.box(1.8, 0.06, 0.78, x, y + 0.72, zc, PAL.wood)
      for (const sx of [-0.75, 0.75]) S.box(0.07, 0.72, 0.6, x + sx, y, zc, PAL.steelDark)
      for (const sz of [-0.62, 0.62]) S.box(1.7, 0.42, 0.3, x, y, zc + sz, 0x7a6248)
      S.box(0.16, 0.22, 0.16, x, y + 0.78, zc, PAL.ledWarm, 2.4)
    }
  }
  S.person(z.x0 + 1.9, y, -1.6, PAL.white)
  S.person(z.x0 + 4.7, y, -(edge - 0.9), PAL.container[0])
  S.person(xa + 7.4, y + CABIN.h, -(CABIN.half + 0.55), PAL.sand)
  S.person(xa + 16.2, y, -(CABIN.half + 0.7), PAL.steelDark)
}

// ----------------------------------------------------------------- second deck

const BED = { w: 1.4, tiers: 4, first: 0.3, tier: 0.62, soil: 0.22, count: 25, walk: 1.5 }

/** Mushroom rooms: shelving across the ship, four tiers of dark compost dotted with pale caps, dim amber light. */
function addMushrooms(S, z, rng, liftX) {
  const y = z.y0
  const pitch = z.length / BED.count
  for (let i = 0; i < BED.count; i++) {
    const x = z.x0 + pitch * (i + 0.5)
    const lobby = Math.abs(x - liftX) < 2.6 // keep the lift landing clear
    const outer = fit(z, x - 0.7, x + 0.7) - (lobby ? 6.2 : BED.walk)
    const len = outer - 0.7
    for (const side of [-1, 1]) {
      const zc = side * (0.7 + len / 2)
      const posts = Math.max(2, Math.round(len / 2.6))
      for (let k = 0; k <= posts; k++) {
        for (const sx of [-0.67, 0.67]) S.box(0.06, 2.62, 0.06, x + sx, y, side * (0.73 + (k * (len - 0.06)) / posts), PAL.hazeLight)
      }
      for (let t = 0; t < BED.tiers; t++) {
        const yb = y + BED.first + t * BED.tier
        S.box(BED.w, BED.soil, len, x, yb, zc, PAL.soil)
        S.box(0.12, 0.05, len, x, yb + BED.soil + 0.33, zc, AMBER, 1.5)
        if (side > 0) continue // only the beds the cutaway shows carry their crop
        // Flushes of caps, two or three together, on the length of bed the cutaway shows.
        for (let k = 0; k < 5; k++) {
          const cx = x + (rng() - 0.5) * 0.9
          const cz = -(outer - 0.3 - rng() * Math.min(len - 0.6, 8.5))
          for (let n = 0; n < 3; n++) {
            const size = 0.13 + rng() * 0.13
            S.box(size, 0.07 + rng() * 0.05, size, cx + (rng() - 0.5) * 0.36, yb + BED.soil, cz + (rng() - 0.5) * 0.36, PAL.mushroom, 0, rng() * 1.5)
          }
        }
      }
    }
  }
  // A picking trolley and two pickers on the walkway.
  const xt = z.x0 + 22
  const zt = -(fit(z, xt - 1, xt + 1) - 0.75)
  S.box(1.5, 0.08, 0.7, xt, y + 0.3, zt, PAL.steel)
  S.box(1.5, 0.08, 0.7, xt, y + 0.9, zt, PAL.steel)
  for (const sx of [-0.7, 0.7]) S.box(0.05, 1.0, 0.6, xt + sx, y, zt, PAL.steel)
  S.box(1.2, 0.2, 0.5, xt, y + 0.98, zt, PAL.mushroom)
  S.person(xt + 1.5, y, zt, PAL.sand)
  S.person(z.x0 + 45.5, y, -(fit(z, z.x0 + 45, z.x0 + 46) - 0.7), PAL.white)
}

const DRUM = { r: 1.25, len: 14, x0: -24.5 }

/** Where the composting drum lies: along the open side of the insect deck. */
function drumAxis(z) {
  return { x: DRUM.x0 + DRUM.len / 2, y: z.y0 + 0.55 + DRUM.r, z: -(fit(z, DRUM.x0, DRUM.x0 + DRUM.len) - 1.5 - DRUM.r) }
}

/** The drum itself, a mesh of its own because it turns: lifter bars and riding rings show the motion. */
function buildDrum(z, M) {
  const S = solidKit()
  S.light(...ROOM_LIGHT.insects)
  S.tube(DRUM.r, DRUM.len, 0, 0, 0, PAL.leafDeep, 'x', 24)
  for (const x of [-DRUM.len / 2 + 2.2, DRUM.len / 2 - 2.2]) S.tube(DRUM.r + 0.12, 0.34, x, 0, 0, PAL.steel, 'x', 24)
  S.tube(DRUM.r + 0.16, 0.22, 0.6, 0, 0, PAL.steelDark, 'x', 24) // girth gear
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2
    const by = Math.cos(a) * (DRUM.r + 0.03)
    const bz = Math.sin(a) * (DRUM.r + 0.03)
    S.beam([-DRUM.len / 2 + 0.3, by, bz], [DRUM.len / 2 - 0.3, by, bz], 0.14, 0.14, k % 2 ? PAL.leaf : PAL.leafLight)
  }
  const drum = mesh(S.geometry(), M.paint)
  const at = drumAxis(z)
  drum.position.set(at.x, at.y, at.z)
  return drum
}

/** Insect and compost loop: towers of black-soldier-fly crates, the hopper, the drum's cradles, the heap. */
function addInsects(S, z, rng) {
  const y = z.y0
  const at = drumAxis(z)
  const xa = DRUM.x0
  const xb = DRUM.x0 + DRUM.len
  // Cradles and drive under the drum.
  for (const x of [xa + 2.2, xb - 2.2]) {
    S.box(0.7, 0.5, 3.0, x, y, at.z, PAL.steelDark)
    for (const sz of [-0.95, 0.95]) S.tube(0.3, 0.5, x, y + 0.62, at.z + sz, PAL.steel, 'x', 10)
  }
  S.box(1.1, 0.8, 0.8, at.x + 0.6, y, at.z + 1.9, PAL.container[0])
  // Feed hopper at the after end, on four legs, with its chute into the drum.
  S.frame(xa - 1.9, y, at.z, Math.PI / 4)
  S.cyl(0.42, 1.5, 0, 1.3, 0, PAL.yellow, 4, 0, 3.6)
  S.frame()
  for (const sx of [-0.9, 0.9]) for (const sz of [-0.9, 0.9]) S.box(0.1, 2.8, 0.1, xa - 1.9 + sx, y, at.z + sz, PAL.steelDark)
  S.beam([xa - 1.9, y + 1.35, at.z], [xa + 0.2, at.y, at.z], 0.5, 0.5, PAL.yellow)
  // Finished compost: a belt up from the drum mouth and the heap under its end.
  S.beam([xb - 0.2, y + 0.5, at.z], [xb + 3.6, y + 2.0, at.z], 0.7, 0.12, PAL.rope)
  for (const x of [xb + 1.2, xb + 3.3]) S.box(0.08, 0.9 + (x - xb) * 0.3, 0.7, x, y, at.z, PAL.steelDark)
  S.cyl(2.1, 1.35, xb + 4.6, y, at.z + 0.2, PAL.soil, 14, 0, 0.08)
  S.cyl(1.3, 0.8, xb + 6.6, y, at.z + 1.4, PAL.soil, 12, 0, 0.1)

  // Towers of rearing crates on pallets, in blocks either side of the drum.
  const bin = [PAL.orange, 0xd2631f]
  for (const [x0, cols] of [[z.x0 + 1.2, 8], [xb + 9.2, 9]]) {
    const edge = fit(z, x0, x0 + cols * 1.55)
    for (let i = 0; i < cols; i++) {
      for (let j = 0; j < 4; j++) {
        const x = x0 + 0.6 + i * 1.55
        const zc = -(edge - 1.9 - j * 1.35)
        const n = j === 0 ? 4 + Math.floor(rng() * 3) : 7
        S.box(1.2, 0.14, 1.0, x, y, zc, PAL.rope)
        for (let k = 0; k < n; k++) S.box(1.2, 0.3, 1.0, x, y + 0.14 + k * 0.33, zc, bin[k % 2])
        S.box(1.08, 0.05, 0.88, x, y + 0.14 + n * 0.33 - 0.03, zc, PAL.soil)
      }
    }
  }
  S.person(z.x0 + 6.2, y, -(fit(z, z.x0 + 5, z.x0 + 7) - 0.8), PAL.sand)
  S.person(xb + 5.2, y, at.z - 2.4, PAL.steelDark)
}

/** Cold stores: a row of white insulated boxes, cold-blue light at their doors, pallets in the aisle. */
function addCold(S, z, rng) {
  const y = z.y0
  const n = 5
  const len = 7.4
  const pitch = (z.length - 1) / n
  for (let i = 0; i < n; i++) {
    const xc = z.x0 + 0.5 + (i + 0.5) * pitch
    const front = -(fit(z, xc - len / 2, xc + len / 2) - 2.4)
    const xd = xc - 1.3 // middle of the doorway
    S.box(len + 0.1, 0.12, 5.7, xc, y, front + 2.8, PAL.hazeDark)
    S.box(len, 2.74, 5.6, xc, y + 0.12, front + 2.8, PAL.white)
    for (let k = 1; k < 6; k++) S.box(0.03, 2.74, 0.02, xc - len / 2 + (k * len) / 6, y + 0.12, front - 0.01, PAL.hazeLight) // panel joints
    // The doorway is framed in light. Every other room stands open and shows its cold inside.
    const open = i % 2 === 0
    if (open) S.box(2.4, 2.3, 0.04, xd, y + 0.12, front - 0.02, COLD_BLUE, 1.0)
    S.box(2.4, 2.3, 0.08, open ? xd + 2.5 : xd, y + 0.12, front - (open ? 0.12 : 0.04), PAL.hazeLight)
    for (const sx of [-1.28, 1.28]) S.box(0.16, 2.46, 0.1, xd + sx, y + 0.12, front - 0.05, COLD_BLUE, 2.6)
    S.box(2.72, 0.16, 0.1, xd, y + 2.42, front - 0.05, COLD_BLUE, 2.6)
    S.box(3.0, 0.02, 1.5, xd, y, front - 0.8, COLD_BLUE, open ? 0.5 : 0.25) // the light it throws on the floor
    S.box(0.34, 0.2, 0.06, xd - 1.75, y + 1.5, front - 0.03, STATUS_GREEN, 1.8)
    // Pallets of white fish boxes and green crates waiting at the door.
    for (let k = 0; k < 2; k++) {
      const x = xc + 1.9 + k * 1.45
      const zc = front - 0.9
      S.box(1.2, 0.14, 1.0, x, y, zc, PAL.wood)
      const high = 2 + Math.floor(rng() * 3)
      for (let h = 0; h < high; h++) S.box(1.14, 0.3, 0.94, x, y + 0.14 + h * 0.32, zc, open ? PAL.white : h % 2 ? PAL.leaf : PAL.leafDeep)
    }
  }
  const xt = z.x0 + 0.5 + 2.5 * pitch - 1.6
  const zt = -(fit(z, xt - 1, xt + 1) - 1.0)
  addPalletTruck(S, xt, y, zt, 0.2)
  S.person(xt - 1.3, y, zt + 0.1, PAL.container[0])
  S.person(z.x0 + 0.5 + 0.5 * pitch - 0.2, y, -(fit(z, z.x0 + 3, z.x0 + 6) - 1.5), PAL.white)
}

/** A green cross (never a red one), flat on the floor or standing, facing port. */
function addCross(S, x, y, z, size, upright, emit) {
  const t = size * 0.32
  if (upright) {
    S.box(size, t, 0.08, x, y + (size - t) / 2, z, PAL.leaf, emit)
    S.box(t, size, 0.08, x, y, z, PAL.leaf, emit)
  } else {
    S.box(size, 0.03, t, x, y, z, PAL.leaf, emit)
    S.box(t, 0.03, size, x, y, z, PAL.leaf, emit)
  }
}

/** Clinic and classrooms: white rooms open to the cutaway, beds, desks facing a lit screen. */
function addClinic(S, z) {
  const y = z.y0
  const bay = (z.length - 1) / 6
  const blanket = 0xcfe9d4
  for (let i = 0; i < 6; i++) {
    const xa = z.x0 + 0.5 + i * bay
    const xc = xa + bay / 2
    const edge = fit(z, xa, xa + bay)
    const front = -(edge - 0.5)
    // White floor and the partition at the forward end of the room.
    S.box(bay, 0.04, edge + 0.5, xc, y, (1 + front) / 2, PAL.white)
    S.box(0.1, 2.9, edge - 1.3, xa + bay - 0.05, y, (1 - (edge - 2.3)) / 2, PAL.white)
    if (i === 0) {
      // Reception: the cross on the floor and on a sign, a desk, chairs.
      addCross(S, xc + 0.3, y + 0.04, front + 1.6, 2.2, false, 0.35)
      S.box(1.5, 1.5, 0.1, xc - 1.6, y + 0.5, front + 0.5, PAL.white)
      S.box(0.1, 0.5, 0.1, xc - 1.6, y, front + 0.5, PAL.steel)
      addCross(S, xc - 1.6, y + 0.72, front + 0.43, 1.06, true, 2.4)
      S.box(2.2, 1.0, 0.7, xc + 0.6, y, front + 3.9, PAL.white)
    } else if (i <= 2) {
      // Ward: beds with their heads inboard.
      for (let k = 0; k < 3; k++) {
        const x = xa + 1.0 + k * 1.9
        const zc = front + 1.6
        S.box(0.95, 0.5, 2.05, x, y + 0.04, zc, PAL.white)
        S.box(0.9, 0.12, 1.4, x, y + 0.54, zc - 0.3, blanket)
        S.box(0.7, 0.14, 0.42, x, y + 0.54, zc + 0.75, PAL.white)
        S.box(0.95, 0.5, 0.06, x, y + 0.54, zc + 1.02, PAL.hazeLight)
        S.box(0.04, 1.7, 0.04, x + 0.6, y, zc + 0.9, PAL.steel)
      }
    } else if (i === 3) {
      // Consulting room: couch, desk, a cabinet of supplies.
      S.box(0.8, 0.7, 1.9, xa + 1.2, y + 0.04, front + 1.5, PAL.hazeLight)
      S.box(0.76, 0.1, 1.86, xa + 1.2, y + 0.74, front + 1.5, blanket)
      S.box(1.6, 0.75, 0.8, xa + 3.8, y + 0.04, front + 1.3, PAL.white)
      S.box(0.5, 0.34, 0.06, xa + 3.8, y + 0.86, front + 1.3, 0xbfe6ff, 1.6)
      S.box(1.0, 1.9, 0.5, xa + 4.9, y + 0.04, front + 3.6, PAL.white)
    } else {
      // Classroom: desks face the screen at the forward end, which is turned to the open side.
      for (let k = 0; k < 3; k++) {
        for (let r = 0; r < 2; r++) {
          const x = xa + 1.0 + k * 1.5
          const zc = front + 1.0 + r * 1.5
          S.box(0.6, 0.05, 1.15, x, y + 0.74, zc, PAL.wood)
          for (const sz of [-0.5, 0.5]) S.box(0.05, 0.74, 0.05, x + 0.2, y, zc + sz, PAL.steel)
          S.box(0.4, 0.44, 1.0, x - 0.55, y + 0.04, zc, PAL.container[0])
        }
      }
      S.box(0.08, 1.5, 2.5, xa + bay - 0.8, y + 0.7, front + 1.7, 0xbfe6ff, 1.9, 0.6)
      S.box(0.1, 0.7, 0.1, xa + bay - 0.8, y, front + 1.7, PAL.steel)
    }
  }
  S.person(z.x0 + 5.6, y, -(fit(z, z.x0 + 4, z.x0 + 6) - 3.2), PAL.white)
  S.person(z.x0 + 0.5 + 2.5 * bay, y, -(fit(z, z.x0 + 14, z.x0 + 17) - 3.6), PAL.white)
  S.person(z.x0 + 0.5 + 4 * bay + 4.6, y, -(fit(z, z.x0 + 28, z.x0 + 31) - 1.9), PAL.sand)
}

// ----------------------------------------------------------------- third deck

/** Electric drive room: a motor and its converter over each pod, the main switchboard across the after end. */
function addDrive(S, z) {
  const y = z.y0
  const xc = UNDER.pods[0].x
  for (const pod of UNDER.pods) {
    const zc = pod.z
    S.box(6.4, 0.3, 2.9, xc, y, zc, PAL.steelDark)
    S.tube(1.15, 3.0, xc - 1.2, y + 1.5, zc, PAL.container[0], 'x', 20)
    S.tube(0.8, 0.5, xc - 2.95, y + 1.5, zc, PAL.steel, 'x', 16)
    S.tube(0.3, 0.9, xc + 0.7, y + 1.5, zc, PAL.steel, 'x', 10)
    S.box(1.9, 0.5, 1.5, xc - 1.2, y + 2.6, zc, PAL.steel) // cooler
    S.box(1.9, 2.3, 2.5, xc + 2.1, y + 0.3, zc, PAL.battery) // converter
    for (let k = 0; k < 3; k++) {
      S.box(0.5, 1.3, 0.05, xc + 1.5 + k * 0.6, y + 0.6, zc - 1.27, PAL.steel)
      S.box(0.14, 0.14, 0.06, xc + 1.5 + k * 0.6, y + 2.15, zc - 1.27, k === 1 ? AMBER : STATUS_GREEN, 2.4)
    }
    // Power comes down from the battery hall in an orange duct.
    S.box(0.3, 2.0, 0.3, xc + 2.1, y + 2.6, zc, PAL.orange)
    S.box(z.x1 - xc - 2.1, 0.22, 0.5, (z.x1 + xc + 2.1) / 2, y + 4.5, zc, PAL.orange)
  }
  // Main switchboard: a wall of cabinets facing forward.
  const n = 10
  for (let k = 0; k < n; k++) {
    const zc = (k - (n - 1) / 2) * 0.92
    S.box(0.8, 2.25, 0.88, z.x0 + 0.65, y, zc, PAL.battery)
    S.box(0.05, 0.9, 0.6, z.x0 + 1.06, y + 0.3, zc, PAL.steel)
    S.box(0.05, 0.14, 0.14, z.x0 + 1.06, y + 1.8, zc - 0.2, STATUS_GREEN, 2.4)
    S.box(0.05, 0.14, 0.14, z.x0 + 1.06, y + 1.8, zc + 0.2, k % 4 === 2 ? AMBER : STATUS_GREEN, 2.4)
  }
  // Control desk between the two drive trains.
  S.box(2.4, 0.9, 0.9, z.x1 - 4.2, y, 0, PAL.hazeLight)
  S.box(2.2, 0.5, 0.08, z.x1 - 4.2, y + 0.95, 0.3, 0xbfe6ff, 1.5)
  S.person(z.x1 - 4.4, y, -0.9, PAL.container[0])
  S.person(xc + 3.6, y, UNDER.pods[0].z - 2.1, PAL.orange)
}

const RO = { len: 8, r: 0.15, high: 6, deep: 2, pitchY: 0.36, pitchZ: 0.5 }

/** One rack of reverse-osmosis pressure vessels: white tubes six high, blue end caps, headers at both ends. */
function addRoRack(S, xa, y, zf) {
  const xc = xa + RO.len / 2
  for (let d = 0; d < RO.deep; d++) {
    for (let k = 0; k < RO.high; k++) {
      const yy = y + 0.42 + k * RO.pitchY
      const zc = zf + 0.3 + d * RO.pitchZ
      S.tube(RO.r, RO.len - 0.5, xc, yy, zc, PAL.white, 'x', 8)
      for (const sx of [-1, 1]) S.tube(RO.r + 0.03, 0.26, xc + sx * (RO.len / 2 - 0.13), yy, zc, PAL.container[0], 'x', 8)
    }
  }
  for (const x of [xa + 1.2, xc, xa + RO.len - 1.2]) {
    for (const zc of [zf, zf + 0.3 + (RO.deep - 1) * RO.pitchZ + 0.3]) S.box(0.1, 2.6, 0.1, x, y, zc, PAL.steelDark)
    S.box(0.1, 0.1, RO.deep * RO.pitchZ + 0.2, x, y + 2.5, zf + 0.55, PAL.steelDark)
  }
  // Feed header (green) at the after end, permeate header (blue) forward.
  S.cyl(0.11, 2.4, xa - 0.2, y + 0.15, zf + 0.3, PAL.leaf, 8)
  S.cyl(0.11, 2.4, xa + RO.len + 0.2, y + 0.15, zf + 0.3, PAL.water, 8)
}

/** A horizontal pump set on a skid, motor aft. */
function addPump(S, x, y, z, motor, pump) {
  S.box(2.5, 0.22, 0.9, x, y, z, PAL.steelDark)
  S.tube(0.42, 1.15, x - 0.55, y + 0.68, z, motor, 'x', 12)
  S.tube(0.14, 0.3, x + 0.15, y + 0.68, z, PAL.steel, 'x', 8)
  S.tube(0.36, 0.7, x + 0.7, y + 0.66, z, pump, 'x', 12)
  S.cyl(0.13, 0.7, x + 0.7, y + 0.9, z, pump, 8)
}

/** Desalination hall, stern to bow as the water goes: media filters, high-pressure pumps, RO racks, product tank. */
function addDesal(S, z, liftX) {
  const y = z.y0
  const walk = 1.4
  // Media filters.
  for (let k = 0; k < 3; k++) {
    const x = z.x0 + 2.2 + k * 2.9
    const zc = -(fit(z, x - 1.2, x + 1.2) - walk - 1.15)
    S.cyl(1.15, 2.2, x, y + 0.3, zc, PAL.container[0], 16)
    S.cyl(1.15, 0.3, x, y + 2.5, zc, PAL.container[0], 16, 0, 0.55)
    S.cyl(0.95, 0.3, x, y, zc, PAL.steelDark, 12)
    S.cyl(0.1, 0.5, x, y + 2.7, zc, PAL.leaf, 8)
  }
  const zh = -(fit(z, z.x0 + 1, z.x0 + 9) - walk - 1.15)
  S.tube(0.1, 9.2, z.x0 + 5.4, y + 3.0, zh, PAL.leaf, 'x', 8)
  // Two high-pressure pump sets.
  const xp = z.x0 + 12.6
  const zp = -(fit(z, xp - 1.5, xp + 4.5) - walk - 0.5)
  addPump(S, xp, y, zp, PAL.container[0], PAL.leaf)
  addPump(S, xp + 3.1, y, zp, PAL.container[0], PAL.leaf)
  // RO racks, as many as fit before the product tank and the lift landing.
  const xr = xp + 6.2
  const racks = Math.floor((liftX - 9 - xr + 2.4) / (RO.len + 2.4))
  for (let k = 0; k < racks; k++) {
    const xa = xr + k * (RO.len + 2.4)
    addRoRack(S, xa, y, -(fit(z, xa, xa + RO.len) - walk))
  }
  // Feed line (green) low along the racks; permeate line (blue) high, ending over the product tank.
  const xe = xr + racks * (RO.len + 2.4) - 2.4
  const xt = xe + 2.8
  const zl = -(fit(z, xr, xt + 1.4) - walk - 1.7)
  S.tube(0.12, xe - xp + 1, (xe + xp - 1) / 2, y + 0.24, zl, PAL.leaf, 'x', 8)
  S.tube(0.12, xt - xr, (xt + xr) / 2, y + 2.86, zl, PAL.water, 'x', 8)
  S.cyl(1.3, 2.6, xt, y, zl + 0.4, PAL.white, 18)
  S.cyl(1.32, 0.4, xt, y + 1.4, zl + 0.4, PAL.water, 18)
  S.person(xp + 1.5, y, zp - 1.2, PAL.container[0])
  S.person(xr + RO.len + 1.2, y, -(fit(z, xr + 8, xr + 10) - 0.8), PAL.white)
}

/** Hatchery and water treatment: a field of small round tanks, drum filters, two biofilter towers. */
function addHatchery(S, z) {
  const y = z.y0
  const pitch = 2.55
  const xe = z.x1 - 19
  for (let x = z.x0 + 1.7; x < xe; x += pitch) {
    const edge = fit(z, x - 1, x + 1)
    for (let j = 0; j < 4; j++) {
      const zc = -(edge - 1.4 - 1.0 - j * pitch)
      S.cyl(1.0, 1.05, x, y, zc, PAL.steelDark, 14)
      S.disc(0.9, x, y + 1.07, zc, j % 2 ? 0x7fd4e4 : PAL.tank, 14, 0.75)
    }
    S.box(0.08, 1.5, 0.08, x + pitch / 2, y, -(edge - 1.4 - 2.0 - 0.5 * pitch + 1.27), PAL.steel)
  }
  // Supply mains over the tank rows.
  for (let j = 0; j < 3; j++) {
    const edge = fit(z, z.x0 + 1, xe)
    S.tube(0.09, xe - z.x0 - 1.5, (xe + z.x0 + 1.5) / 2, y + 1.55, -(edge - 3.65 - j * pitch), j % 2 ? PAL.leaf : PAL.water, 'x', 8)
  }
  // Drum filters: a steel box with the drum showing through the top.
  for (let k = 0; k < 3; k++) {
    const x = xe + 2.2 + k * 3.2
    const zc = -(fit(z, x - 1.2, x + 1.2) - 2.2)
    S.box(2.3, 1.3, 1.5, x, y, zc, PAL.steel)
    S.tube(0.62, 2.0, x, y + 1.3, zc, PAL.sand, 'x', 14)
    S.box(0.5, 0.6, 0.5, x + 1.0, y + 1.3, zc + 0.5, PAL.container[0])
  }
  // Biofilter towers, as tall as the deck allows.
  for (let k = 0; k < 2; k++) {
    const x = z.x1 - 6.6 + k * 3.9
    const zc = -(fit(z, x - 1.6, x + 1.6) - 3.0)
    S.cyl(1.55, 2.85, x, y, zc, PAL.white, 20)
    for (const h of [0.5, 1.9]) S.cyl(1.58, 0.3, x, y + h, zc, PAL.water, 20)
    S.cyl(0.12, 2.6, x - 1.75, y, zc, PAL.leaf, 8)
  }
  S.person(z.x0 + 12.4, y, -(fit(z, z.x0 + 11, z.x0 + 13) - 0.7), PAL.container[0])
  S.person(z.x0 + 37.6, y, -(fit(z, z.x0 + 36, z.x0 + 39) - 0.7), PAL.white)
  S.person(xe + 4.0, y, -(fit(z, xe + 3, xe + 5) - 0.8), PAL.sand)
}

/** Seed, feed and substrate stores: big bags on pallets where the deck is wide, pallet racking forward. */
function addStores(S, z, rng) {
  const y = z.y0
  const loads = [PAL.white, PAL.white, PAL.sand, PAL.wood, PAL.sand, PAL.leafDeep]
  const pick = () => loads[Math.floor(rng() * loads.length)]
  // Big bags, stepped up from the walkway so the back rows show over the front one.
  const xa = z.x0 + 1.2
  const xm = z.x0 + 20
  for (let x = xa; x < xm - 1; x += 1.45) {
    const edge = fit(z, x - 0.6, x + 0.6)
    for (let j = 0; j < 4; j++) {
      const zc = -(edge - 1.7 - j * 1.3)
      const high = j === 0 ? 1 : 2
      for (let k = 0; k < high; k++) addPallet(S, x, y + k * 1.12, zc, rng() < 0.75 ? PAL.white : PAL.sand, 0.95, 1.0, 1.0)
    }
  }
  // Sacks, stacked flat on pallets.
  for (let k = 0; k < 3; k++) {
    const x = xm + 0.4 + k * 1.5
    const zc = -(fit(z, x - 0.6, x + 0.6) - 1.7)
    S.box(1.2, 0.14, 1.0, x, y, zc, PAL.wood)
    for (let h = 0; h < 4 + k; h++) S.box(1.1 - (h % 2) * 0.1, 0.17, 0.9, x, y + 0.14 + h * 0.18, zc, h % 3 ? PAL.sand : 0xb8ae93)
  }
  // Pallet racking: blue frames, orange beams, three levels of loads.
  const bayLen = 2.8
  for (let x = xm + 5.6; x + bayLen < z.x1 - 0.6; x += bayLen) {
    const edge = fit(z, x, x + bayLen)
    const zc = -(edge - 1.9)
    if (edge < 3.2) break
    for (const sx of [0, bayLen]) for (const sz of [-0.5, 0.5]) S.box(0.09, 2.95, 0.09, x + sx, y, zc + sz, PAL.container[0])
    for (const h of [1.12, 2.16]) for (const sz of [-0.5, 0.5]) S.box(bayLen, 0.1, 0.06, x + bayLen / 2, y + h - 0.1, zc + sz, PAL.orange)
    for (const h of [0, 1.12, 2.16]) {
      for (const sx of [0.72, 2.08]) {
        if (rng() < 0.12) continue
        S.box(1.2, 0.12, 1.0, x + sx, y + h, zc, PAL.wood)
        S.box(1.05, 0.52 + rng() * 0.26, 0.9, x + sx, y + h + 0.12, zc, pick())
      }
    }
  }
  addPalletTruck(S, xm + 3.6, y, -(fit(z, xm + 3, xm + 5) - 0.9), -0.3)
  S.person(xm + 2.5, y, -(fit(z, xm + 2, xm + 3) - 0.8), PAL.orange)
  S.person(z.x0 + 44, y, -(fit(z, z.x0 + 43, z.x0 + 45) - 0.75), PAL.hazeDark)
}

// ----------------------------------------------------------------- the hold

const BOX20 = { l: 6.06, w: 2.44, h: 2.59, gap: 0.84 }

/** One 20-foot battery container: louvre, doors, status light, and the orange feeder up its face. */
function addBatteryBox(S, x, y, zc) {
  const face = zc - BOX20.w / 2
  S.box(BOX20.l, BOX20.h - 0.06, BOX20.w, x, y, zc, PAL.battery)
  S.box(BOX20.l + 0.02, 0.16, BOX20.w + 0.02, x, y, zc, PAL.steel)
  S.box(1.2, 1.5, 0.06, x + 1.9, y + 0.55, face, PAL.steel)
  S.box(1.6, 2.1, 0.04, x - 0.6, y + 0.3, face, PAL.hazeLight)
  S.box(0.34, 0.34, 0.08, x - 2.55, y + 1.95, face, STATUS_GREEN, 2.8)
  S.box(0.2, BOX20.h, 0.14, x - 2.0, y, face - 0.07, PAL.orange)
}

/** Battery hall: containers two high in rows along the open side, orange busbars, converters forward. */
function addBatteryHall(S, z, liftX) {
  const y = z.y0 + 0.14
  const pitch = BOX20.l + BOX20.gap
  const stacks = Math.floor((liftX - 3 - z.x0 - 0.8 + BOX20.gap) / pitch)
  const top = y + 2 * BOX20.h
  const bus = top + 0.12 // busbars run just over the stacks
  const bars = [0, 0] // where the busbar of each row ends up at the forward end
  for (let i = 0; i < stacks; i++) {
    const x = z.x0 + 0.8 + BOX20.l / 2 + i * pitch
    // The rows step out with the hull, two stacks at a time.
    const g = Math.floor(i / 2) * 2
    const xa = z.x0 + 0.8 + g * pitch
    const edge = fit(z, xa, Math.min(xa + 2 * pitch, liftX - 3))
    for (let r = 0; r < 2; r++) {
      const zc = -(edge - 0.45 - BOX20.w / 2) + r * (BOX20.w + 1.7)
      S.box(BOX20.l + 0.2, 0.14, BOX20.w + 0.2, x, z.y0, zc, PAL.steelDark)
      for (let k = 0; k < 2; k++) addBatteryBox(S, x, y + k * BOX20.h, zc)
      bars[r] = zc - BOX20.w / 2 + 0.25
      S.box(pitch, 0.18, 0.5, x, bus, bars[r], PAL.orange)
    }
  }
  // The two rows are tied at their forward end. The trunk then runs on from the inboard row, which
  // takes it clear of the lift shaft, and crosses to the converters forward of the shaft.
  const xs = z.x0 + 0.8 + stacks * pitch - BOX20.gap / 2
  const xk = liftX + LIFT.half + 0.75
  const xv = liftX + 3.2
  const zv = -(fit(z, xv, z.x1 - 1) - 1.3)
  const converters = Math.min(6, Math.floor((z.x1 - 1 - xv - 0.8) / 1.3) + 1)
  const xl = xv + 0.8 + (converters - 1) * 1.3
  S.box(0.5, 0.18, bars[1] - bars[0] + 0.5, xs - 0.25, bus, (bars[0] + bars[1]) / 2, PAL.orange)
  S.box(xk - xs + 0.25, 0.18, 0.5, (xk + xs + 0.25) / 2, bus, bars[1], PAL.orange)
  S.box(0.5, 0.18, bars[1] - zv - 0.3 + 0.5, xk, bus, (bars[1] + zv + 0.3) / 2, PAL.orange)
  S.box(xl - xk + 0.5, 0.18, 0.5, (xl + xk) / 2, bus, zv + 0.3, PAL.orange)
  // Converters and transformers at the forward end, status lights on every door.
  for (let k = 0; k < converters; k++) {
    const x = xv + 0.8 + k * 1.3
    S.box(1.2, 2.4, 1.0, x, z.y0, zv, PAL.hazeLight)
    S.box(0.9, 1.2, 0.05, x, z.y0 + 0.4, zv - 0.5, PAL.steel)
    S.box(0.16, 0.16, 0.06, x - 0.3, z.y0 + 1.95, zv - 0.5, k === 3 ? AMBER : STATUS_GREEN, 2.6)
    S.box(0.24, bus - z.y0 - 2.4, 0.24, x, z.y0 + 2.4, zv + 0.3, PAL.orange)
  }
  for (let k = 0; k < 2; k++) {
    const x = xv + 2.2 + k * 4.2
    S.box(2.8, 2.1, 1.9, x, z.y0, zv + 3.2, PAL.container[0])
    for (let f = 0; f < 7; f++) S.box(0.06, 1.5, 2.2, x - 1.05 + f * 0.35, z.y0 + 0.3, zv + 3.2, PAL.steelDark)
    for (const sx of [-0.7, 0, 0.7]) S.cyl(0.1, 0.55, x + sx, z.y0 + 2.1, zv + 3.2, PAL.mushroom, 8)
  }
  // Fire-suppression bottles by the after bulkhead.
  for (let k = 0; k < 5; k++) S.cyl(0.2, 1.6, z.x0 + 0.45, z.y0, 2.2 + k * 0.5, PAL.red, 8)
  S.person(xv - 1.4, z.y0, zv - 0.4, PAL.orange)
  S.person(z.x0 + 20.2, z.y0, -(fit(z, z.x0 + 19, z.x0 + 21) - 0.35) + BOX20.w + 0.8, PAL.white)
}

const TANK = { r: 4.5, h: 4.5, water: 4.15, fish: 80 }

/** Seven fish tanks, staggered so the far row shows through the gaps of the near one. Each is [x, z]. */
function fishTankSpots(z) {
  const pitch = z.length / 4
  const mid = (z.x0 + z.x1) / 2
  const spots = []
  for (const k of [-1.5, -0.5, 0.5, 1.5]) {
    const x = mid + k * pitch
    spots.push([x, -(fit(z, x - TANK.r, x + TANK.r) - 0.9 - TANK.r)])
  }
  for (const k of [-1, 0, 1]) spots.push([mid + k * pitch, 3.6])
  return spots
}

/** The solid parts of the fish hall: tank plinths, staves and rims, the mains, the feed silo. */
function addFishHall(S, z, spots) {
  const y = z.y0
  const rim = new THREE.TorusGeometry(TANK.r + 0.05, 0.13, 6, 40).rotateX(Math.PI / 2)
  const at = new THREE.Matrix4()
  for (const [x, zc] of spots) {
    S.cyl(TANK.r + 0.12, 0.5, x, y, zc, PAL.steelDark, 32)
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2
      S.box(0.16, TANK.h, 0.16, x + Math.cos(a) * (TANK.r + 0.05), y, zc + Math.sin(a) * (TANK.r + 0.05), PAL.steel, 0, -a)
    }
    S.add(rim, at.makeTranslation(x, y + TANK.h, zc), PAL.steel)
    S.add(rim, at.makeTranslation(x, y + TANK.h * 0.5, zc), PAL.steel)
    // Each tank has its supply (green) and its drain (blue) on the walkway side.
    S.cyl(0.14, TANK.h - 0.2, x - 1.1, y, zc - TANK.r - 0.28, PAL.leaf, 8)
    S.cyl(0.18, 0.9, x + 1.1, y, zc - TANK.r - 0.3, PAL.water, 8)
  }
  // Two mains along the open side.
  for (let i = 0; i < 4; i++) {
    const xa = i === 0 ? z.x0 + 5.4 : spots[i - 1][0]
    const xb = i === 3 ? z.x1 - 0.6 : spots[i][0]
    const zm = -(fit(z, xa, xb) - 0.38)
    S.tube(0.2, xb - xa, (xa + xb) / 2, y + 0.3, zm, PAL.water, 'x', 10)
    S.tube(0.15, xb - xa, (xa + xb) / 2, y + 0.78, zm, PAL.leaf, 'x', 10)
  }
  // Feed silo on legs at the after end, with its auger up to the first tank.
  const xs = z.x0 + 2.6
  const zs = -(fit(z, xs - 1.6, xs + 1.6) - 2.2)
  S.cyl(1.4, 2.6, xs, y + 2.0, zs, PAL.white, 18)
  S.cyl(0.25, 1.2, xs, y + 0.8, zs, PAL.white, 18, 0, 5.6)
  S.cyl(1.42, 0.35, xs, y + 3.3, zs, PAL.orange, 18)
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + (i * Math.PI) / 2
    S.box(0.12, 2.3, 0.12, xs + Math.cos(a) * 1.25, y, zs + Math.sin(a) * 1.25, PAL.steelDark)
  }
  S.beam([xs + 0.2, y + 0.9, zs], [spots[0][0] - 2.2, y + TANK.h + 0.1, spots[0][1] - 1.5], 0.2, 0.2, PAL.orange)
  S.person(z.x0 + 6.6, y, -(fit(z, z.x0 + 6, z.x0 + 7) - 1.2), PAL.orange)
  S.person(spots[1][0] + 7.6, y, -(fit(z, spots[1][0] + 7, spots[1][0] + 8) - 1.5), PAL.white)
}

/** The water of the fish tanks: a see-through body and a brighter surface. Under the sea's level, so drawn before it. */
function buildTankWater(z, spots, M) {
  const walls = []
  const tops = []
  for (const [x, zc] of spots) {
    walls.push(new THREE.CylinderGeometry(TANK.r, TANK.r, TANK.water - 0.5, 40, 1, true).translate(x, z.y0 + 0.5 + (TANK.water - 0.5) / 2, zc))
    tops.push(new THREE.CircleGeometry(TANK.r, 40).rotateX(-Math.PI / 2).translate(x, z.y0 + TANK.water, zc))
  }
  const g = new THREE.Group()
  g.add(mesh(mergePlain(walls), M.tankWater, { receive: false, order: 2 }))
  g.add(mesh(mergePlain(tops), M.tankSurface, { receive: false, order: 2 }))
  return g
}

/** Joins plain geometries (position and normal only) into one. */
function mergePlain(list) {
  const pos = []
  const nor = []
  const idx = []
  for (const g of list) {
    const base = pos.length / 3
    const P = g.attributes.position.array
    const N = g.attributes.normal.array
    for (let i = 0; i < P.length; i++) {
      pos.push(P[i])
      nor.push(N[i])
    }
    for (let i = 0; i < g.index.count; i++) idx.push(base + g.index.getX(i))
  }
  const out = new THREE.BufferGeometry()
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
  out.setIndex(idx)
  return out
}

/** One fish, 0.6 m long, nose toward +x. */
function fishGeometry() {
  const S = solidKit()
  S.light(...ROOM_LIGHT.fish)
  const body = new THREE.OctahedronGeometry(1, 0)
  S.add(body, new THREE.Matrix4().makeScale(0.26, 0.085, 0.045).setPosition(0.04, 0, 0), 0xffffff)
  S.add(body, new THREE.Matrix4().makeScale(0.1, 0.1, 0.012).setPosition(-0.24, 0, 0), 0xffffff)
  return S.geometry()
}

/** Shoals that circle their tank: every fish keeps its own radius, depth and pace. */
function buildFish(z, spots, M, rng) {
  const count = spots.length * TANK.fish
  const fish = new THREE.InstancedMesh(fishGeometry(), M.paint, count)
  fish.frustumCulled = false // they move: the bounds taken at the first frame would go stale
  const lanes = new Float32Array(count * 6) // centre x, centre z, radius, depth, phase, angular speed
  const colour = new THREE.Color()
  for (let i = 0; i < count; i++) {
    const tank = Math.floor(i / TANK.fish)
    const [x, zc] = spots[tank]
    const r = 0.9 + Math.sqrt(rng()) * (TANK.r - 1.5)
    const turn = tank % 2 ? -1 : 1
    lanes.set([x, zc, r, z.y0 + 0.9 + rng() * (TANK.water - 1.5), rng() * Math.PI * 2, (turn * (0.55 + rng() * 0.3)) / r], i * 6)
    fish.setColorAt(i, colour.set(rng() < 0.25 ? PAL.hazeLight : PAL.white))
  }
  const m = new THREE.Matrix4()
  function swim(t) {
    for (let i = 0; i < count; i++) {
      const k = i * 6
      const a = lanes[k + 4] + lanes[k + 5] * t
      const r = lanes[k + 2]
      // Nose along the direction of travel.
      m.makeRotationY(-(a + (lanes[k + 5] > 0 ? Math.PI / 2 : -Math.PI / 2)))
      m.setPosition(lanes[k] + Math.cos(a) * r, lanes[k + 3] + Math.sin(a * 3 + k) * 0.12, lanes[k + 1] + Math.sin(a) * r)
      fish.setMatrixAt(i, m)
    }
    fish.instanceMatrix.needsUpdate = true
  }
  return { fish, swim }
}

const WATER_TANK = { r: 2.2, h: 5.0, pitch: 4.75 }

/** Fresh-water tanks: tall blue cylinders (about 1,000 m3 between them) on a common manifold. */
function addWaterTanks(S, z) {
  const y = z.y0
  let last = null
  for (let x = z.x0 + 2.6; x + WATER_TANK.r < z.x1; x += WATER_TANK.pitch) {
    const zc = Math.min(0, -(fit(z, x - WATER_TANK.r, x + WATER_TANK.r) - 0.4 - WATER_TANK.r))
    for (const side of zc < -WATER_TANK.r - 0.15 ? [1, -1] : [1]) {
      const zt = side * zc
      S.cyl(WATER_TANK.r, WATER_TANK.h, x, y + 0.2, zt, PAL.water, 20)
      S.cyl(WATER_TANK.r + 0.03, 0.3, x, y + 3.4, zt, PAL.white, 20)
      S.cyl(WATER_TANK.r * 0.8, 0.2, x, y, zt, PAL.steelDark, 12)
      S.cyl(WATER_TANK.r, 0.25, x, y + 0.2 + WATER_TANK.h, zt, PAL.water, 20, 0, 0.5)
    }
    // Level gauge and outlet valve on the walkway side, and the manifold from tank to tank.
    const face = zc - WATER_TANK.r
    S.box(0.14, 3.6, 0.08, x - 0.6, y + 0.8, face - 0.03, PAL.white, 0.9)
    S.cyl(0.13, 0.55, x, y + 0.2, face - 0.25, PAL.leaf, 8)
    S.box(0.34, 0.34, 0.1, x, y + 0.72, face - 0.25, PAL.red)
    if (last) S.beam([last[0], y + 0.42, last[1] - 0.25], [x, y + 0.42, face - 0.25], 0.26, 0.26, PAL.leaf)
    last = [x, face]
  }
  S.person(z.x0 + 5.0, y, -(fit(z, z.x0 + 4, z.x0 + 6) - 0.7), PAL.container[0])
}

// ----------------------------------------------------------------- the lift

/** The goods lift: an open steel shaft at the port edge, from the hold floor up to the flight deck. */
function addLiftShaft(S, x, zc, yBottom, yTop, floors) {
  const h = LIFT.half
  for (const sx of [-h, h]) for (const sz of [-h, h]) S.box(0.16, yTop - yBottom, 0.16, x + sx, yBottom, zc + sz, PAL.steelDark)
  const rings = [...floors, ...floors.map((f) => f + 2.6), yTop - 0.16]
  for (const y of rings) {
    for (const s of [-h, h]) {
      S.box(2 * h, 0.14, 0.12, x, y, zc + s, PAL.steelDark)
      S.box(0.12, 0.14, 2 * h, x + s, y, zc, PAL.steelDark)
    }
  }
  // Bracing on the inboard face only: the open side stays clear to show the car.
  for (let y = yBottom; y + 3 < yTop; y += 3.25) {
    S.beam([x - h, y, zc + h], [x + h, y + 3.25, zc + h], 0.08, 0.08, PAL.steel)
  }
  S.box(2 * h + 0.3, 0.5, 2 * h + 0.3, x, yTop - 0.5, zc, PAL.yellow)
}

function buildLiftCar(M) {
  const S = solidKit()
  S.light(0xfff0d8, 0.3)
  const w = 2 * LIFT.half - 0.4
  S.box(w, 0.14, w, 0, 0, 0, PAL.steelDark)
  S.box(w, 0.12, w, 0, LIFT.car - 0.12, 0, PAL.yellow)
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) S.box(0.08, LIFT.car, 0.08, (sx * w) / 2, 0, (sz * w) / 2, PAL.yellow)
  S.box(w, LIFT.car - 0.3, 0.05, 0, 0.14, w / 2, PAL.hazeLight)
  S.box(w * 0.7, 0.1, 0.1, 0, LIFT.car - 0.3, 0, PAL.ledWarm, 2.2)
  S.box(1.2, 0.14, 1.0, 0.2, 0.14, 0.2, PAL.wood)
  S.box(1.1, 0.8, 0.9, 0.2, 0.28, 0.2, PAL.orange)
  S.person(-0.6, 0.14, -0.3, PAL.white)
  return mesh(S.geometry(), M.paint)
}

/** Height of the lift car at time t: it calls at every deck on the way up and on the way down. */
function liftSchedule(floors) {
  const order = [2, 3, 2, 1, 0, 1].map((i) => floors[i])
  const legs = order.map((y, i) => Math.abs(order[(i + 1) % order.length] - y) / LIFT.speed)
  const total = legs.reduce((a, b) => a + b + LIFT.dwell, 0)
  return (t) => {
    let u = ((t % total) + total) % total
    for (let i = 0; i < order.length; i++) {
      if (u < LIFT.dwell) return order[i]
      u -= LIFT.dwell
      if (u < legs[i]) return order[i] + (order[(i + 1) % order.length] - order[i]) * smooth(u / legs[i])
      u -= legs[i]
    }
    return order[0]
  }
}

// ----------------------------------------------------------------- assembly

/**
 * Build the inside of the ship. Returns { group, update(state, dt), anchors }.
 * The group is only shown while the hull is open.
 */
export function buildInterior(stage) {
  const { mats, G } = stage
  const group = new THREE.Group()
  group.name = 'interior'
  const M = interiorMaterials(mats)
  const zones = zoneBoxes()
  const zone = Object.fromEntries(zones.map((z) => [z.id, z]))

  // The lift stands in the hangar's middle cross aisle, at the port edge of the hold floor;
  // every deck above is slotted from its open edge in to the shaft.
  const floors = ['battery', 'desal', 'mushrooms', 'hangarFarm'].map((id) => zone[id].y0)
  const liftX = crossAisleX(zone.hangarFarm, 2)
  const liftZ = -(plateEdge(liftX, floors[0]) - 0.2 - LIFT.half)
  const slot = { x0: liftX - LIFT.half - 0.12, x1: liftX + LIFT.half + 0.12, z: liftZ + LIFT.half + 0.12 }

  group.add(buildStructure(zones, M, G, slot))

  const S = solidKit()
  const tanks = fishTankSpots(zone.fish)
  const furnish = {
    dock: addDock,
    nursery: addNursery,
    quarters: addQuarters,
    mushroom: (S, z, rng) => addMushrooms(S, z, rng, liftX),
    insects: addInsects,
    cold: addCold,
    clinic: addClinic,
    drive: addDrive,
    desal: (S, z) => addDesal(S, z, liftX),
    hatchery: addHatchery,
    stores: addStores,
    battery: (S, z) => addBatteryHall(S, z, liftX),
    fish: (S, z) => addFishHall(S, z, tanks),
    water: addWaterTanks,
  }
  zones.forEach((z, i) => {
    S.light(...ROOM_LIGHT[z.kind])
    furnish[z.kind]?.(S, z, seeded(4100 + i))
  })
  // People on the walkway along the open side of the hangar.
  S.light(...ROOM_LIGHT.hall)
  for (const x of [-101, -86.5, -63, -30.4, 4.2, 9.6]) S.person(x, zone.hangarFarm.y0, -(plateEdge(x, zone.hangarFarm.y0) - 0.9), x === -63 ? PAL.steelDark : PAL.container[0])
  S.light(0xfff0d8, 0.2)
  addLiftShaft(S, liftX, liftZ, floors[0], G.Y_TOP - 0.05, floors)
  group.add(mesh(S.geometry(), M.paint, { cast: true }))

  const led = buildLedFarm(zone.hangarFarm, M, seeded(77))
  group.add(led.farm)
  const hall = buildHall(zone.hangarFarm, M, seeded(311))
  for (const b of hall.bands) group.add(b.mesh)
  const lift = buildGantry(zone.hangarFarm, M)
  group.add(lift.gantry)
  const drum = buildDrum(zone.insects, M)
  group.add(drum)
  const car = buildLiftCar(M)
  car.position.set(liftX, 0, liftZ)
  group.add(car)
  const carHeight = liftSchedule(floors)

  group.add(buildTankWater(zone.fish, tanks, M))
  const shoal = buildFish(zone.fish, tanks, M, seeded(9))
  group.add(shoal.fish)

  const gantryMid = (crossAisleX(zone.hangarFarm, 2) + zone.hangarFarm.x1) / 2 + 1.5
  const gantryReach = (zone.hangarFarm.x1 - crossAisleX(zone.hangarFarm, 2)) / 2 - 5
  const glowing = [M.paint, M.tankWater, M.tankSurface]
  let shown = null
  let theme = ''
  let fitted = -1

  function update(state) {
    const open = state.cut > 0.02
    if (open !== shown) {
      shown = open
      group.visible = open
      stage.invalidateShadows(3)
    }
    if (!open) return

    if (state.theme !== theme) {
      theme = state.theme
      const dusk = theme === 'dark'
      M.uRoom.value = dusk ? 1.35 : 1
      // The stage brightens glow materials when the theme changes, but ours are made after its first
      // call: if we were built at dusk, do it here. A material the stage has already scaled is left alone.
      for (const m of glowing) if (dusk && m.emissiveIntensity === m.userData.baseGlow) m.emissiveIntensity = m.userData.baseGlow * DUSK_GLOW
    }

    // The racks follow the LED canopy of the numbers model. The plan fits none: the hangar is then an open
    // hall, and each band of it is cleared when the racks, fitted row by row from the port side, reach it.
    const share = typeof state.ledCanopy === 'number' ? clamp01(state.ledCanopy / RACK.canopy) : 0
    const blocks = Math.round(share * led.ends.length)
    if (blocks !== fitted) {
      fitted = blocks
      led.farm.geometry.setDrawRange(0, blocks ? led.ends[blocks - 1] : 0)
      led.farm.visible = blocks > 0
      lift.gantry.visible = blocks > 0
      for (const b of hall.bands) b.mesh.visible = blocks <= b.row * RACK.blocks
      stage.invalidateShadows(2)
    }

    const t = state.t
    shoal.swim(t)
    drum.rotation.x = t * 0.35
    lift.gantry.position.x = gantryMid + gantryReach * Math.sin(t * 0.035 + 0.6)
    lift.carriage.position.y = RACK.first + RACK.tier * (2 + 2 * Math.sin(t * 0.13 + 1))
    car.position.y = carHeight(t)
  }

  const anchors = {}
  for (const z of zones) anchors[z.id] = new THREE.Vector3((z.x0 + z.x1) / 2, (z.y0 + z.y1) / 2, -z.halfWidth)
  Object.assign(anchors, hall.anchors)

  return { group, update, anchors }
}
