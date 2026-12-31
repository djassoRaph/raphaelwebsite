// The link to the shore: the quay where the ship lies twice a year to sell its harvest, the harbour town
// behind it, the supply tender, and the islands off the mooring.
//
// The ship never moves in the model. In port mode the land glides in from starboard instead, with its
// mooring lines already rigged, and comes to rest against the starboard side.
import * as THREE from 'three'
import { G, hullHalfBreadth } from './shipgeom.js'
import { QUAY, quayWallZ, UNDER } from './layout.js'
import { PAL, canvasTexture, hex } from './mats.js'

const FONT = '"Big Shoulders Display", "Arial Narrow", sans-serif'
const AXIS_X = new THREE.Vector3(1, 0, 0)
const AXIS_Y = new THREE.Vector3(0, 1, 0)
const IDENTITY = new THREE.Matrix4()

// The quay (metres). The ship lies starboard side to, so everything here is at z >= WALL.
const WALL = quayWallZ() // z of the quay face
const QY = QUAY.y // quay level above the water
const X0 = QUAY.x0
const X1 = QUAY.x1
const BACK = WALL + QUAY.depth // where the quay meets the shore
const BED = UNDER.seabedY // a deep-water berth: the wall goes down as far as the strait does
const GLIDE = 700 // how far off to starboard the land waits while the ship is at sea
const EDGE = { line: 2.5, bollard: 1.4 } // safety line and bollards, metres in from the quay face
const ROAD = { z0: 52, z1: 59 } // the service road along the quay

// Mooring: [station of the fairlead on the hull, station of the bollard on the quay]. The stations keep
// the lines clear of the turbine legs, which fold up along this side and stand off as far as 11 m: the
// aftermost rotor parks between x = -133 and -112, so no line leads across there, and the tender lies astern.
const FAIRLEAD_Y = 8
const LINES = [[122, 144], [108, 128], [92, 80], [12, 0], [-10, -16], [-46, -48], [-86, -80], [-108, -112]]
// Spacer pontoons ("camels") between hull and quay: [x0, x1], in the two gaps the folded legs leave.
const CAMELS = [[-79.5, -57.5], [12, 34]]

// Food: pallets come out of the hangar side door (the packing hall is behind it) and down a conveyor to
// six refrigerated lorries; the market sells the rest on the apron, in two rows of stalls across an aisle.
const DOOR = { x0: 41, x1: 47, y0: 6.4, y1: 9.6 }
const CONVEYOR = { x: 44, ship: [6.55, 16.6], quay: [QY + 1.12, WALL + 5.2], table: 6 } // [y, z] of each end
const LORRIES = { xs: [18, 22, 26, 30, 34, 38], rear: WALL + 9.6 }
const MARKET = { x0: -46, x1: 26, stall: 4, back: [63, 77], front: [66.2, 73.8] } // rows face each other

// Water: a hose from the hull connection (clear of the folded legs) to a manifold on the quay.
const WATER = { x: -74, y: 7.6, z: WALL + 5, x0: -83, x1: -65 }
const TANKERS = [[-86, WALL + 9.4], [-78.5, WALL + 13.6]] // rear of each road tanker
// Electricity: a cable tower whose arm carries the shore cable over the gap to a socket in the plating.
const POWER = { x: -95, y: 9.4, z: WALL + 5.5, reach: 12, kiosk: -105 }
// Visitors: a stair tower on the quay and a covered ramp across to the flight-deck edge.
const VISIT = { x0: 54.3, x1: 61.5, z0: WALL + 2.5, z1: WALL + 9.5, flights: 5, rise: 2.34, bridge: 55.4, kiosk: 92 }
const QUEUE_Z = (VISIT.z0 + VISIT.z1) / 2 + 1.75 // the queue feeds the first flight of the tower
const COACHES = { xs: [64, 79, 94], z: ROAD.z1 + 2.6 }
const WALKWAY = { x: 109.3, z: 70, half: 1.25 } // the painted visitors' way: one leg up the quay, one across to the market
const PARK = { x0: 66, x1: 150, z0: WALL + 56, z1: WALL + 84 } // visitors' cars

// The back of the apron and the shore: container stacks, lamp posts, three sheds, the roads between them.
const YARD = { x0: -150, x1: -64, z0: WALL + 58, z1: WALL + 84 }
const YARD_ROWS = [3, 9.6, 16.2, 22.8].map((d) => YARD.z0 + d)
const LAMPS = { z: WALL + 52, pitch: 30, height: 11 }
const SHEDS = { spans: [[-152, -60], [-46, 46], [60, 152]], z0: BACK + 8, z1: BACK + 32, eave: 6.6, ridge: 10.2 }
const GATES = [-53, 53] // the two roads off the quay, between the sheds
const SHORE_ROAD = { z0: BACK + 38, z1: BACK + 46, x0: -1300, x1: 1100 }
const COAST = 6200 // the shore is modelled this far either way, well into the haze
const CHURCH = { x: -210, z: 388 } // the town's one landmark, in a square of its own
// Evening: two shadowless lights, over the market and over the lorries. [x, y, z], and their candela.
const POOLS = [[-10, QY + 14, 70], [38, QY + 14, WALL + 14]]
const POOL_POWER = 440
// Soft hills standing on the plain: two low rises the town climbs, a long hill down the coast, two ranges behind.
const HILLS = [
  { x: -260, z: 900, len: 1750, wid: 640, height: 36, yaw: 0.1, seed: 3 },
  { x: 760, z: 1260, len: 1500, wid: 620, height: 48, yaw: -0.22, seed: 9 },
  { x: -2700, z: 640, len: 2500, wid: 900, height: 74, yaw: 0.33, seed: 41 },
  { x: -900, z: 2250, len: 5400, wid: 1350, height: 150, yaw: 0.06, seed: 17, nu: 64 },
  { x: -1500, z: 3400, len: 7400, wid: 1800, height: 240, yaw: -0.04, seed: 29, nu: 64 },
]

// The supply tender: a 35 m refrigerated workboat. Positions are [x, z] of its middle.
const TENDER = { length: 35, beam: 8.5, sea: [-179, 7], quay: [-152.5, WALL - 5.45], leave: 900 }

// Islands off the mooring, for the harvest scene. The ship lies in the strait, bow to the current.
const ISLES = [
  { x: -760, z: 1790, len: 2150, wid: 540, height: 86, yaw: 0.14, seed: 11 },
  { x: -2250, z: 2480, len: 3300, wid: 760, height: 150, yaw: -0.08, seed: 23 },
  { x: -610, z: 1440, len: 330, wid: 170, height: 24, yaw: 0.3, seed: 5, light: true },
]

// Deep water seen from above, as the stage paints it below the horizon. What stands in the water sinks into it.
const DEEP_WATER = { light: 0x0a3347, dark: 0x040b14 }
// The wet wall just under the surface, as a multiple of the deep-water colour.
const DEEP_TOP = new THREE.Color(2.6, 1.5, 1.2)

const clamp01 = (t) => Math.max(0, Math.min(1, t))
const lerp = (a, b, t) => a + (b - a) * t
const smoothstep = (a, b, x) => {
  const t = clamp01((x - a) / (b - a))
  return t * t * (3 - 2 * t)
}
const easeOut = (t) => 1 - Math.pow(1 - t, 3)
const blend = (a, b, t) => new THREE.Color(a).lerp(new THREE.Color(b), t)
/** Starboard half-breadth of the shell: where a line, a hose or a gangway meets the ship. */
const shell = (x, y) => hullHalfBreadth(x, y, 1)
// Distance mutes colour before the fog does: what stands far from the berth is mixed toward the pale of the horizon.
const HAZE = new THREE.Color(0xc6d6dc)
const hazed = (colour, x, z, most = 0.8) => colour.lerp(HAZE, most * smoothstep(120, 1050, Math.hypot(x, z)))

const COL = {
  wall: blend(PAL.bootTop, PAL.steelDark, 0.6),
  wallWet: blend(PAL.bootTop, PAL.leafDeep, 0.2),
  rib: blend(PAL.steelDark, PAL.steel, 0.3),
  coping: blend(PAL.concrete, PAL.white, 0.3),
  rubber: 0x15191b,
  hawser: 0xd9d2b4,
  camel: blend(PAL.steelDark, PAL.bootTop, 0.35),
  camelDeck: blend(PAL.steel, PAL.steelDark, 0.45),
  tenderHull: 0x1f2b33,
  tenderDeck: blend(PAL.deckLane, PAL.hazeDark, 0.45),
  cabs: [PAL.container[0], PAL.red, PAL.hazeLight, PAL.leafDeep, PAL.steelDark, PAL.yellow],
  bins: [PAL.orange, PAL.container[0], PAL.sand, PAL.leafDeep, PAL.wood],
  produce: [PAL.leafLight, PAL.leaf, PAL.red, PAL.leafLight, 0xd9513a, PAL.leafDeep, PAL.orange, PAL.yellow],
  awnings: [PAL.leaf, PAL.yellow],
  clothes: [PAL.white, PAL.container[0], PAL.red, PAL.yellow, PAL.sand, PAL.leaf, PAL.steelDark, PAL.hazeLight, 0x7d5a86, PAL.wood],
  urban: blend(PAL.concrete, PAL.sand, 0.4),
  field: 0x98a283,
  fieldDry: 0xa9a482,
  hillLow: 0x86977a,
  hillHigh: 0x6a7d6c,
  asphalt: 0x596267,
  stone: blend(PAL.rock, PAL.concrete, 0.45),
  shedRoofs: [0x8d9aa0, 0xa48c7c, 0x7f9189],
  shedWalls: [PAL.hazeLight, 0xd8d2c2, PAL.hazeLight],
  walls: [0xe9e2d0, 0xd9d3c4, 0xcfc6b2, 0xe6d6b8, 0xdcdfe0, 0xc9b9a0],
  greens: [PAL.leafDeep, 0x4f7a52, 0x5d7f4e, 0x6b8a5a, 0x3f6b4a],
  cars: [PAL.white, PAL.hazeLight, PAL.steelDark, PAL.container[0], PAL.red, PAL.bootTop, PAL.sand, PAL.hazeDark, PAL.white],
  isleShore: 0xb9b39c,
  isleLow: 0x8a9b78,
  isleHigh: 0x66796a,
}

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

// ----------------------------------------------------------------- geometry kit

const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1)
const cylinders = new Map()
function unitCyl(sides, taper) {
  const key = sides + ':' + taper
  if (!cylinders.has(key)) cylinders.set(key, new THREE.CylinderGeometry(taper, 1, 1, sides))
  return cylinders.get(key)
}
const balls = new Map()
function unitBall(detail) {
  if (!balls.has(detail)) balls.set(detail, new THREE.IcosahedronGeometry(1, detail))
  return balls.get(detail)
}

/**
 * Collects painted solids into one geometry (position, normal, a colour per vertex), so a whole family
 * of parts is a single draw call. All sizes in metres; for box and cyl, y is the underside of the part.
 */
function solidKit() {
  const pos = []
  const nor = []
  const rgb = []
  const idx = []
  const m = new THREE.Matrix4()
  const nm = new THREE.Matrix3()
  const v = new THREE.Vector3()
  const p = new THREE.Vector3()
  const s = new THREE.Vector3()
  const q = new THREE.Quaternion()
  const ex = new THREE.Vector3()
  const ey = new THREE.Vector3()
  const ez = new THREE.Vector3()
  const c0 = new THREE.Color()
  const c1 = new THREE.Color()

  /**
   * Any geometry under a matrix. colorTop, if given, blends in from the bottom of the part to its top.
   * A null colour keeps the colours the geometry brings with it.
   */
  function add(geo, matrix, color, colorTop = color) {
    const base = pos.length / 3
    const P = geo.attributes.position
    const N = geo.attributes.normal
    const C = color === null ? geo.attributes.color : null
    if (!geo.boundingBox) geo.computeBoundingBox()
    const y0 = geo.boundingBox.min.y
    const dy = geo.boundingBox.max.y - y0 || 1
    if (!C) {
      c0.set(color)
      c1.set(colorTop)
    }
    nm.getNormalMatrix(matrix)
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i)
      const t = (v.y - y0) / dy
      v.applyMatrix4(matrix)
      pos.push(v.x, v.y, v.z)
      v.fromBufferAttribute(N, i).applyMatrix3(nm).normalize()
      nor.push(v.x, v.y, v.z)
      if (C) rgb.push(C.getX(i), C.getY(i), C.getZ(i))
      else rgb.push(lerp(c0.r, c1.r, t), lerp(c0.g, c1.g, t), lerp(c0.b, c1.b, t))
    }
    if (geo.index) for (let i = 0; i < geo.index.count; i++) idx.push(base + geo.index.getX(i))
    else for (let i = 0; i < P.count; i++) idx.push(base + i)
  }

  /** A box w (along x) by h by d (along z) standing on y, centred on (x, z), optionally turned by yaw. */
  function box(w, h, d, x, y, z, color, colorTop, yaw = 0) {
    q.setFromAxisAngle(AXIS_Y, yaw)
    add(UNIT_BOX, m.compose(p.set(x, y + h / 2, z), q, s.set(w, h, d)), color, colorTop)
  }

  /** A bar from a to b, w wide and h deep. The section stays upright, as a rolled steel member would. */
  function beam(a, b, w, h, color) {
    ex.set(b[0] - a[0], b[1] - a[1], b[2] - a[2])
    const len = ex.length()
    ex.divideScalar(len)
    ez.crossVectors(ex, Math.abs(ex.y) > 0.999 ? AXIS_X : AXIS_Y).normalize()
    ey.crossVectors(ez, ex)
    m.makeBasis(ex, ey, ez).scale(s.set(len, h, w))
    m.setPosition((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2)
    add(UNIT_BOX, m, color)
  }

  /** An upright cylinder of radius r standing on y. taper is the top radius as a share of r. */
  function cyl(r, h, x, y, z, color, sides = 12, taper = 1) {
    add(unitCyl(sides, taper), m.compose(p.set(x, y + h / 2, z), q.identity(), s.set(r, h, r)), color)
  }

  /** A round bar of radius r from a to b. taper is the radius at b as a share of r. */
  function tube(a, b, r, color, sides = 8, taper = 1) {
    ey.set(b[0] - a[0], b[1] - a[1], b[2] - a[2])
    const len = ey.length()
    ey.divideScalar(len)
    ex.crossVectors(ey, Math.abs(ey.y) > 0.999 ? AXIS_X : AXIS_Y).normalize()
    ez.crossVectors(ex, ey)
    m.makeBasis(ex, ey, ez).scale(s.set(r, len, r))
    m.setPosition((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2)
    add(unitCyl(sides, taper), m, color)
  }

  /** An ellipsoid centred on (x, y, z). */
  function ball(rx, ry, rz, x, y, z, color, colorTop, detail = 1) {
    add(unitBall(detail), m.compose(p.set(x, y, z), q.identity(), s.set(rx, ry, rz)), color, colorTop)
  }

  /** A rope, hose or cable of radius r along a curve. */
  function rope(curve, r, color, steps = 14, sides = 5) {
    add(new THREE.TubeGeometry(curve, steps, r, sides, false), IDENTITY, color)
  }

  /** A flat polygon (corners in order, either way round) seen from the side `out` points to. */
  function face(pts, color, out) {
    const base = pos.length / 3
    ex.set(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1], pts[1][2] - pts[0][2])
    ey.set(pts[2][0] - pts[0][0], pts[2][1] - pts[0][1], pts[2][2] - pts[0][2])
    ez.crossVectors(ex, ey).normalize()
    const flip = ez.x * out[0] + ez.y * out[1] + ez.z * out[2] < 0
    if (flip) ez.negate()
    c0.set(color)
    for (const pt of pts) {
      pos.push(pt[0], pt[1], pt[2])
      nor.push(ez.x, ez.y, ez.z)
      rgb.push(c0.r, c0.g, c0.b)
    }
    for (let i = 1; i + 1 < pts.length; i++) {
      if (flip) idx.push(base, base + i + 1, base + i)
      else idx.push(base, base + i, base + i + 1)
    }
  }

  function geometry() {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
    g.setAttribute('color', new THREE.Float32BufferAttribute(rgb, 3))
    g.setIndex(idx)
    return g
  }

  return { add, box, beam, cyl, tube, ball, rope, face, geometry }
}

function mesh(geometry, material, { cast = false, receive = true, order = 0 } = {}) {
  const m = new THREE.Mesh(geometry, material)
  m.castShadow = cast
  m.receiveShadow = receive
  m.renderOrder = order
  return m
}

// ----------------------------------------------------------------- the quay

/**
 * The mass of the quay: sheet-piled face, coping, rubber fenders. The apron is a separate painted sheet.
 * `deep` takes the wall below the surface, which is painted the colour of deep water (see portMaterials).
 */
function addQuay(S, deep) {
  const len = X1 - X0
  const cx = (X0 + X1) / 2
  const cz = WALL + QUAY.depth / 2
  S.box(len, QY - 0.2 + 1.2, QUAY.depth, cx, -1.2, cz, COL.wallWet, COL.wall) // darker toward the water
  for (let x = X0 + 0.8; x < X1; x += 1.6) S.box(0.7, QY - 0.55 + 1.2, 0.14, x, -1.2, WALL - 0.07, COL.wallWet, COL.rib)
  deep.box(len, 7.8, QUAY.depth, cx, -9, cz, 0xffffff, DEEP_TOP)
  deep.box(len, -9 - BED, QUAY.depth, cx, BED, cz, 0xffffff)
  // Coping along the face and round both ends: it also hides the edge of the apron sheet.
  S.box(len + 0.5, 0.67, 1.05, cx, QY - 0.55, WALL + 0.275, COL.coping)
  S.box(1.05, 0.67, QUAY.depth, X0 + 0.275, QY - 0.55, cz, COL.coping)
  S.box(1.05, 0.67, QUAY.depth, X1 - 0.275, QY - 0.55, cz, COL.coping)
  for (let x = X0 + 9; x < X1; x += 14) S.cyl(0.45, 2.4, x, 0.35, WALL - 0.59, COL.rubber, 10)
  for (let x = X0 + 10; x < X1; x += 16) addBollard(S, x, QY, WALL + EDGE.bollard)
}

function addBollard(S, x, y, z) {
  S.cyl(0.42, 0.1, x, y, z, PAL.bootTop, 12)
  S.cyl(0.26, 0.55, x, y + 0.1, z, PAL.bootTop, 12)
  S.cyl(0.42, 0.2, x, y + 0.6, z, PAL.yellow, 12, 0.8)
}

function apronGeometry() {
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute([X0, QY, BACK, X1, QY, BACK, X1, QY, WALL, X0, QY, WALL], 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2))
  g.setIndex([0, 1, 2, 0, 2, 3])
  return g
}

const APRON_W = 4096
const APRON_H = Math.round((APRON_W * QUAY.depth) / (X1 - X0))

/** The apron seen from above: x runs left to right, the quay face is the top edge of the picture. */
function paintApron(ctx, w, h) {
  const s = w / (X1 - X0) // pixels per metre
  const X = (x) => (x - X0) * s
  const Z = (z) => (z - WALL) * s
  const rnd = seeded(31)
  const rgba = (c, a) => `rgba(${(c >> 16) & 255},${(c >> 8) & 255},${c & 255},${a})`
  const white = hex(PAL.white)
  const yellow = hex(PAL.yellow)
  const rect = (x0, z0, x1, z1) => ctx.fillRect(X(x0), Z(z0), (x1 - x0) * s, (z1 - z0) * s)
  const stroke = (pts, width, colour, dash = []) => {
    ctx.strokeStyle = colour
    ctx.lineWidth = width * s
    ctx.setLineDash(dash.map((d) => d * s))
    ctx.beginPath()
    pts.forEach(([x, z], i) => (i ? ctx.lineTo(X(x), Z(z)) : ctx.moveTo(X(x), Z(z))))
    ctx.stroke()
    ctx.setLineDash([])
  }
  const frame = (x0, z0, x1, z1, width, colour) => stroke([[x0, z0], [x1, z0], [x1, z1], [x0, z1], [x0, z0 - width / 2]], width, colour)
  const asphalt = (x0, z0, x1, z1, a = 0.5) => {
    ctx.fillStyle = `rgba(52,60,64,${a})`
    rect(x0, z0, x1, z1)
  }
  const label = (text, x, z, size, colour) => {
    ctx.fillStyle = colour
    ctx.font = `700 ${Math.round(size * s)}px ${FONT}`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(text, X(x), Z(z))
  }

  // Concrete in 10 m slabs: each a hair lighter or darker, a dark joint between them, fine speckle on top.
  ctx.fillStyle = hex(PAL.concrete)
  ctx.fillRect(0, 0, w, h)
  for (let x = X0; x < X1; x += 10) {
    for (let z = WALL; z < BACK; z += 10) {
      const v = rnd() - 0.5
      ctx.fillStyle = v > 0 ? `rgba(255,255,255,${v * 0.05})` : `rgba(0,0,0,${-v * 0.05})`
      rect(x, z, x + 10, z + 10)
    }
  }
  ctx.fillStyle = 'rgba(40,46,48,0.14)'
  for (let x = X0; x <= X1; x += 10) ctx.fillRect(X(x) - 1, 0, 2, h)
  for (let z = WALL; z <= BACK; z += 10) ctx.fillRect(0, Z(z) - 1, w, 2)
  for (let i = 0; i < 50000; i++) {
    ctx.fillStyle = rnd() > 0.5 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.05)'
    ctx.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 3, 1 + rnd() * 2)
  }

  // Roads: the service road along the quay, and the two gate roads from it to the shore.
  const mid = (ROAD.z0 + ROAD.z1) / 2
  asphalt(X0 + 3, ROAD.z0, X1 - 3, ROAD.z1)
  stroke([[X0 + 3, ROAD.z0 + 0.2], [X1 - 3, ROAD.z0 + 0.2]], 0.15, white)
  stroke([[X0 + 3, mid], [X1 - 3, mid]], 0.15, white, [3, 4.5])
  const stops = [X0 + 3, ...GATES.flatMap((g) => [g - 3.5, g + 3.5]), X1 - 3]
  for (let i = 0; i < stops.length; i += 2) stroke([[stops[i], ROAD.z1 - 0.2], [stops[i + 1], ROAD.z1 - 0.2]], 0.15, white)
  for (const g of GATES) {
    asphalt(g - 3.5, ROAD.z1, g + 3.5, BACK)
    for (const dx of [-3.3, 3.3]) stroke([[g + dx, ROAD.z1 - 0.2], [g + dx, BACK]], 0.15, white)
    stroke([[g, ROAD.z1 + 2], [g, BACK]], 0.15, white, [3, 4.5])
  }

  // The market square: warmer paving inside a white border.
  ctx.fillStyle = rgba(PAL.sand, 0.34)
  rect(MARKET.x0 - 2.5, MARKET.back[0] - 2.5, MARKET.x1 + 2.5, MARKET.back[1] + 2.5)
  frame(MARKET.x0 - 2.5, MARKET.back[0] - 2.5, MARKET.x1 + 2.5, MARKET.back[1] + 2.5, 0.2, white)

  // Car park: two double rows of bays off a middle aisle, reached from the east gate road.
  asphalt(PARK.x0 - 1.5, PARK.z0 - 0.6, PARK.x1 + 1.5, PARK.z1 + 0.6, 0.4)
  asphalt(GATES[1] + 3.5, PARK.z0 + 11, PARK.x0 - 1.5, PARK.z0 + 17, 0.4)
  for (const z0 of [PARK.z0 + 0.3, PARK.z0 + 17.8]) {
    stroke([[PARK.x0 + 0.1, z0 + 4.95], [PARK.x1 - 0.5, z0 + 4.95]], 0.12, white)
    for (let x = PARK.x0 + 0.1; x < PARK.x1; x += 2.6) stroke([[x, z0], [x, z0 + 9.9]], 0.12, white)
  }

  // Container yard: a slot painted for every stack.
  asphalt(YARD.x0 - 1.5, YARD.z0 - 0.6, YARD.x1 + 1.5, YARD.z1 + 0.6, 0.3)
  asphalt(YARD.x1 + 1.5, YARD.z0 + 4.4, GATES[0] - 3.5, YARD.z0 + 8.2, 0.4)
  for (const z of YARD_ROWS) for (let x = YARD.x0 + 7; x < YARD.x1 - 6; x += 13.2) frame(x - 6.4, z - 1.5, x + 6.4, z + 1.5, 0.12, yellow)

  // Lorry bays with their numbers, and the coach bays on the far side of the road.
  const bay0 = LORRIES.xs[0] - 2
  for (let i = 0; i <= LORRIES.xs.length; i++) stroke([[bay0 + i * 4, LORRIES.rear - 0.8], [bay0 + i * 4, LORRIES.rear + 10.9]], 0.14, white)
  LORRIES.xs.forEach((x, i) => label(String(i + 1), x, LORRIES.rear + 11.45, 1.6, white))
  for (const x of COACHES.xs) frame(x - 0.7, COACHES.z - 1.8, x + 12.7, COACHES.z + 1.8, 0.14, white)

  // Keep-clear hatching where the conveyor lands and round the foot of the power tower.
  const hatch = (x0, z0, x1, z1) => {
    ctx.save()
    ctx.beginPath()
    ctx.rect(X(x0), Z(z0), (x1 - x0) * s, (z1 - z0) * s)
    ctx.clip()
    for (let d = x0 - (z1 - z0); d < x1; d += 1.3) stroke([[d, z0], [d + (z1 - z0), z1]], 0.16, yellow)
    ctx.restore()
    frame(x0, z0, x1, z1, 0.2, yellow)
  }
  hatch(CONVEYOR.x - 3.4, WALL + 3.1, CONVEYOR.x + 3.4, WALL + 11.7)
  hatch(POWER.x - 3.4, WALL + 3.1, POWER.x + 3.4, WALL + 8.3)

  // Water: a blue bay for each tanker.
  const blue = hex(PAL.water)
  for (const [x, z] of TANKERS) frame(x - 0.8, z - 1.75, x + 12.7, z + 1.75, 0.18, blue)
  label('WATER', TANKERS[0][0] + 1.2, TANKERS[1][1] + 0.3, 2.3, blue)
  label('SHORE POWER', POWER.x - 5.5, WALL + 11.2, 2.0, hex(PAL.orange))

  // The visitors' way, in green: car park, over the road, along the queue to the gangway; a branch to the market.
  const green = rgba(PAL.leaf, 0.6)
  const walk = (x0, z0, x1, z1) => {
    ctx.fillStyle = green
    rect(x0, z0, x1, z1)
  }
  const zebra = (x0, z0, x1, z1, alongX) => {
    ctx.fillStyle = white
    if (alongX) for (let x = x0 + 0.3; x < x1 - 0.4; x += 1.1) rect(x, z0 - 0.3, x + 0.55, z1 + 0.3)
    else for (let z = z0 + 0.3; z < z1 - 0.4; z += 1.1) rect(x0 - 0.3, z, x1 + 0.3, z + 0.55)
  }
  const { x: wx, z: wz, half } = WALKWAY
  walk(VISIT.x1 + 0.5, QUEUE_Z - 1.4, wx + half, QUEUE_Z + 1.4)
  walk(wx - half, QUEUE_Z + 1.4, wx + half, ROAD.z0)
  zebra(wx - half, ROAD.z0, wx + half, ROAD.z1, false)
  walk(wx - half, ROAD.z1, wx + half, PARK.z0 - 0.6)
  walk(MARKET.x1 + 2.5, wz - half, GATES[1] - 3.5, wz + half)
  zebra(GATES[1] - 3.5, wz - half, GATES[1] + 3.5, wz + half, true)
  walk(GATES[1] + 3.5, wz - half, wx - half, wz + half)

  // Quay edge: the yellow safety line, and the berth number at both ends.
  stroke([[X0 + 1, WALL + EDGE.line], [X1 - 1, WALL + EDGE.line]], 0.3, yellow)
  for (const x of [X0 + 13, X1 - 13]) label('BERTH 2', x, WALL + 6.4, 3.2, yellow)
}

// ----------------------------------------------------------------- between quay and ship

/**
 * A spacer pontoon: a flat steel float cut to the line of the hull, with three big floating fenders on
 * the ship side. It keeps the folded turbine legs off the quay wall.
 */
function addCamel(S, xa, xb) {
  const r = 1.2
  const top = 0.85
  const bottom = -1.0
  const edge = (x) => shell(x, 0.35) + 2 * r + 0.15
  const zq = WALL - 1.12
  const ring = [[xa, edge(xa)], [xb, edge(xb)], [xb, zq], [xa, zq]]
  const cx = (xa + xb) / 2
  const cz = (edge(cx) + zq) / 2
  S.face(ring.map(([x, z]) => [x, top, z]), COL.camelDeck, [0, 1, 0])
  S.face(ring.map(([x, z]) => [x, bottom, z]), COL.camel, [0, -1, 0])
  for (let i = 0; i < 4; i++) {
    const [x0, z0] = ring[i]
    const [x1, z1] = ring[(i + 1) % 4]
    S.face([[x0, bottom, z0], [x1, bottom, z1], [x1, top, z1], [x0, top, z0]], COL.camel, [(x0 + x1) / 2 - cx, 0, (z0 + z1) / 2 - cz])
    S.beam([x0, top - 0.12, z0], [x1, top - 0.12, z1], 0.3, 0.3, PAL.yellow) // rubbing strake
  }
  for (const [fx, fz] of [[0.12, 0.25], [0.88, 0.25], [0.12, 0.8], [0.88, 0.8]]) {
    addBollard(S, lerp(xa, xb, fx), top, lerp(edge(lerp(xa, xb, fx)), zq, fz))
  }
  // Floating fenders, each laid along the plating where it touches.
  for (const f of [0.17, 0.5, 0.83]) {
    const x = lerp(xa, xb, f)
    const slope = (shell(x + 1, 0.35) - shell(x - 1, 0.35)) / 2
    const n = Math.hypot(1, slope)
    const z = shell(x, 0.35) + r + 0.03
    const at = (d) => [x + d / n, 0.35, z + (d * slope) / n]
    S.tube(at(-2.2), at(2.2), r, COL.rubber, 14)
    S.tube(at(2.2), at(2.9), r, COL.rubber, 14, 0.42)
    S.tube(at(-2.2), at(-2.9), r, COL.rubber, 14, 0.42)
    for (const d of [-1.3, 0, 1.3]) S.tube(at(d - 0.16), at(d + 0.16), r + 0.05, PAL.steelDark, 14)
  }
}

/** One mooring line from a fairlead on the hull down to its bollard, with a little sag. */
function addMooringLine(F, H, xh, xb) {
  const zh = shell(xh, FAIRLEAD_Y)
  const a = new THREE.Vector3(xh, FAIRLEAD_Y, zh + 0.25)
  const b = new THREE.Vector3(xb, QY + 0.45, WALL + EDGE.bollard)
  const c = a.clone().lerp(b, 0.5)
  c.y -= 0.07 * a.distanceTo(b)
  F.rope(new THREE.QuadraticBezierCurve3(a, c, b), 0.13, COL.hawser, 12, 5)
  H.box(1.2, 0.7, 0.5, xh, FAIRLEAD_Y - 0.35, zh + 0.12, PAL.steelDark) // the chock it leads through
}

// ----------------------------------------------------------------- food: side door, conveyor, lorries

/** A pallet of produce bins, one to three high, standing on y. Some bins are open and full. */
function addPallet(S, rnd, x, y, z, yaw = 0, max = 3) {
  const high = 1 + Math.floor(rnd() * max * 0.999)
  S.box(1.2, 0.14, 1.0, x, y, z, PAL.wood, PAL.wood, yaw)
  for (let k = 0; k < high; k++) S.box(1.14, 0.7, 0.94, x, y + 0.14 + k * 0.74, z, COL.bins[Math.floor(rnd() * COL.bins.length)], undefined, yaw)
  if (rnd() < 0.65) S.box(1.0, 0.1, 0.8, x, y + 0.1 + high * 0.74, z, COL.produce[Math.floor(rnd() * COL.produce.length)], undefined, yaw)
}

/** A block of pallets, nx by nz. (x, z) is its low corner. */
function addPalletBlock(S, rnd, x, z, nx, nz, max = 3) {
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) addPallet(S, rnd, x + 0.65 + i * 1.34, QY, z + 0.55 + j * 1.14, 0, max)
}

/**
 * The hangar side door, open: a dark opening that follows the flare of the plating, its frame, the door
 * leaf slid aft, and a loading sill. All of it is fixed to the ship (H); the hall lights go in `lamp`.
 */
function addSideDoor(H, lamp) {
  const { x0, x1, y0, y1 } = DOOR
  const rows = 5
  const skin = (x, y, off) => [x, y, shell(x, y) + off]
  for (let j = 0; j < rows; j++) {
    const ya = lerp(y0, y1, j / rows)
    const yb = lerp(y0, y1, (j + 1) / rows)
    H.face([skin(x0, ya, 0.06), skin(x1, ya, 0.06), skin(x1, yb, 0.06), skin(x0, yb, 0.06)], COL.rubber, [0, 0, 1])
    for (const x of [x0, x1]) H.beam(skin(x, ya, 0.12), skin(x, yb, 0.12), 0.4, 0.26, PAL.hazeLight) // jambs
    // The leaf, parked on its rails just aft of the opening.
    const xa = x0 - (x1 - x0) - 0.5
    H.face([skin(xa, ya, 0.3), skin(x0 - 0.5, ya, 0.3), skin(x0 - 0.5, yb, 0.3), skin(xa, yb, 0.3)], PAL.hazeDark, [0, 0, 1])
  }
  H.beam(skin(x0 - 6.8, y1 + 0.2, 0.2), skin(x1 + 0.3, y1 + 0.2, 0.2), 0.36, 0.4, PAL.hazeLight) // top rail and lintel
  H.beam(skin(x0 - 6.8, y0 - 0.15, 0.2), skin(x0, y0 - 0.15, 0.2), 0.3, 0.3, PAL.hazeLight)
  // Loading sill: a platform out from the hangar floor, braced back to the plating.
  const zs = shell((x0 + x1) / 2, y0) - 0.4
  const ze = CONVEYOR.ship[1] + 0.9
  H.box(x1 - x0 - 0.6, 0.3, ze - zs, (x0 + x1) / 2, y0 - 0.3, (zs + ze) / 2, PAL.steelDark)
  for (const x of [x0 + 0.5, x1 - 0.5]) {
    H.beam([x, y0 - 0.3, ze - 0.4], [x, y0 - 2.9, shell(x, y0 - 2.9) + 0.05], 0.22, 0.22, PAL.steelDark)
    H.beam([x, y0 + 1.1, zs + 0.9], [x, y0 + 1.1, ze], 0.08, 0.08, PAL.yellow) // guard rails
    for (let z = zs + 1.2; z <= ze; z += 1.25) H.beam([x, y0, z], [x, y0 + 1.1, z], 0.08, 0.08, PAL.yellow)
  }
  H.box(x1 - x0 - 0.6, 0.12, 0.3, (x0 + x1) / 2, y0, ze - 0.15, PAL.yellow)
  for (const x of [x0 + 1.2, (x0 + x1) / 2, x1 - 1.2]) lamp.box(1.1, 0.14, 0.2, x, y1 - 0.5, shell(x, y1 - 0.5) + 0.1, 0xffffff)
}

/** The pallet conveyor from the sill down to the quay: two girders, the belt, a portal on wheels, a roller table. */
function addConveyor(S, F, rnd) {
  const x = CONVEYOR.x
  const [ya, za] = CONVEYOR.ship
  const [yb, zb] = CONVEYOR.quay
  const on = (t, lift = 0, dx = 0) => [x + dx, lerp(ya, yb, t) + lift, lerp(za, zb, t)]
  for (const dx of [-1.0, 1.0]) S.beam(on(0, -0.2, dx), on(1, -0.2, dx), 0.22, 0.75, PAL.yellow)
  S.beam(on(0, 0.12), on(1, 0.12), 1.8, 0.1, PAL.bootTop) // the belt
  for (let t = 0.04; t < 1; t += 0.08) S.beam(on(t, -0.5, -1.0), on(t, -0.5, 1.0), 0.14, 0.14, PAL.steelDark)
  // Pallets riding down, square to the belt.
  const len = Math.hypot(zb - za, yb - ya)
  for (const t of [0.1, 0.29, 0.5, 0.7, 0.9]) {
    const h = 0.6 / len
    S.beam(on(t - h, 0.24), on(t + h, 0.24), 1.0, 0.14, PAL.wood)
    S.beam(on(t - h * 0.94, 0.68), on(t + h * 0.94, 0.68), 0.94, 0.72, COL.bins[Math.floor(rnd() * COL.bins.length)])
    S.beam(on(t - h * 0.8, 1.08), on(t + h * 0.8, 1.08), 0.8, 0.1, COL.produce[Math.floor(rnd() * COL.produce.length)])
  }
  // Travelling portal on the quay edge, and a prop at the sill.
  for (const t of [0.78, 0.97]) {
    const top = on(t, -0.55)
    for (const dx of [-1, 1]) {
      const foot = [x + dx * 2.1, QY + 0.45, top[2]]
      S.beam(foot, [x + dx * 1.0, top[1], top[2]], 0.26, 0.26, PAL.yellow)
      S.tube([foot[0], QY + 0.4, foot[2] - 0.18], [foot[0], QY + 0.4, foot[2] + 0.18], 0.4, COL.rubber, 10)
    }
    S.beam([x - 2.1, QY + 0.85, top[2]], [x + 2.1, QY + 0.85, top[2]], 0.2, 0.2, PAL.yellow)
  }
  // Roller table where the pallets wait for a forklift.
  const z1 = zb + CONVEYOR.table
  S.box(1.9, 0.14, CONVEYOR.table, x, yb - 0.16, (zb + z1) / 2, PAL.steel)
  for (const z of [zb + 0.3, (zb + z1) / 2, z1 - 0.3]) for (const dx of [-0.8, 0.8]) F.box(0.12, yb - 0.16 - QY, 0.12, x + dx, QY, z, PAL.steelDark)
  for (const z of [zb + 1.6, zb + 4.2]) addPallet(S, rnd, x, yb - 0.02, z, Math.PI / 2, 1)
}

/** A vehicle's own frame on the apron: u runs forward along it, w across it, y stays the height. */
function placer(S, x, z, yaw) {
  const c = Math.cos(yaw)
  const s = Math.sin(yaw)
  const at = (u, w, y) => [x + u * c + w * s, y, z - u * s + w * c]
  return {
    at,
    box: (lu, h, lw, u, y, w, color, colorTop) => S.box(lu, h, lw, x + u * c + w * s, y, z - u * s + w * c, color, colorTop, yaw),
    wheel: (u, w, r, wide) => S.tube(at(u, w - wide / 2, QY + r), at(u, w + wide / 2, QY + r), r, COL.rubber, 12),
  }
}

/** A 10 m refrigerated lorry backed up to the ship: its rear is at zRear, its cab toward the town. */
function addLorry(S, rnd, x, zRear, cab, open) {
  const P = placer(S, x, zRear, -Math.PI / 2)
  P.box(9.9, 0.3, 1.0, 5.1, QY + 0.62, 0, PAL.bootTop)
  for (const u of [1.5, 2.8, 8.9]) for (const w of [-1.05, 1.05]) P.wheel(u, w, 0.5, 0.36)
  P.box(7.6, 2.75, 2.55, 3.8, QY + 1.1, 0, PAL.white) // the insulated body
  P.box(7.66, 0.34, 2.61, 3.8, QY + 1.5, 0, PAL.leaf)
  P.box(0.5, 1.0, 1.9, 7.85, QY + 2.8, 0, PAL.hazeDark) // its chiller, over the cab
  P.box(2.1, 2.15, 2.45, 9.3, QY + 0.72, 0, cab)
  P.box(1.0, 0.68, 2.51, 9.6, QY + 1.95, 0, PAL.bootTop) // side windows
  P.box(0.1, 0.8, 2.2, 10.34, QY + 1.85, 0, PAL.bootTop) // windscreen
  P.box(0.16, 0.3, 2.4, 10.36, QY + 0.5, 0, PAL.bootTop)
  if (!open) {
    P.box(0.06, 2.55, 0.08, -0.02, QY + 1.2, 0, PAL.hazeDark)
    return
  }
  P.box(0.1, 2.55, 2.35, -0.02, QY + 1.2, 0, PAL.bootTop) // the open end
  for (const w of [-1, 1]) S.beam(P.at(0, w * 1.275, QY + 2.47), P.at(-0.4, w * 2.45, QY + 2.47), 0.07, 2.7, PAL.white)
  const [px, , pz] = P.at(-1.5, 0.1, 0)
  addPallet(S, rnd, px, QY, pz, 0, 2)
}

/** An electric forklift carrying a pallet, pointing along yaw. */
function addForklift(S, F, rnd, x, z, yaw) {
  const P = placer(S, x, z, yaw)
  for (const u of [-0.75, 0.6]) for (const w of [-0.5, 0.5]) P.wheel(u, w, 0.3, 0.22)
  P.box(1.9, 0.75, 1.1, -0.2, QY + 0.25, 0, PAL.orange)
  P.box(0.6, 0.5, 1.1, -0.95, QY + 1.0, 0, PAL.bootTop) // counterweight and battery
  P.box(1.3, 0.08, 1.05, -0.2, QY + 2.1, 0, PAL.bootTop) // overhead guard
  for (const u of [-0.8, 0.4]) for (const w of [-0.48, 0.48]) F.beam(P.at(u, w, QY + 1.0), P.at(u, w, QY + 2.1), 0.07, 0.07, PAL.bootTop)
  for (const w of [-0.4, 0.4]) S.beam(P.at(0.86, w, QY + 0.1), P.at(0.86, w, QY + 2.5), 0.12, 0.14, PAL.steelDark) // mast
  for (const w of [-0.3, 0.3]) P.box(1.1, 0.06, 0.12, 1.5, QY + 0.34, w, PAL.steelDark) // forks
  const [px, , pz] = P.at(1.56, 0, 0)
  addPallet(S, rnd, px, QY + 0.4, pz, yaw + Math.PI / 2, 2)
}

// ----------------------------------------------------------------- food: the market

/**
 * One market stall: a striped awning on four posts, open toward `face` (+1 or -1 along z), a trestle
 * table of produce in front and spare bins behind. (x, z) is the middle of the back edge.
 */
function addStall(S, F, lamp, rnd, x, zBack, face, tint) {
  const w = MARKET.stall - 0.3
  const depth = 3.2
  const zFront = zBack + face * depth
  const yBack = QY + 2.35
  const yFront = QY + 2.95
  for (const dx of [-w / 2 + 0.1, w / 2 - 0.1]) {
    F.box(0.09, yBack - QY, 0.09, x + dx, QY, zBack + face * 0.1, PAL.white)
    F.box(0.09, yFront - QY, 0.09, x + dx, QY, zFront - face * 0.1, PAL.white)
  }
  // The awning, in eight stripes, with a valance along the open side.
  const stripes = 8
  for (let k = 0; k < stripes; k++) {
    const sx = x - w / 2 + ((k + 0.5) * w) / stripes
    S.beam([sx, yBack, zBack - face * 0.15], [sx, yFront + 0.075, zFront + face * 0.4], w / stripes, 0.06, k % 2 ? PAL.white : tint)
  }
  S.box(w, 0.36, 0.05, x, yFront - 0.3, zFront + face * 0.4, tint)
  for (let k = 0; k < 4; k++) lamp.box(0.14, 0.14, 0.14, x - w / 2 + ((k + 0.5) * w) / 4, yFront - 0.46, zFront + face * 0.32, 0xffffff) // bulbs
  // Trestle table out in the light, loaded with trays.
  const zt = zFront + face * 0.95
  S.box(w - 0.5, 0.08, 1.0, x, QY + 0.82, zt, PAL.wood)
  for (const dx of [-w / 2 + 0.5, w / 2 - 0.5]) F.box(0.08, 0.82, 0.8, x + dx, QY, zt, PAL.wood)
  for (let k = 0; k < 4; k++) {
    const tx = x - w / 2 + 0.72 + k * 0.76
    const crop = COL.produce[Math.floor(rnd() * COL.produce.length)]
    S.box(0.66, 0.22, 0.84, tx, QY + 0.9, zt, PAL.wood)
    S.box(0.56, 0.1, 0.74, tx, QY + 1.07, zt, crop)
  }
  // Spare bins under the awning, at the back.
  for (let k = 0; k < 3; k++) {
    if (rnd() < 0.25) continue
    const high = 1 + Math.floor(rnd() * 2)
    for (let j = 0; j < high; j++) S.box(0.8, 0.5, 0.6, x - 1.1 + k * 1.05, QY + j * 0.52, zBack + face * 0.6, COL.bins[Math.floor(rnd() * COL.bins.length)])
  }
}

/** The market: two rows of stalls facing each other across an aisle. */
function addMarket(S, F, lamp, rnd) {
  const n = Math.round((MARKET.x1 - MARKET.x0) / MARKET.stall)
  for (let i = 0; i < n; i++) {
    const x = MARKET.x0 + (i + 0.5) * MARKET.stall
    addStall(S, F, lamp, rnd, x, MARKET.back[0], 1, COL.awnings[i % 2])
    addStall(S, F, lamp, rnd, x, MARKET.back[1], -1, COL.awnings[(i + 1) % 2])
  }
}

// ----------------------------------------------------------------- water

/** The hull connection, the hose across the gap, and its saddle on the quay edge. */
function addWaterHose(S, H) {
  const { x, y } = WATER
  const zh = shell(x, y)
  H.tube([x, y, zh - 0.2], [x, y - 0.3, zh + 0.9], 0.3, PAL.steelDark, 12)
  H.tube([x, y - 0.24, zh + 0.66], [x, y - 0.3, zh + 0.9], 0.44, PAL.hazeLight, 12)
  const pts = [
    [y - 0.3, zh + 0.9],
    [y - 1.4, zh + 2.6],
    [QY + 1.5, WALL - 7.5],
    [QY + 0.72, WALL - 2.4],
    [QY + 0.86, WALL + 0.3],
    [QY + 0.5, WALL + 2.6],
    [QY + 0.42, WALL + 4.0],
    [QY + 0.95, WATER.z],
  ].map(([py, pz]) => new THREE.Vector3(x, py, pz))
  S.rope(new THREE.CatmullRomCurve3(pts, false, 'centripetal'), 0.24, PAL.water, 40, 8)
  S.box(1.1, 0.5, 1.0, x, QY + 0.12, WALL + 0.3, PAL.yellow) // saddle
  for (const z of [WALL - 0.25, WALL + 0.85]) S.tube([x - 0.5, QY + 0.9, z], [x + 0.5, QY + 0.9, z], 0.09, PAL.steelDark, 8)
}

/** A 12 m road tanker, pointing along +x. (x, z) is the middle of its rear. */
function addTanker(S, x, z, cab) {
  const P = placer(S, x, z, 0)
  const yt = QY + 2.25
  P.box(8.4, 0.26, 0.9, 4.3, QY + 0.8, 0, PAL.bootTop)
  for (const u of [1.0, 2.3, 3.6, 8.5, 11.0]) for (const w of [-1.05, 1.05]) P.wheel(u, w, 0.5, 0.36)
  S.tube(P.at(0.7, 0, yt), P.at(8.0, 0, yt), 1.12, PAL.hazeLight, 18)
  S.tube(P.at(0.7, 0, yt), P.at(0.2, 0, yt), 1.12, PAL.hazeLight, 18, 0.6)
  S.tube(P.at(8.0, 0, yt), P.at(8.5, 0, yt), 1.12, PAL.hazeLight, 18, 0.6)
  S.tube(P.at(3.9, 0, yt), P.at(4.8, 0, yt), 1.15, PAL.water, 18)
  P.box(5.4, 0.1, 0.6, 4.3, yt + 1.1, 0, PAL.steelDark) // walkway on top
  P.box(2.2, 2.3, 2.45, 10.6, QY + 0.72, 0, cab)
  P.box(1.0, 0.7, 2.51, 10.95, QY + 2.05, 0, PAL.bootTop)
  P.box(0.1, 0.85, 2.2, 11.7, QY + 1.95, 0, PAL.bootTop)
  P.box(0.16, 0.3, 2.4, 11.72, QY + 0.5, 0, PAL.bootTop)
  return P
}

/** The quay manifold with its valves, two tankers filling from it, a row of standpipes and their totes. */
function addWaterPoint(S, F, rnd) {
  const { x0, x1, z } = WATER
  const y = QY + 0.95
  S.tube([x0, y, z], [x1, y, z], 0.28, PAL.water, 12)
  for (const x of [x0, x1]) S.tube([x, y, z], [x + Math.sign(x - WATER.x) * 0.12, y, z], 0.36, PAL.hazeLight, 12)
  for (let x = x0 + 1; x < x1; x += 4) S.box(0.3, y - QY - 0.2, 0.5, x, QY, z, PAL.concrete)
  S.tube([WATER.x, y, z], [WATER.x, y, z - 0.5], 0.36, PAL.hazeLight, 12) // where the ship's hose lands
  const tankers = TANKERS.map(([tx, tz], i) => addTanker(S, tx, tz, i ? PAL.hazeLight : PAL.container[0]))
  ;[-80.5, -69.5].forEach((x, i) => {
    S.tube([x, y, z], [x, y, z + 0.7], 0.2, PAL.water, 10)
    S.cyl(0.07, 0.5, x, y + 0.2, z + 0.35, PAL.steelDark, 6)
    S.cyl(0.3, 0.07, x, y + 0.7, z + 0.35, PAL.red, 10) // handwheel
    // A filling hose over the ground to the valve under the tank.
    const end = tankers[i].at(i ? 2.5 : 5.2, -1.2, QY + 1.05)
    const pts = [[x, y, z + 0.7], [x, QY + 0.2, z + 1.5], [lerp(x, end[0], 0.6), QY + 0.14, lerp(z + 1.5, end[2], 0.5)], [end[0], QY + 0.3, end[2] - 0.7], end]
    F.rope(new THREE.CatmullRomCurve3(pts.map((q) => new THREE.Vector3(...q)), false, 'centripetal'), 0.1, PAL.water, 24, 6)
  })
  // Standpipes for small loads, with a few totes and drums waiting.
  for (let i = 0; i < 6; i++) {
    const x = -62 + i * 1.6
    S.cyl(0.09, 1.25, x, QY, z, PAL.container[0], 8)
    S.box(0.34, 0.14, 0.14, x, QY + 1.18, z + 0.12, PAL.container[0])
    S.cyl(0.16, 0.06, x, QY, z, PAL.steelDark, 8)
  }
  for (const [x, zz] of [[-61.6, z + 2.2], [-60.3, z + 2.2], [-58.9, z + 2.3], [-57.4, z + 2.1], [-55.9, z + 2.3]]) {
    S.box(1.0, 0.14, 1.2, x, QY, zz, PAL.steelDark)
    S.box(0.96, 1.0, 1.16, x, QY + 0.14, zz, PAL.white, PAL.hazeLight)
    S.cyl(0.12, 0.06, x, QY + 1.14, zz, PAL.container[0], 8)
  }
  for (let i = 0; i < 7; i++) S.cyl(0.3, 0.9, -53.6 + (i % 4) * 0.68, QY, z + 0.2 + Math.floor(i / 4) * 0.7 + rnd() * 0.08, PAL.container[0], 10)
}

// ----------------------------------------------------------------- electricity

/** Shore power: the socket in the plating, the cable tower with its arm, the cable, and the substation kiosk. */
function addShorePower(S, F, H, lamp, status) {
  const { x, y, z, reach } = POWER
  const zh = shell(x, y)
  H.box(1.7, 1.3, 0.3, x, y - 0.65, zh + 0.04, PAL.steelDark)
  H.tube([x, y, zh], [x, y, zh + 0.7], 0.26, PAL.orange, 10)

  // Tower: a column on a concrete foot, an arm that luffs out over the water, a tie back to the mast head.
  const top = QY + 12.6
  const tip = [x, top + 1.3, z - reach]
  S.box(2.6, 0.5, 2.6, x, QY, z, PAL.concrete)
  S.box(0.95, top - QY - 0.5, 0.95, x, QY + 0.5, z, PAL.hazeLight)
  S.cyl(0.7, 0.35, x, top, z, PAL.steelDark, 14)
  S.box(1.1, 1.9, 1.1, x, top + 0.35, z, PAL.hazeLight)
  S.beam([x, top + 0.7, z + 0.2], tip, 0.5, 0.6, PAL.hazeLight)
  S.beam([x, top + 0.9, z], [x, top + 0.35, z + 2.6], 0.5, 0.55, PAL.hazeLight) // counter-jib
  S.box(1.2, 0.8, 1.0, x, top - 0.25, z + 2.5, PAL.steelDark)
  F.beam([x, top + 2.25, z], [x, tip[1] + 0.3, lerp(z, tip[2], 0.72)], 0.1, 0.1, PAL.steelDark)
  F.beam([x, top + 2.25, z], [x, top + 0.6, z + 2.5], 0.1, 0.1, PAL.steelDark)
  lamp.box(0.3, 0.3, 0.3, x, top + 2.3, z, 0xffffff)

  // The cable: out of the kiosk, up the column, in loops under the arm, then down to the socket.
  const r = 0.17
  S.tube([POWER.kiosk + 2.6, QY + 0.2, z + 1.6], [x - 0.75, QY + 0.2, z + 1.6], r, PAL.orange, 8)
  S.tube([x - 0.75, QY + 0.2, z + 1.6], [x - 0.66, QY + 0.2, z], r, PAL.orange, 8)
  S.tube([x - 0.66, QY + 0.14, z], [x - 0.66, top + 0.5, z], r, PAL.orange, 8)
  const loops = 3
  for (let i = 0; i < loops; i++) {
    const za = lerp(z - 0.5, tip[2], i / loops)
    const zb = lerp(z - 0.5, tip[2], (i + 1) / loops)
    const ya = lerp(top + 0.4, tip[1] - 0.4, i / loops)
    const yb = lerp(top + 0.4, tip[1] - 0.4, (i + 1) / loops)
    const a = new THREE.Vector3(x - (i ? 0 : 0.66), ya, za)
    const b = new THREE.Vector3(x, yb, zb)
    S.rope(new THREE.QuadraticBezierCurve3(a, new THREE.Vector3(x, Math.min(ya, yb) - 2.0, (za + zb) / 2), b), r, PAL.orange, 10, 6)
  }
  const drop = new THREE.QuadraticBezierCurve3(new THREE.Vector3(x, tip[1] - 0.4, tip[2]), new THREE.Vector3(x, y - 0.5, zh + 6.2), new THREE.Vector3(x, y, zh + 0.6))
  S.rope(drop, r, PAL.orange, 22, 6)

  // Substation kiosk: louvred steel box on a plinth, a beacon on the roof that shows the link is live.
  const kx = POWER.kiosk
  S.box(6.0, 0.25, 3.2, kx, QY, z + 1.6, PAL.concrete)
  S.box(5.4, 2.7, 2.6, kx, QY + 0.25, z + 1.6, PAL.hazeLight)
  S.box(5.7, 0.16, 2.9, kx, QY + 2.95, z + 1.6, PAL.steelDark)
  S.box(5.44, 0.3, 2.64, kx, QY + 0.35, z + 1.6, PAL.yellow)
  for (const dx of [-1.7, 0, 1.7]) S.box(1.2, 1.3, 2.66, kx + dx, QY + 1.1, z + 1.6, PAL.hazeDark)
  F.cyl(0.05, 0.9, kx + 2.2, QY + 3.11, z + 1.6, PAL.steelDark, 6)
  status.ball(0.34, 0.34, 0.34, kx + 2.2, QY + 4.2, z + 1.6, 0xffffff)
  status.box(0.5, 0.5, 0.06, kx + 2.74, QY + 1.9, z + 1.6, 0xffffff, undefined, Math.PI / 2)
}

// ----------------------------------------------------------------- visitors

/**
 * The gangway: a stair tower on the quay (five flights, a canopy on top) and a covered ramp from its top
 * landing down to the flight-deck edge. The tower is the quay's; the ramp reaches the ship. People who
 * are on it go in `crowd`.
 */
function addGangway(S, F, B, crowd, rnd) {
  const { x0, x1, z0, z1, flights, rise } = VISIT
  const landing = 2.2
  const lanes = [(z0 + z1) / 2 + 1.75, (z0 + z1) / 2 - 1.75] // flights alternate: town side, ship side
  const top = QY + flights * rise
  const visitor = () => COL.clothes[Math.floor(rnd() * COL.clothes.length)]
  S.box(x1 - x0 + 0.6, 0.2, z1 - z0 + 0.6, (x0 + x1) / 2, QY, (z0 + z1) / 2, PAL.concrete)
  for (const x of [x0 + 0.15, x0 + landing, x1 - landing, x1 - 0.15]) for (const z of [z0 + 0.15, z1 - 0.15]) S.box(0.3, top + 3.3 - QY, 0.3, x, QY, z, PAL.white)
  for (let k = 0; k < flights; k++) {
    const east = k % 2 === 0 // flight 0 climbs from the east end, where the queue comes in
    const z = lanes[k % 2]
    const xa = east ? x1 - landing : x0 + landing
    const xb = east ? x0 + landing : x1 - landing
    const ya = QY + k * rise
    const yb = ya + rise
    S.beam([xa, ya - 0.08, z], [xb, yb - 0.08, z], 2.6, 0.2, PAL.hazeLight)
    for (const dz of [-1.3, 1.3]) {
      F.beam([xa, ya + 1.0, z + dz], [xb, yb + 1.0, z + dz], 0.06, 0.06, PAL.leaf)
      F.beam([xa, ya + 0.5, z + dz], [xb, yb + 0.5, z + dz], 0.04, 0.04, PAL.white)
    }
    // The landing this flight reaches, across the full depth of the tower.
    const lx = east ? x0 + landing / 2 : x1 - landing / 2
    S.box(landing, 0.2, z1 - z0, lx, yb - 0.2, (z0 + z1) / 2, PAL.hazeLight)
    const outer = east ? x0 + 0.1 : x1 - 0.1
    F.beam([outer, yb + 1.0, z0], [outer, yb + 1.0, z1], 0.06, 0.06, PAL.leaf)
    for (let n = 0; n < 2; n++) {
      const t = 0.2 + 0.6 * rnd()
      crowd.push([lerp(xa, xb, t), lerp(ya, yb, t) + 0.05, z + (rnd() - 0.5) * 1.4, visitor()])
    }
  }
  // Canopy over the tower, on a green fascia.
  S.box(x1 - x0 + 1.6, 0.25, z1 - z0 + 1.6, (x0 + x1) / 2, top + 3.3, (z0 + z1) / 2, PAL.white)
  S.box(x1 - x0 + 1.7, 0.5, z1 - z0 + 1.7, (x0 + x1) / 2, top + 2.8, (z0 + z1) / 2, PAL.leaf)

  // The ramp: hinged on the top landing, resting on the deck edge, under a striped cover.
  const bx = VISIT.bridge
  const a = [bx, top, z0]
  const deckY = G.Y_DECK + 0.06
  const b = [bx, deckY, shellEdge(bx) - 0.5]
  B.beam([a[0], a[1] - 0.12, a[2]], [b[0], b[1] - 0.12, b[2]], 2.4, 0.24, PAL.hazeLight)
  for (const dx of [-1.2, 1.2]) {
    B.beam([bx + dx, a[1] + 0.55, a[2]], [bx + dx, b[1] + 0.55, b[2]], 0.08, 1.1, PAL.white)
    B.beam([bx + dx, a[1] - 0.5, a[2]], [bx + dx, b[1] - 0.5, b[2]], 0.18, 0.6, PAL.leaf)
  }
  const bays = 8
  for (let i = 0; i < bays; i++) {
    const t0 = i / bays
    const t1 = (i + 1) / bays
    const p0 = [bx, lerp(a[1], b[1], t0) + 2.65, lerp(a[2], b[2], t0)]
    const p1 = [bx, lerp(a[1], b[1], t1) + 2.65, lerp(a[2], b[2], t1)]
    B.beam(p0, p1, 2.9, 0.08, i % 2 ? PAL.white : PAL.leaf)
    for (const dx of [-1.2, 1.2]) B.beam([bx + dx, p0[1] - 1.55, p0[2]], [bx + dx, p0[1], p0[2]], 0.07, 0.07, PAL.white)
  }
  for (const t of [0.2, 0.42, 0.68, 0.86]) crowd.push([bx + (rnd() - 0.5) * 1.2, lerp(a[1], b[1], t) + 0.02, lerp(a[2], b[2], t), visitor()])
  // Flap onto the deck, and a gate frame where the ramp lands.
  B.beam([bx, deckY - 0.03, b[2] + 0.1], [bx, G.Y_DECK + 0.03, b[2] - 1.5], 2.4, 0.06, PAL.yellow)
  for (const dx of [-1.25, 1.25]) B.box(0.14, 2.5, 0.14, bx + dx, G.Y_DECK, b[2] - 0.1, PAL.leaf)
  B.box(2.64, 0.3, 0.14, bx, G.Y_DECK + 2.3, b[2] - 0.1, PAL.leaf)
  return { top }
}

/** Where the deck edge is at station x: the ramp lands there. */
function shellEdge(x) {
  return hullHalfBreadth(x, G.Y_TOP, 1)
}

/** The ticket kiosk, the queue between its barriers, and a row of banners. */
function addVisitorQueue(S, F, lamp, crowd, rnd) {
  const z = QUEUE_Z
  const xa = VISIT.x1 + 0.8
  const xb = VISIT.kiosk - 3.2
  const visitor = () => COL.clothes[Math.floor(rnd() * COL.clothes.length)]
  for (const dz of [-1.1, 1.1]) {
    F.beam([xa, QY + 0.95, z + dz], [xb, QY + 0.95, z + dz], 0.05, 0.08, PAL.leaf)
    for (let x = xa; x <= xb + 0.01; x += (xb - xa) / 10) F.cyl(0.05, 1.0, x, QY, z + dz, PAL.steelDark, 6)
  }
  for (let x = xa + 0.4; x < xb; x += 0.86) crowd.push([x + (rnd() - 0.5) * 0.3, QY, z + (rnd() - 0.5) * 1.1, visitor()])
  // Kiosk
  const kx = VISIT.kiosk
  S.box(3.8, 2.7, 3.2, kx, QY, z, PAL.white)
  S.box(3.84, 0.9, 3.24, kx, QY + 1.1, z, PAL.bootTop)
  S.box(4.9, 0.22, 4.4, kx, QY + 2.7, z, PAL.leaf)
  S.box(3.9, 0.8, 0.12, kx, QY + 2.92, z - 2.0, PAL.leaf)
  for (const dx of [-1.2, 0, 1.2]) lamp.box(0.5, 0.08, 0.5, kx + dx, QY + 2.6, z - 1.9, 0xffffff)
  crowd.push([kx - 2.6, QY, z - 0.6, visitor()], [kx - 2.7, QY, z + 0.5, visitor()], [kx + 0.3, QY, z - 2.6, PAL.leaf])
  // Banners: tall flags down the far side of the queue.
  const tints = [PAL.leaf, PAL.white, PAL.yellow, PAL.leaf, PAL.white]
  tints.forEach((tint, i) => {
    const x = xa + 2.5 + i * ((xb - xa - 5) / (tints.length - 1))
    F.cyl(0.07, 6.4, x, QY, z + 2.6, PAL.white, 6)
    S.box(0.06, 4.6, 1.1, x, QY + 1.6, z + 3.2, tint)
  })
}

// ----------------------------------------------------------------- behind the apron

/** A pitched-roof shed between x0 and x1: light walls, a muted roof, sliding doors toward the quay, a lit clerestory. */
function addShed(S, win, x0, x1, wall, roof) {
  const { z0, z1, eave, ridge } = SHEDS
  const cx = (x0 + x1) / 2
  const cz = (z0 + z1) / 2
  const len = x1 - x0
  S.box(len, eave, z1 - z0, cx, QY, cz, wall)
  for (const side of [-1, 1]) {
    const ze = side < 0 ? z0 - 0.7 : z1 + 0.7
    S.beam([cx, QY + eave - 0.2, ze], [cx, QY + ridge, cz], len + 1.2, 0.3, roof)
    win.box(len - 8, 1.0, 0.1, cx, QY + eave - 1.7, side < 0 ? z0 - 0.04 : z1 + 0.04, 0xffffff) // clerestory strip
  }
  for (const x of [x0, x1]) {
    S.face([[x, QY + eave, z0], [x, QY + eave, z1], [x, QY + ridge - 0.1, cz]], wall, [x - cx, 0, 0])
  }
  S.box(len + 1.3, 0.5, 1.4, cx, QY + ridge - 0.2, cz, PAL.hazeDark) // ridge vent
  // Sliding doors on the quay side, some of them open on the dark inside.
  const bays = Math.round(len / 18)
  for (let i = 0; i < bays; i++) {
    const x = x0 + ((i + 0.5) * len) / bays
    S.box(7.0, 4.8, 0.2, x, QY, z0 - 0.08, i % 3 === 1 ? PAL.bootTop : PAL.hazeDark)
    S.box(7.6, 0.3, 0.3, x, QY + 4.8, z0 - 0.12, PAL.steelDark)
  }
}

/** A 40 ft container, long side along x. */
function addContainer(S, x, y, z, colour) {
  S.box(12.2, 2.6, 2.44, x, y, z, colour)
  S.box(0.08, 2.3, 2.2, x + 6.11, y + 0.15, z, blend(colour, PAL.bootTop, 0.35)) // door end
}

function addContainerYard(S, rnd) {
  for (const z of YARD_ROWS) {
    for (let x = YARD.x0 + 7; x < YARD.x1 - 6; x += 13.2) {
      const high = Math.floor(rnd() * 3.6) // some slots stay empty
      for (let k = 0; k < high; k++) addContainer(S, x + (rnd() - 0.5) * 0.3, QY + k * 2.6, z, PAL.container[Math.floor(rnd() * PAL.container.length)])
    }
  }
}

/** A lamp post with two heads, arms along z. */
function addLampPost(F, lamp, x, y, z, height, reach = 1.7) {
  F.cyl(0.16, height, x, y, z, PAL.hazeDark, 8, 0.55)
  F.cyl(0.28, 0.5, x, y, z, PAL.hazeDark, 8)
  F.beam([x, y + height - 0.1, z - reach], [x, y + height - 0.1, z + reach], 0.12, 0.12, PAL.hazeDark)
  for (const dz of [-reach, reach]) lamp.box(0.5, 0.14, 1.0, x, y + height - 0.28, z + dz * 0.82, 0xffffff)
}

/** A 12 m coach, pointing along +x. */
function addCoach(S, win, x, z) {
  const P = placer(S, x, z, 0)
  for (const u of [2.2, 9.4]) for (const w of [-1.1, 1.1]) P.wheel(u, w, 0.5, 0.34)
  P.box(12, 2.9, 2.55, 6, QY + 0.4, 0, PAL.white)
  P.box(12.04, 0.7, 2.59, 6, QY + 0.5, 0, PAL.leaf)
  P.box(11.2, 1.0, 2.6, 6.2, QY + 1.85, 0, PAL.bootTop)
  P.box(0.1, 1.5, 2.3, 12.02, QY + 1.5, 0, PAL.bootTop)
  win.box(0.5, 0.18, 1.6, 12.02, QY + 2.95, 0, 0xffffff)
}

/** One car, built round the origin and pointing along +x. Instances tint the body; glass and tyres stay dark. */
function carGeometry() {
  const S = solidKit()
  const dark = new THREE.Color(0.06, 0.07, 0.08)
  S.box(4.3, 0.62, 1.76, 0, 0.3, 0, 0xffffff)
  S.box(2.3, 0.55, 1.6, -0.25, 0.92, 0, 0xffffff)
  S.box(2.34, 0.34, 1.64, -0.25, 0.98, 0, dark)
  for (const u of [-1.35, 1.35]) S.tube([u, 0.32, -0.9], [u, 0.32, 0.9], 0.32, dark, 10)
  return S.geometry()
}

function buildCars(M, rnd) {
  const spots = []
  const rows = [PARK.z0 + 2.6, PARK.z0 + 7.9, PARK.z0 + 20.1, PARK.z0 + 25.4]
  rows.forEach((z, r) => {
    for (let x = PARK.x0 + 1.4; x < PARK.x1 - 1; x += 2.6) if (rnd() < 0.58) spots.push([x, z + (rnd() - 0.5) * 0.4, (r % 2 ? 1 : -1) * Math.PI / 2])
  })
  const cars = new THREE.InstancedMesh(carGeometry(), M.paint, spots.length)
  const dummy = new THREE.Object3D()
  const colour = new THREE.Color()
  spots.forEach(([x, z, yaw], i) => {
    dummy.position.set(x, QY, z)
    dummy.rotation.y = yaw
    dummy.updateMatrix()
    cars.setMatrixAt(i, dummy.matrix)
    cars.setColorAt(i, colour.set(COL.cars[Math.floor(rnd() * COL.cars.length)]))
  })
  cars.castShadow = true
  cars.receiveShadow = true
  return cars
}

/** The shore behind the quay: the plain as a coloured grid, its sea wall, and the hills that stand on it. */
function buildLand(deep) {
  const xs = []
  const zs = []
  for (let x = -COAST; x <= COAST; x += Math.abs(x) < 1500 ? 75 : 392) xs.push(x)
  for (let z = BACK; z <= COAST; z += z < 1500 ? 60 : 380) zs.push(z)
  const pos = []
  const col = []
  const idx = []
  const urban = new THREE.Color(COL.urban)
  const field = new THREE.Color(COL.field)
  const dry = new THREE.Color(COL.fieldDry)
  const c = new THREE.Color()
  const rnd = seeded(77)
  for (const x of xs) {
    for (const z of zs) {
      pos.push(x, QY, z)
      const town = Math.exp(-Math.pow((x + 120) / 820, 2) - Math.pow((z - 280) / 430, 2))
      c.copy(field).lerp(dry, rnd() * 0.8).lerp(urban, smoothstep(0.12, 0.5, town))
      c.multiplyScalar(0.94 + rnd() * 0.1)
      hazed(c, x, z, 0.7)
      col.push(c.r, c.g, c.b)
    }
  }
  for (let i = 0; i < xs.length - 1; i++) {
    for (let j = 0; j < zs.length - 1; j++) {
      const a = i * zs.length + j
      const d = a + zs.length
      idx.push(a, a + 1, d, a + 1, d + 1, d)
    }
  }
  const plain = new THREE.BufferGeometry()
  plain.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  plain.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
  plain.setIndex(idx)
  plain.computeVertexNormals()

  const S = solidKit()
  S.add(plain, IDENTITY, null)
  // Sea wall along the shore, either side of the quay; under water it sinks into the deep like the quay does.
  S.face([[-COAST, -1.2, BACK], [COAST, -1.2, BACK], [COAST, QY, BACK], [-COAST, QY, BACK]], COL.stone, [0, 0, -1])
  for (const [xa, xb] of [[-COAST, X0], [X1, COAST]]) S.box(xb - xa, 0.5, 1.2, (xa + xb) / 2, QY - 0.1, BACK + 0.4, COL.coping)
  deep.box(2 * COAST, 7.8, 0.6, 0, -9, BACK + 0.3, 0xffffff, DEEP_TOP)
  deep.box(2 * COAST, -9 - BED, 0.6, 0, BED, BACK + 0.3, 0xffffff)

  const hills = HILLS.map((h) => makeRidge({ ...h, base: QY, haze: 0.55, tones: [COL.field, COL.hillLow, COL.hillHigh] }))
  hills.forEach((h) => S.add(h.geometry(), IDENTITY, null))
  /** Height of the ground at (x, z): the plain, or a hill where one stands. */
  const ground = (x, z) => hills.reduce((y, h) => Math.max(y, h.heightAt(x, z)), QY)
  return { kit: S, ground }
}

/** Roads on the shore: the two gates off the quay and the road along the back of the sheds. */
function addShoreRoads(S, F, lamp) {
  for (const x of GATES) S.box(7, 0.08, SHORE_ROAD.z0 - BACK, x, QY, (BACK + SHORE_ROAD.z0) / 2, COL.asphalt)
  S.box(SHORE_ROAD.x1 - SHORE_ROAD.x0, 0.08, SHORE_ROAD.z1 - SHORE_ROAD.z0, (SHORE_ROAD.x0 + SHORE_ROAD.x1) / 2, QY, (SHORE_ROAD.z0 + SHORE_ROAD.z1) / 2, COL.asphalt)
  for (let x = -480; x <= 480; x += 60) addLampPost(F, lamp, x, QY, SHORE_ROAD.z1 + 1.2, 8.5, 1.3)
}

/** A unit house: walls on a deep footing and a gable roof, one metre each way. Each instance sets its size and wall colour. */
function houseGeometry() {
  const S = solidKit()
  const roof = new THREE.Color(0.47, 0.41, 0.4)
  S.box(1, 0.95, 1, 0, -0.25, 0, 0xffffff)
  S.face([[-0.54, 0.67, -0.57], [0.54, 0.67, -0.57], [0.54, 1, 0], [-0.54, 1, 0]], roof, [0, 1, -1])
  S.face([[-0.54, 0.67, 0.57], [0.54, 0.67, 0.57], [0.54, 1, 0], [-0.54, 1, 0]], roof, [0, 1, 1])
  S.face([[-0.5, 0.7, -0.5], [-0.5, 0.7, 0.5], [-0.5, 1, 0]], 0xffffff, [-1, 0, 0])
  S.face([[0.5, 0.7, -0.5], [0.5, 0.7, 0.5], [0.5, 1, 0]], 0xffffff, [1, 0, 0])
  return S.geometry()
}

/**
 * The town, low and regular: a waterfront row, streets parallel to the shore with a row of houses on each
 * side, tight round the harbour and thinning out, and an old quarter on the first rise.
 * Each plot is [x, y, z, width, height, depth, yaw].
 */
function townPlots(rnd, ground) {
  const plots = []
  for (let x = -1180; x < 900; x += 12 + rnd() * 3) {
    if (x > -180 && x < 180) continue // the sheds stand here
    plots.push([x, BACK + 20 + rnd() * 1.5, 10 + rnd() * 2, 8 + rnd() * 3.5, 9 + rnd() * 2, 0])
  }
  for (let street = SHORE_ROAD.z1 + 24; street < 1100; street += 46) {
    for (const off of [-10, 10]) {
      const z = street + off
      for (let x = -1500; x < 1300; x += 13.5) {
        if (Math.abs(((x + 2000) % 108) - 54) < 6) continue // a cross street
        if (Math.abs(x - CHURCH.x - 4) < 34 && Math.abs(z - CHURCH.z) < 24) continue // the church square
        const dens = Math.exp(-Math.pow((x + 60) / 860, 2) - Math.pow((z - 300) / 410, 2))
        if (rnd() > dens * 1.1) continue
        const tall = rnd() < 0.06 * dens
        plots.push([x + (rnd() - 0.5) * 1.5, z + (rnd() - 0.5) * 2, 9.5 + rnd() * 3, tall ? 12 + rnd() * 4 : 6.5 + rnd() * 3, 8 + rnd() * 2.5, rnd() < 0.86 ? 0 : Math.PI / 2])
      }
    }
  }
  const old = HILLS[0]
  for (let i = 0; i < 170; i++) {
    const a = (rnd() - 0.5) * old.len * 0.6
    const b = (rnd() - 0.5) * old.wid * 0.56
    const x = old.x + a * Math.cos(old.yaw) - b * Math.sin(old.yaw)
    const z = old.z + a * Math.sin(old.yaw) + b * Math.cos(old.yaw)
    plots.push([x, z, 8 + rnd() * 4, 6.5 + rnd() * 3, 8 + rnd() * 2, old.yaw + (rnd() < 0.7 ? 0 : Math.PI / 2)])
  }
  return plots.map(([x, z, w, h, d, yaw]) => [x, ground(x, z), z, w, h, d, yaw])
}

function buildTown(M, plots, rnd) {
  const houses = new THREE.InstancedMesh(houseGeometry(), M.land, plots.length)
  const dummy = new THREE.Object3D()
  const colour = new THREE.Color()
  plots.forEach(([x, y, z, w, h, d, yaw], i) => {
    dummy.position.set(x, y, z)
    dummy.rotation.y = yaw
    dummy.scale.set(w, h, d)
    dummy.updateMatrix()
    houses.setMatrixAt(i, dummy.matrix)
    colour.set(COL.walls[Math.floor(rnd() * COL.walls.length)]).multiplyScalar(0.9 + rnd() * 0.16)
    houses.setColorAt(i, hazed(colour, x, z))
  })
  houses.receiveShadow = true
  return houses
}

/**
 * Windows for the town, one small pane each, on the walls that face the sea and the hills. By day they
 * are dark glass; at dusk the glow material lights them.
 */
function buildTownWindows(M, plots, rnd) {
  const panes = [] // [x, y, z, yaw, width]
  for (const [x, y, z, w, h, d, yaw] of plots) {
    if (rnd() < 0.2) continue
    const wall = 0.7 * h
    const floors = Math.max(1, Math.floor((wall - 1.2) / 2.8))
    const bays = Math.floor(w / 3.1)
    const cos = Math.cos(yaw)
    const sin = Math.sin(yaw)
    for (const side of [-1, 1]) {
      for (let k = 0; k < bays; k++) {
        if (rnd() > 0.42) continue
        const lx = ((k + 0.5) / bays - 0.5) * w
        const lz = side * (d / 2 + 0.06)
        const floor = Math.floor(rnd() * floors)
        panes.push([x + lx * cos + lz * sin, y + 1.7 + floor * 2.8, z - lx * sin + lz * cos, yaw + (side < 0 ? Math.PI : 0), 1.1 + rnd() * 0.9])
      }
    }
  }
  const windows = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), M.window, panes.length)
  const dummy = new THREE.Object3D()
  panes.forEach(([x, y, z, yaw, width], i) => {
    dummy.position.set(x, y, z)
    dummy.rotation.y = yaw
    dummy.scale.set(width, 1.25, 1)
    dummy.updateMatrix()
    windows.setMatrixAt(i, dummy.matrix)
  })
  return windows
}

/** The church the town is built round: a nave, and a square tower under a spire. */
function addChurch(S, x, z) {
  const wall = hazed(new THREE.Color(COL.walls[1]), x, z)
  const roof = hazed(new THREE.Color(0x7b6a66), x, z)
  S.box(30, 11, 12, x, QY, z, wall)
  for (const side of [-1, 1]) S.beam([x, QY + 10.8, z + side * 6.6], [x, QY + 16, z], 30.8, 0.4, roof)
  for (const end of [-15, 15]) S.face([[x + end, QY + 11, z - 6], [x + end, QY + 11, z + 6], [x + end, QY + 15.8, z]], wall, [end, 0, 0])
  S.box(7, 27, 7, x + 18.5, QY, z, wall)
  S.cyl(4.6, 13, x + 18.5, QY + 27, z, roof, 8, 0.03)
}

/** A unit tree, one metre tall: a short trunk and a soft crown. */
function treeGeometry() {
  const S = solidKit()
  S.cyl(0.06, 0.42, 0, 0, 0, new THREE.Color(0.42, 0.32, 0.25), 5, 0.7)
  S.ball(0.4, 0.34, 0.4, 0, 0.66, 0, new THREE.Color(0.8, 0.8, 0.8), new THREE.Color(1.14, 1.14, 1.14), 1)
  return S.geometry()
}

/** Trees: a row behind the apron, the market square, along the shore road, in the streets and squares of the town. */
function buildTrees(M, rnd, ground) {
  const spots = [] // [x, z, height]
  for (let x = X0 + 8; x < X1; x += 11) if (GATES.every((g) => Math.abs(x - g) > 7)) spots.push([x, BACK + 3.4, 7 + rnd() * 2.5])
  for (let x = MARKET.x0 + 6; x < MARKET.x1; x += 12) spots.push([x, MARKET.back[1] + 9, 6.5 + rnd() * 1.5])
  for (let x = -1150; x < 900; x += 19) if (rnd() < 0.8) spots.push([x + rnd() * 6, SHORE_ROAD.z0 - 3.2, 7 + rnd() * 3])
  // In town they stand in the back gardens, between the rows.
  for (let i = 0; i < 180; i++) {
    const row = Math.floor(rnd() * 9)
    spots.push([-760 + rnd() * 1400, SHORE_ROAD.z1 + 47 + row * 46 + (rnd() - 0.5) * 8, 7 + rnd() * 4])
  }
  const trees = new THREE.InstancedMesh(treeGeometry(), M.land, spots.length)
  const dummy = new THREE.Object3D()
  const colour = new THREE.Color()
  spots.forEach(([x, z, h], i) => {
    dummy.position.set(x, ground(x, z) - 0.3, z)
    dummy.rotation.y = rnd() * 6.28
    dummy.scale.set(h * (0.9 + rnd() * 0.3), h, h * (0.9 + rnd() * 0.3))
    dummy.updateMatrix()
    trees.setMatrixAt(i, dummy.matrix)
    trees.setColorAt(i, hazed(colour.set(COL.greens[Math.floor(rnd() * COL.greens.length)]), x, z))
  })
  trees.castShadow = true
  return trees
}

// ----------------------------------------------------------------- people

/** Stallholders behind their tables, shoppers in the aisle, and people on their way between market, coaches and gangway. */
function marketCrowd(crowd, rnd) {
  const pick = (list) => list[Math.floor(rnd() * list.length)]
  const [zA, zB] = MARKET.front
  const n = Math.round((MARKET.x1 - MARKET.x0) / MARKET.stall)
  for (let i = 0; i < n; i++) {
    const x = MARKET.x0 + (i + 0.5) * MARKET.stall
    if (rnd() < 0.85) crowd.push([x + (rnd() - 0.5) * 2, QY, zA - 0.5, PAL.leafDeep]) // stallholders wear the ship's green
    if (rnd() < 0.85) crowd.push([x + (rnd() - 0.5) * 2, QY, zB + 0.5, PAL.leafDeep])
  }
  for (let i = 0; i < 44; i++) {
    // Most stand at a table; the rest walk the middle of the aisle.
    const atTable = rnd() < 0.62
    const side = rnd() < 0.5 ? 0 : 1
    const z = atTable ? (side ? zB - 1.75 : zA + 1.75) + (rnd() - 0.5) * 0.3 : lerp(zA + 2.4, zB - 2.4, rnd())
    crowd.push([lerp(MARKET.x0 + 0.5, MARKET.x1 - 0.5, rnd()), QY, z, pick(COL.clothes)])
  }
  for (let i = 0; i < 10; i++) crowd.push([lerp(MARKET.x0 - 6, MARKET.x1 + 6, rnd()), QY, (i % 2 ? MARKET.back[0] - 2 : MARKET.back[1] + 2) + (rnd() - 0.5) * 3, pick(COL.clothes)])
  // On the visitors' way: between the car park, the coaches, the market and the queue.
  for (let i = 0; i < 9; i++) crowd.push([lerp(MARKET.x1 + 4, WALKWAY.x - 2, rnd()), QY, WALKWAY.z + (rnd() - 0.5) * 1.6, pick(COL.clothes)])
  for (let i = 0; i < 7; i++) crowd.push([WALKWAY.x + (rnd() - 0.5) * 1.6, QY, lerp(QUEUE_Z + 2, PARK.z0 - 1, rnd()), pick(COL.clothes)])
  for (const x of COACHES.xs) for (let i = 0; i < 2; i++) crowd.push([x + 9.5 + rnd() * 2, QY, COACHES.z + 2 + rnd() * 1.6, pick(COL.clothes)])
}

/** Dockers in orange where the work is. */
function workCrowd(crowd) {
  const spots = [
    [45.6, WALL + 12.2], [42.3, WALL + 11.9], [46.9, WALL + 4.4], [41.2, WALL + 6.1], [33.5, WALL + 8.4], [29.2, WALL + 8.8],
    [21.4, WALL + 8.6], [20.2, WALL + 21.5], [27.8, WALL + 21.2], [36.1, WALL + 21.6], [39.9, WALL + 9.2],
    [-76.2, WALL + 6.4], [-81.6, WALL + 6.6], [-70.4, WALL + 6.7], [-66.5, WALL + 11.2], [-60.6, WALL + 6.3], [-57.2, WALL + 6.6],
    [-97.4, WALL + 7.3], [-101.2, WALL + 9.8], [-93.2, WALL + 4.6],
    [-2.2, WALL + 3.2], [78.2, WALL + 3.1], [126.4, WALL + 3.3], [-110.4, WALL + 3.2],
  ]
  for (const [x, z] of spots) crowd.push([x, QY, z, PAL.orange])
}

function buildPeople(M, crowd, rnd) {
  const S = solidKit()
  S.add(new THREE.CapsuleGeometry(0.17, 1.08, 2, 6), new THREE.Matrix4().makeTranslation(0, 0.71, 0), 0xffffff)
  S.add(new THREE.SphereGeometry(0.14, 6, 4), new THREE.Matrix4().makeTranslation(0, 1.6, 0), new THREE.Color(1.25, 1.25, 1.25)) // head a shade lighter
  const people = new THREE.InstancedMesh(S.geometry(), M.paint, crowd.length)
  const m = new THREE.Matrix4()
  const colour = new THREE.Color()
  crowd.forEach(([x, y, z, c], i) => {
    const size = 0.92 + rnd() * 0.12
    people.setMatrixAt(i, m.makeScale(size, size, size).setPosition(x, y, z))
    people.setColorAt(i, colour.set(c))
  })
  people.receiveShadow = true
  return people
}

// ----------------------------------------------------------------- the tender

/** The lines of the tender's hull, in its own frame: x toward the bow, y above its waterline. */
function tenderLines() {
  const L = TENDER.length / 2
  const B = TENDER.beam / 2
  const plan = (x) => {
    if (x <= 3) return lerp(0.88 * B, B, smoothstep(-L, -L + 4, x))
    return Math.max(0.07, B * Math.pow(Math.max(0, 1 - Math.pow((x - 3) / (L - 3), 2.1)), 0.8))
  }
  const sheer = (x) => 1.9 + 1.6 * Math.pow(clamp01((x - 1) / (L - 1)), 2)
  const keel = (x) => -2.3 + 1.1 * smoothstep(-9, -L, x) + 2.2 * Math.pow(clamp01((x - 8) / (L - 8)), 2.4)
  const waterline = (x) => plan(x) * (1 - 0.2 * smoothstep(-2, L, x))
  return { L, B, plan, sheer, keel, waterline }
}

/** Shell, transom and deck of the tender as one painted geometry. */
function tenderHullGeometry(T) {
  const tones = { anti: new THREE.Color(PAL.antifoul), dark: new THREE.Color(COL.tenderHull), band: new THREE.Color(PAL.leaf), deck: new THREE.Color(COL.tenderDeck) }
  const nx = 26
  const xs = []
  for (let i = 0; i <= nx; i++) xs.push(-T.L + (2 * T.L * i) / nx)
  // One half section from the keel up: [y, half-breadth, paint]. Doubled points make a crisp paint line.
  const section = (x) => {
    const k = T.keel(x)
    const w = T.waterline(x)
    const d = T.plan(x)
    const top = T.sheer(x)
    return [
      [k, 0, 'anti'],
      [k + 0.04, 0.5 * w, 'anti'],
      [lerp(k, 0.18, 0.55), 0.93 * w, 'anti'],
      [0.18, w, 'anti'],
      [0.18, w, 'dark'],
      [top - 0.85, lerp(w, d, 0.8), 'dark'],
      [top - 0.85, lerp(w, d, 0.8), 'band'],
      [top - 0.45, lerp(w, d, 0.93), 'band'],
      [top - 0.45, lerp(w, d, 0.93), 'dark'],
      [top, d, 'dark'],
    ]
  }
  const pos = []
  const col = []
  const idx = []
  const put = (x, y, z, tone) => {
    pos.push(x, y, z)
    col.push(tones[tone].r, tones[tone].g, tones[tone].b)
    return pos.length / 3 - 1
  }
  const ny = section(0).length
  for (const side of [1, -1]) {
    const base = pos.length / 3
    for (const x of xs) for (const [y, z, tone] of section(x)) put(x, y, side * z, tone)
    for (let i = 0; i < nx; i++) {
      for (let j = 0; j < ny - 1; j++) {
        const a = base + i * ny + j
        const b = a + ny
        if (side > 0) idx.push(a, b, a + 1, b, b + 1, a + 1)
        else idx.push(a, a + 1, b, b, a + 1, b + 1)
      }
    }
  }
  // Transom: a fan round the aftermost section, up the starboard side and down the port side.
  const aft = section(-T.L)
  const hub = put(-T.L, aft[ny - 1][0] - 1.2, 0, 'dark')
  const rim = [...aft.map(([y, z, tone]) => put(-T.L, y, z, tone)), ...aft.map(([y, z, tone]) => put(-T.L, y, -z, tone)).reverse()]
  for (let i = 0; i + 1 < rim.length; i++) idx.push(hub, rim[i], rim[i + 1])
  // Deck
  const deck = xs.map((x) => [put(x, T.sheer(x), T.plan(x), 'deck'), put(x, T.sheer(x), -T.plan(x), 'deck')])
  for (let i = 0; i < nx; i++) idx.push(deck[i][0], deck[i + 1][0], deck[i][1], deck[i + 1][0], deck[i + 1][1], deck[i][1])

  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}

/** The tender, built round its own origin (amidships on the waterline, bow toward +x). */
function buildTender(M) {
  const T = tenderLines()
  const S = solidKit()
  const glass = solidKit()
  const lamp = solidKit()
  S.add(tenderHullGeometry(T), IDENTITY, null)

  // Bulwark: low along the cargo deck, higher round the bow.
  for (const side of [1, -1]) {
    for (let x = -T.L; x < T.L - 0.5; x += 2.5) {
      const xb = Math.min(x + 2.5, T.L - 0.2)
      const h = 0.55 + 0.45 * smoothstep(8, T.L, x)
      S.beam([x, T.sheer(x) + h / 2, side * (T.plan(x) - 0.07)], [xb, T.sheer(xb) + h / 2, side * (T.plan(xb) - 0.07)], 0.14, h, COL.tenderHull)
    }
  }
  S.box(0.16, 0.55, 2 * T.plan(-T.L) - 0.1, -T.L + 0.08, T.sheer(-T.L), 0, COL.tenderHull)

  // House aft: accommodation, wheelhouse over it, the funnel with its green band, a mast.
  const d0 = T.sheer(-10)
  S.box(9.6, 2.5, 6.3, -11.3, d0, 0, PAL.white)
  S.box(5.6, 2.3, 5.2, -9.9, d0 + 2.5, 0, PAL.white)
  S.box(6.4, 0.18, 5.9, -9.8, d0 + 4.8, 0, PAL.hazeLight)
  glass.box(5.66, 0.85, 5.26, -9.9, d0 + 3.55, 0, 0xffffff)
  glass.box(9.66, 0.6, 6.36, -11.3, d0 + 1.25, 0, 0xffffff)
  S.cyl(0.75, 2.5, -14.4, d0 + 2.5, 0, COL.tenderHull, 14)
  S.cyl(0.79, 0.7, -14.4, d0 + 3.7, 0, PAL.leaf, 14)
  S.cyl(0.09, 3.4, -9.4, d0 + 4.98, 0, PAL.hazeDark, 6)
  S.box(0.25, 0.25, 2.6, -9.4, d0 + 7.2, 0, PAL.hazeDark)
  S.box(0.3, 0.3, 1.9, -9.4, d0 + 8.0, 0, PAL.white)
  lamp.box(0.4, 0.16, 1.4, -6.95, d0 + 4.5, 0, 0xffffff) // floodlight over the cargo deck

  // Cargo deck: three reefer boxes to port, pallet bins to starboard, a knuckle-boom crane forward.
  const cargo = T.sheer(0)
  for (let i = 0; i < 3; i++) {
    const x = -4.6 + i * 3.3
    S.box(3.0, 2.5, 2.4, x, cargo, -2.1, PAL.white)
    S.box(0.24, 1.5, 1.7, x - 1.6, cargo + 0.6, -2.1, PAL.hazeDark) // its chiller
    S.box(3.04, 0.22, 2.44, x, cargo + 1.5, -2.1, PAL.leaf)
  }
  const rnd = seeded(8)
  const bins = [PAL.orange, PAL.container[0], PAL.sand, PAL.orange, PAL.leafDeep]
  for (let i = 0; i < 6; i++) {
    for (let j = 0; j < 2; j++) {
      const high = 1 + Math.floor(rnd() * 2.4)
      for (let k = 0; k < high; k++) S.box(1.2, 0.72, 1.0, -5.5 + i * 1.34, cargo + 0.12 + k * 0.84, 1.3 + j * 1.14, bins[Math.floor(rnd() * bins.length)])
      if (rnd() < 0.6) S.box(1.04, 0.1, 0.84, -5.5 + i * 1.34, cargo + high * 0.84 - 0.04, 1.3 + j * 1.14, rnd() < 0.7 ? PAL.leafLight : PAL.red)
    }
  }
  const cy = T.sheer(7.4)
  S.cyl(0.42, 1.6, 7.4, cy, -1.9, PAL.hazeDark, 12)
  S.box(0.7, 1.3, 0.7, 7.4, cy + 1.6, -1.9, PAL.yellow)
  S.beam([7.4, cy + 2.7, -1.9], [3.6, cy + 5.4, -0.4], 0.34, 0.42, PAL.yellow)
  S.beam([3.6, cy + 5.4, -0.4], [0.6, cy + 4.3, 0.9], 0.26, 0.3, PAL.yellow)
  S.beam([0.6, cy + 4.2, 0.9], [0.6, cy + 2.6, 0.9], 0.06, 0.06, PAL.rope)
  // Foredeck: windlass, a pair of bitts, the jackstaff.
  const fy = T.sheer(13)
  S.box(1.6, 0.8, 2.2, 12.6, fy, 0, PAL.hazeDark)
  S.cyl(0.07, 2.4, 16.4, T.sheer(16.4), 0, PAL.white, 6)
  // Tyre fenders along both sides.
  for (const side of [1, -1]) for (const x of [-12, -6, 0, 6]) S.tube([x, 0.9, side * (T.plan(x) + 0.02)], [x, 0.9, side * (T.plan(x) + 0.42)], 0.55, COL.rubber, 10)

  const group = new THREE.Group()
  group.name = 'tender'
  group.add(mesh(S.geometry(), M.paint, { cast: true }), mesh(glass.geometry(), M.glass, { receive: false }), mesh(lamp.geometry(), M.lamp, { receive: false }))
  return group
}

/** The hawser the tender rides to at the mooring: from a chock on the ship's transom down to her bow. */
function addHawser(S) {
  const T = tenderLines()
  const x = T.L - 1.7
  const a = new THREE.Vector3(G.X_STERN - 0.2, FAIRLEAD_Y, 6.4)
  const b = new THREE.Vector3(TENDER.sea[0] + x, T.sheer(x) + 1.15, TENDER.sea[1])
  const c = a.clone().lerp(b, 0.5)
  c.y -= 0.1 * a.distanceTo(b)
  S.rope(new THREE.QuadraticBezierCurve3(a, c, b), 0.1, COL.hawser, 18, 5)
  S.box(0.5, 0.7, 1.2, G.X_STERN - 0.12, FAIRLEAD_Y - 0.35, 6.4, PAL.steelDark)
}

// ----------------------------------------------------------------- islands and hills

/**
 * A long soft ridge standing on a level (the sea or the plain): a height field on its own grid, highest
 * along its spine and falling to nothing at the rim. Returns its painted geometry and its height function.
 */
function makeRidge({ x, z, len, wid, height, yaw = 0, seed = 1, base = 0, nu = 44, nv = 9, haze = 0, tones = [COL.isleShore, COL.isleLow, COL.isleHigh] }) {
  const rnd = seeded(seed)
  const waves = [0, 1, 2].map(() => [1.4 + rnd() * 3.2, rnd() * 6.28, 0.5 + rnd() * 0.5])
  const cos = Math.cos(yaw)
  const sin = Math.sin(yaw)
  const skirt = 1.5 // the rim sits this far under the level, so the shoreline is the height field's own
  const rise = (u, v) => {
    if (Math.abs(u) >= 1 || Math.abs(v) >= 1) return 0
    let n = 0.64
    for (const [f, ph, amp] of waves) n += 0.18 * amp * Math.sin(u * f * Math.PI + ph + v * 1.3)
    return height * Math.pow(1 - u * u, 0.7) * Math.pow(1 - v * v, 1.3) * Math.max(0.25, Math.min(1.1, n))
  }
  const heightAt = (wx, wz) => {
    const dx = wx - x
    const dz = wz - z
    return base + rise((dx * cos + dz * sin) / (len / 2), (-dx * sin + dz * cos) / (wid / 2)) - skirt
  }
  function geometry() {
    const pos = []
    const col = []
    const idx = []
    const [shore, low, high] = tones.map((t) => new THREE.Color(t))
    const c = new THREE.Color()
    for (let i = 0; i <= nu; i++) {
      for (let j = 0; j <= nv; j++) {
        const u = (i / nu) * 2 - 1
        const v = (j / nv) * 2 - 1
        const a = (u * len) / 2
        const b = (v * wid) / 2
        const h = rise(u, v)
        const px = x + a * cos - b * sin
        const pz = z + a * sin + b * cos
        pos.push(px, base + h - skirt, pz)
        const f = h / height
        c.copy(shore).lerp(low, smoothstep(0.02, 0.1, f)).lerp(high, smoothstep(0.25, 0.85, f))
        if (haze) hazed(c, px, pz, haze)
        col.push(c.r, c.g, c.b)
      }
    }
    for (let i = 0; i < nu; i++) {
      for (let j = 0; j < nv; j++) {
        const a = i * (nv + 1) + j
        const d = a + nv + 1
        idx.push(a, a + 1, d, a + 1, d + 1, d)
      }
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
    g.setIndex(idx)
    g.computeVertexNormals()
    return g
  }
  return { geometry, heightAt }
}

/** A small lighthouse, 20 m to the lantern, standing on y. */
function addLighthouse(S, lamp, x, y, z) {
  S.cyl(3.6, 2.6, x, y - 1.4, z, PAL.rock, 12, 0.86)
  S.cyl(2.3, 15, x, y + 1.2, z, PAL.white, 14, 0.68)
  S.cyl(2.11, 3.2, x, y + 5.8, z, PAL.red, 14, 0.924)
  S.cyl(2.1, 0.3, x, y + 16.2, z, PAL.steelDark, 14)
  lamp.cyl(1.15, 1.9, x, y + 16.5, z, 0xffffff, 12)
  S.cyl(1.5, 1.3, x, y + 18.4, z, PAL.red, 12, 0.08)
}

// ----------------------------------------------------------------- assembly

function portMaterials(mats, anisotropy) {
  const apronTex = canvasTexture(APRON_W, APRON_H, paintApron, { anisotropy })
  return {
    paint: mats.std('port:paint', { vertexColors: true }),
    shipside: mats.env('port:shipside', { vertexColors: true }),
    apron: mats.std('port:apron', { map: apronTex, roughness: 0.95 }),
    apronTex,
    // Unlit and the colour of deep water, so the foot of the wall is lost in the sea instead of showing through it.
    deep: new THREE.MeshBasicMaterial({ name: 'port:deep', vertexColors: true }),
    isle: mats.std('port:isle', { vertexColors: true, roughness: 0.95 }),
    glass: mats.glow('port:glass', 0x9fd8ff, 0.35, { color: 0x10202c, roughness: 0.25 }),
    lamp: mats.glow('port:lamp', PAL.ledWarm, 1.5),
    shipLamp: mats.clip(mats.glow('port:shipLamp', PAL.ledWarm, 1.5)),
    status: mats.glow('port:status', 0x58f08a, 1.8),
    window: mats.glow('port:window', PAL.ledWarm, 0.3, { color: 0x1b2226, roughness: 0.35 }),
    land: mats.std('port:land', { vertexColors: true, roughness: 0.95 }),
    beacon: mats.glow('port:beacon', 0xfff2c4, 2.4),
  }
}

/**
 * Build the shore side of the model. Returns { group, update(state, dt), anchors }.
 * The quay and what stands on it are not cut by the cutaway; what reaches across to the ship is.
 */
export function buildPort(stage) {
  const { mats, renderer } = stage
  const group = new THREE.Group()
  group.name = 'port'
  const M = portMaterials(mats, renderer.capabilities.getMaxAnisotropy())

  // --- the land: everything that glides in from starboard
  const land = new THREE.Group()
  land.name = 'quay'
  const solid = solidKit() // casts shadows
  const side = solidKit() // between quay and ship, cut with the hull
  const lines = solidKit() // too slim to cast shadows
  const fittings = solidKit() // fixed to the ship's side
  const shipLamp = solidKit() // lights in the hangar side door
  const status = solidKit() // the substation's green light
  const win = solidKit() // lit windows
  const fine = solidKit() // on the quay, too slim to cast shadows
  const lamp = solidKit() // bulbs and lamp heads
  const rng = seeded(1975)

  const deep = solidKit() // the quay wall under water
  addQuay(solid, deep)
  for (const [xa, xb] of CAMELS) addCamel(side, xa, xb)
  for (const [xh, xb] of LINES) addMooringLine(lines, fittings, xh, xb)

  // Food
  addSideDoor(fittings, shipLamp)
  addConveyor(side, lines, rng)
  LORRIES.xs.forEach((x, i) => addLorry(solid, rng, x, LORRIES.rear, COL.cabs[i % COL.cabs.length], i === 1 || i === 4))
  addForklift(solid, fine, rng, 36.5, WALL + 7.2, Math.PI)
  addForklift(solid, fine, rng, 24.5, WALL + 6.4, -0.5)
  addPalletBlock(solid, rng, 47.6, WALL + 5.5, 2, 4)
  addPalletBlock(solid, rng, 40.2, WALL + 12.5, 3, 2)
  addMarket(solid, fine, lamp, rng)

  // Water, electricity, visitors
  addWaterHose(side, fittings)
  addWaterPoint(solid, fine, rng)
  addShorePower(solid, fine, fittings, lamp, status)
  const crowd = [] // [x, y, z, colour] for every figure on the quay
  const gangway = addGangway(solid, fine, side, crowd, rng)
  addVisitorQueue(solid, fine, lamp, crowd, rng)
  marketCrowd(crowd, rng)
  workCrowd(crowd)

  // Behind the apron
  SHEDS.spans.forEach(([x0, x1], i) => addShed(solid, win, x0, x1, COL.shedWalls[i], COL.shedRoofs[i]))
  addContainerYard(solid, rng)
  for (let x = -150; x <= 150; x += LAMPS.pitch) addLampPost(fine, lamp, x, QY, LAMPS.z, LAMPS.height)
  for (const x of COACHES.xs) addCoach(solid, win, x, COACHES.z)
  const shore = buildLand(deep)
  addShoreRoads(shore.kit, fine, lamp)
  addChurch(shore.kit, CHURCH.x, CHURCH.z)
  const plots = townPlots(rng, shore.ground)

  const apron = mesh(apronGeometry(), M.apron)
  land.add(
    apron,
    mesh(deep.geometry(), M.deep, { receive: false }),
    mesh(solid.geometry(), M.paint, { cast: true }),
    mesh(fine.geometry(), M.paint),
    mesh(side.geometry(), M.shipside, { cast: true }),
    mesh(lines.geometry(), M.shipside),
    mesh(lamp.geometry(), M.lamp, { receive: false }),
    mesh(status.geometry(), M.status, { receive: false }),
    mesh(win.geometry(), M.window, { receive: false }),
    buildPeople(M, crowd, rng),
    buildCars(M, rng),
    mesh(shore.kit.geometry(), M.land),
    buildTown(M, plots, rng),
    buildTownWindows(M, plots, rng),
    buildTrees(M, rng, shore.ground)
  )
  const fixed = new THREE.Group()
  fixed.name = 'ship-fittings'
  fixed.add(mesh(fittings.geometry(), M.shipside, { cast: true }), mesh(shipLamp.geometry(), M.shipLamp, { receive: false }))

  // --- the tender, and the hawser she rides to at the mooring
  const tender = buildTender(M)
  const hawserKit = solidKit()
  addHawser(hawserKit)
  const hawser = mesh(hawserKit.geometry(), M.shipside)

  // --- islands off the mooring
  const isleKit = solidKit()
  const beaconKit = solidKit()
  const ridges = ISLES.map((spec) => makeRidge(spec))
  ridges.forEach((r) => isleKit.add(r.geometry(), IDENTITY, null))
  const lit = ISLES.findIndex((spec) => spec.light)
  const lightAt = [ISLES[lit].x, ridges[lit].heightAt(ISLES[lit].x, ISLES[lit].z), ISLES[lit].z]
  addLighthouse(isleKit, beaconKit, ...lightAt)
  const isles = new THREE.Group()
  isles.name = 'islands'
  const beacon = mesh(beaconKit.geometry(), M.beacon, { receive: false })
  isles.add(mesh(isleKit.geometry(), M.isle, { receive: false, order: 8 }), beacon)

  // Two pools of warm light for the evening: over the market, and where the lorries load.
  const pools = POOLS.map(([x, y, z]) => {
    const light = new THREE.PointLight(PAL.ledWarm, 0, 100, 2)
    light.position.set(x, y, z)
    return light
  })

  // The lights hang on the root, not on the land: a light that came and went with it would recompile every shader.
  group.add(land, fixed, tender, hawser, isles, ...pools)

  // Fonts load after the first paint: redraw the lettering once the stencil face is in.
  if (document.fonts?.ready) {
    document.fonts.ready.then(() => {
      paintApron(M.apronTex.image.getContext('2d'), APRON_W, APRON_H)
      M.apronTex.needsUpdate = true
    })
  }

  // --- animation
  const seen = { portK: -1, away: -1, isle: -1, tender: null, moored: null, theme: '' }

  function update(state) {
    const k = state.portK
    const themed = state.theme !== seen.theme
    if (themed) {
      seen.theme = state.theme
      M.deep.color.set(state.theme === 'dark' ? DEEP_WATER.dark : DEEP_WATER.light)
    }
    if (k !== seen.portK || themed) {
      const glide = GLIDE * (1 - easeOut(k))
      const lit = state.theme === 'dark' ? POOL_POWER * smoothstep(0.6, 1, k) : 0
      for (let i = 0; i < pools.length; i++) {
        pools[i].intensity = lit
        pools[i].position.z = POOLS[i][2] + glide
      }
      if (k !== seen.portK) {
        seen.portK = k
        land.visible = k >= 0.001
        fixed.visible = land.visible
        land.position.z = glide
        stage.invalidateShadows(2)
      }
    }

    // The tender: astern of the ship at sea, alongside the quay in port, left behind when the ship sails.
    const away = state.transitK
    const shown = away < 0.995
    if (shown !== seen.tender) {
      seen.tender = shown
      tender.visible = shown
    }
    if (away !== seen.away) {
      seen.away = away
      stage.invalidateShadows(2) // she drops astern as the ship gets under way
    }
    const moored = k < 0.02 && away < 0.02
    if (moored !== seen.moored) {
      seen.moored = moored
      hawser.visible = moored
    }
    if (shown) {
      const at = smoothstep(0, 1, k)
      const swell = 1 - 0.75 * k
      tender.position.set(
        lerp(TENDER.sea[0], TENDER.quay[0], at) - TENDER.leave * away * away,
        swell * (0.16 * Math.sin(state.t * 0.9) + 0.06 * Math.sin(state.t * 1.7 + 1.1)),
        lerp(TENDER.sea[1], TENDER.quay[1], at)
      )
      tender.rotation.x = swell * 0.022 * Math.sin(state.t * 1.1 + 0.4)
      tender.rotation.z = swell * 0.012 * Math.sin(state.t * 0.9 + 1.9)
    }

    // The islands belong to the mooring: they fade as the ship leaves it, for the open sea or for the port.
    const isle = (1 - smoothstep(0, 0.6, away)) * (1 - smoothstep(0, 0.45, k))
    if (isle !== seen.isle) {
      seen.isle = isle
      isles.visible = isle > 0.004
      beacon.visible = isle > 0.5
      M.isle.opacity = isle
      M.isle.transparent = isle < 1
      M.isle.depthWrite = isle >= 1
    }
  }

  const top = ISLES[0]
  const anchors = {
    market: new THREE.Vector3((MARKET.x0 + MARKET.x1) / 2, QY + 4.5, (MARKET.back[0] + MARKET.back[1]) / 2),
    gangway: new THREE.Vector3((VISIT.x0 + VISIT.x1) / 2, gangway.top + 3.8, (VISIT.z0 + VISIT.z1) / 2),
    shoreCable: new THREE.Vector3(POWER.x, POWER.y, shell(POWER.x, POWER.y) + 0.6),
    waterHose: new THREE.Vector3(WATER.x, QY + 1.5, WATER.z),
    trucks: new THREE.Vector3((LORRIES.xs[0] + LORRIES.xs[LORRIES.xs.length - 1]) / 2, QY + 5, LORRIES.rear + 5),
    tender: new THREE.Vector3(TENDER.sea[0], 9.5, TENDER.sea[1]),
    island: new THREE.Vector3(top.x, ridges[0].heightAt(top.x, top.z) + 6, top.z),
  }

  return { group, update, anchors }
}
