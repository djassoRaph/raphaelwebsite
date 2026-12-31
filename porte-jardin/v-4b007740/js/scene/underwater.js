// Below the waterline: the turbine legs and their rotors, the bow mooring, the propulsion pods,
// the seabed, and the moving water that makes the current visible.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { G, hullHalfBreadth, halfBreadthWL, keelY } from './shipgeom.js'
import { UNDER, rotorHub } from './layout.js'
import { PAL, canvasTexture } from './mats.js'

const DEG = Math.PI / 180
const TAU = Math.PI * 2

// Turbine legs (metres).
const STANDOFF = 1.6 // the hinge ball stands this far off the plating
const ARM_AFT = 3.1 // the arm swings in a plane this far behind the rotor disc, so the blades pass ahead of it
const STOW_Y = 5 // height of a stowed nacelle above the water
const STOW_GAP = 0.6 // least gap between a stowed leg and the plating
const BLADE_R = UNDER.rotorDiameter / 2
const FILL_RANK = [0, 2, 3, 1] // pair -> its turn when rotors are fitted (pairs 0, 3, 1, 2): the first four work in clean water
const TIP_SPEED = 0.44 // rotor speed in rad/s per m/s of current: a tip-speed ratio of 4.4
const CUT_REST = 72 // where the legs' own cutaway plane rests, metres to port: the blade tips reach 66 m out
const CLEAR = 0.05 // hull fittings stop this far outside the plating, so none shows inside the opened hull

// Mooring, seabed and water.
const CHAIN_BEARINGS = [0, 40 * DEG, -40 * DEG] // the forward chain first
const LINK = { bar: 0.11, length: 1.32, width: 0.74 } // 220 mm studless chain, the largest made
const SITE = { x: 30, z: 40, radius: 800, fade: 150 } // the disc of seabed under the mooring
// From above the surface: how far the eye sees through the water, and where the bottom fades out round the site.
const SIGHT = { water: 300, near: 300, far: 640 }
const RIPPLE_TILE = 36 // metres of sand covered by one repeat of the ripple texture
const FOAM_TILE = 30 // metres of wake covered by one repeat of the foam texture
const CRUISE = 4.1 // water speed past the hull under way, m/s (the stage scrolls the sea at the same rate)
const INTAKE_Y = -5
const BRONZE = 0xb78a4c
// What is left of the sand colour under 46 m of sea water: the red goes first.
const SAND_DEEP = new THREE.Color(PAL.sand).multiply(new THREE.Color(0.42, 0.8, 0.9))
// Deep water seen from above, as the stage paints it below the horizon. The seabed sinks into it.
const DEEP_WATER = { light: 0x0a3347, dark: 0x040b14 }

// ----------------------------------------------------------------- small tools

const clamp01 = (t) => Math.max(0, Math.min(1, t))
const lerp = (a, b, t) => a + (b - a) * t
const smoothstep = (a, b, x) => {
  const t = clamp01((x - a) / (b - a))
  return t * t * (3 - 2 * t)
}
/** Fold an angle into -90..90 degrees: a two-blade rotor looks the same every half turn. */
const halfTurn = (a) => a - Math.PI * Math.round(a / Math.PI)

/** Repeatable random numbers, so rocks and streaks sit in the same place on every load. */
function seeded(seed) {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** One colour on every vertex, so differently painted parts can share a mesh and a material. */
function paint(geo, colour) {
  const c = new THREE.Color(colour)
  const n = geo.attributes.position.count
  const a = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) {
    a[i * 3] = c.r
    a[i * 3 + 1] = c.g
    a[i * 3 + 2] = c.b
  }
  geo.setAttribute('color', new THREE.BufferAttribute(a, 3))
  return geo
}

/** Merge painted parts into one geometry: positions, normals and colours only. */
function merge(parts) {
  return mergeGeometries(
    parts.map((g) => {
      const p = g.index ? g.toNonIndexed() : g
      p.deleteAttribute('uv')
      return p
    })
  )
}

/** Hard-edged version of a smooth primitive (for plates and pedestals). */
function flat(geo) {
  const g = geo.toNonIndexed()
  g.computeVertexNormals()
  return g
}

/**
 * Skin a row of elliptical rings into one closed solid, with a colour per ring.
 * Each ring is [centre, u, v, colour]: its points are centre + u cos(a) + v sin(a), and u x v must point
 * along the row. Two rings at the same place make a hard edge or a crisp paint line.
 */
function loft(rings, sides = 12) {
  const pos = []
  const col = []
  const idx = []
  const c = new THREE.Color()
  const addRing = ([p, u, v, colour]) => {
    c.set(colour)
    for (let k = 0; k < sides; k++) {
      const a = (k / sides) * TAU
      const ca = Math.cos(a)
      const sa = Math.sin(a)
      pos.push(p[0] + u[0] * ca + v[0] * sa, p[1] + u[1] * ca + v[1] * sa, p[2] + u[2] * ca + v[2] * sa)
      col.push(c.r, c.g, c.b)
    }
  }
  const addCentre = ([p, , , colour]) => {
    c.set(colour)
    pos.push(p[0], p[1], p[2])
    col.push(c.r, c.g, c.b)
  }
  for (const r of rings) addRing(r)
  const n = rings.length
  for (let i = 0; i < n - 1; i++) {
    for (let k = 0; k < sides; k++) {
      const a = i * sides + k
      const b = i * sides + ((k + 1) % sides)
      idx.push(a, b, a + sides, b, b + sides, a + sides)
    }
  }
  // End caps get their own vertices, so their rims stay crisp.
  let base = n * sides
  addRing(rings[0])
  addCentre(rings[0])
  for (let k = 0; k < sides; k++) idx.push(base + sides, base + ((k + 1) % sides), base + k)
  base += sides + 1
  addRing(rings[n - 1])
  addCentre(rings[n - 1])
  for (let k = 0; k < sides; k++) idx.push(base + sides, base + k, base + ((k + 1) % sides))

  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}

/**
 * A body of revolution about the x or the y axis, from [station, radius, colour, hard] steps listed
 * along the axis. A truthy fourth value makes a hard edge there.
 */
function revolve(profile, axis = 'x', sides = 16) {
  const rings = []
  for (const [t, r, colour, hard] of profile) {
    const ring = axis === 'x' ? [[t, 0, 0], [0, r, 0], [0, 0, r], colour] : [[0, t, 0], [0, 0, r], [r, 0, 0], colour]
    rings.push(ring)
    if (hard) rings.push(ring)
  }
  return loft(rings, sides)
}

/** Height of the hull bottom at (x, z): where the section first gets as wide as |z|. */
function hullBottomY(x, z) {
  let lo = keelY(x)
  let hi = 0
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) / 2
    if (hullHalfBreadth(x, mid, 1) >= Math.abs(z)) hi = mid
    else lo = mid
  }
  return hi
}

/** Hang a part under the hull: its y = 0 goes onto the bottom plating point by point, so it follows the rise of the run. */
function hangUnder(geo) {
  const p = geo.attributes.position
  for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) + hullBottomY(p.getX(i), p.getZ(i)) - CLEAR)
  geo.computeVertexNormals()
  return geo
}

/** Outward normal of the side plating at (x, y), written into out. */
function platingNormal(x, y, side, out) {
  const e = 0.25
  const dx = (hullHalfBreadth(x + e, y, side) - hullHalfBreadth(x - e, y, side)) / (2 * e)
  const dy = (hullHalfBreadth(x, y + e, side) - hullHalfBreadth(x, y - e, side)) / (2 * e)
  return out.set(-dx, -dy, side).normalize()
}

/** A frame standing on the side plating at (x, y): +z along the outward normal, +y up the plating. */
function platingFrame(x, y, side) {
  const n = platingNormal(x, y, side, new THREE.Vector3())
  const along = new THREE.Vector3(0, 1, 0).cross(n).normalize()
  const up = n.clone().cross(along)
  return new THREE.Matrix4().makeBasis(along, up, n).setPosition(x, y, side * hullHalfBreadth(x, y, side))
}

/**
 * A plate bent to the hull side: the patch of plating from x0 to x1 and y0 to y1, standing from `off` to
 * `off + thick` clear of it. Its face is smooth and its edges are crisp.
 */
function hullPlate(x0, x1, y0, y1, side, off, thick, colour, rows = 1) {
  const xs = side > 0 ? [x0, x1] : [x1, x0] // left to right as seen from outside
  const pos = []
  const idx = []
  const n = new THREE.Vector3()
  const point = (a, j, lift) => {
    const x = xs[a]
    const y = lerp(y0, y1, j / rows)
    platingNormal(x, y, side, n)
    pos.push(x + n.x * lift, y + n.y * lift, side * hullHalfBreadth(x, y, side) + n.z * lift)
    return pos.length / 3 - 1
  }
  const column = (a) => Array.from({ length: rows + 1 }, (_, j) => [a, j])
  const left = column(0)
  const right = column(1)
  const face = [left, right].map((col) => col.map(([a, j]) => point(a, j, off + thick)))
  for (let j = 0; j < rows; j++) idx.push(face[0][j], face[1][j], face[1][j + 1], face[0][j], face[1][j + 1], face[0][j + 1])
  // The four edges, walked anticlockwise round the face, each with points of its own.
  for (const edge of [[left[0], right[0]], right, [right[rows], left[rows]], left.slice().reverse()]) {
    const outer = edge.map(([a, j]) => point(a, j, off + thick))
    const inner = edge.map(([a, j]) => point(a, j, off))
    for (let k = 0; k < edge.length - 1; k++) idx.push(outer[k], inner[k], inner[k + 1], outer[k], inner[k + 1], outer[k + 1])
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setIndex(idx)
  g.computeVertexNormals()
  return paint(g, colour)
}

/** Height of the sand at (x, z): long dunes lying across the current and two smaller swells, 2.4 m of relief in all. */
function sandY(x, z) {
  return (
    UNDER.seabedY +
    0.62 * Math.sin(x * 0.021 + 1.3 * Math.sin(z * 0.011)) +
    0.34 * Math.sin(x * 0.055 + z * 0.019 + 2.1) +
    0.22 * Math.sin(z * 0.047 - x * 0.013 + 0.7)
  )
}

// ----------------------------------------------------------------- turbine legs

/**
 * Everything fixed about one leg: where it hinges, how long its arm is and its two end poses.
 * Poses are a yaw about the vertical hinge pin (0 = straight abeam) and a roll about the fore-and-aft
 * pin (positive = down).
 */
function legSpec(leg, side) {
  const hub = rotorHub(leg, side)
  const x = leg.x - ARM_AFT
  const plate = hullHalfBreadth(x, UNDER.hingeY, side)
  const pz = plate + STANDOFF
  const reach = Math.abs(hub.z) - pz
  const drop = UNDER.hingeY - UNDER.hubDepth
  const A = Math.hypot(reach, drop) // hinge to nacelle axis
  const s = {
    leg,
    side,
    hub,
    x,
    plate,
    pz,
    A,
    down: Math.atan2(drop, reach),
    up: -Math.asin((STOW_Y - UNDER.hingeY) / A),
    forward: leg.x >= 40, // the hull widens behind the forward station, so that leg folds toward the bow
  }
  s.stowYaw = stowYaw(s)
  return s
}

/** Smallest sideways gap between the hull and a leg stowed at this yaw (arm, nacelle and parked blades). */
function stowGap(s, yaw) {
  const cr = Math.cos(s.up)
  const sr = Math.sin(s.up)
  const cy = Math.cos(yaw)
  const sy = Math.sin(yaw)
  let min = Infinity
  // A point given in the leg's own frame (x toward the nose, y up, z along the arm).
  const probe = (lx, ly, lz) => {
    const y1 = ly * cr - lz * sr
    const z1 = ly * sr + lz * cr
    const gap = s.pz - lx * sy + z1 * cy - hullHalfBreadth(s.x + lx * cy + z1 * sy, UNDER.hingeY + y1, s.side)
    if (gap < min) min = gap
  }
  for (let d = 0.8; d <= s.A; d += 1) {
    const half = d < 3 ? 0.8 : 1.25
    probe(half, 0, d)
    probe(-half, 0, d)
    probe(0, 0.8, d)
    probe(0, -0.8, d)
  }
  for (let lx = -4.6; lx <= 4.6; lx += 0.65) {
    probe(lx, 1.3, s.A)
    probe(lx, -1.3, s.A)
    probe(lx, 0, s.A + 1.3)
    probe(lx, 0, s.A - 1.3)
  }
  // Blades parked level: they lie along the arm, one each way from the hub.
  for (let r = 1; r <= BLADE_R; r += 0.75) {
    for (const way of [-1, 1]) for (const e of [-0.7, 0, 0.7]) probe(ARM_AFT + e, way * r * sr, s.A + way * r * cr)
  }
  return min
}

/** Yaw of the stowed leg: laid as close along the hull as it goes with every part clear of the plating. */
function stowYaw(s) {
  const way = s.forward ? 1 : -1
  for (let splay = -12; splay <= 40; splay += 0.25) {
    const yaw = way * (90 - splay) * DEG
    if (stowGap(s, yaw) >= STOW_GAP) return yaw
  }
  return way * 50 * DEG
}

/**
 * Arm and nacelle of one leg in the frame of its hinge: the arm runs along +z, round at the root and
 * streamlined further out, and the nacelle lies along x with its nose toward +x.
 */
function legGeometry(A) {
  const band = A * 0.56
  const arm = loft(
    [
      [0.5, 0.72, 0.72, PAL.steelDark],
      [1.6, 0.8, 0.8, PAL.steelDark],
      [1.6, 0.8, 0.8, PAL.yellow],
      [3.0, 0.8, 0.8, PAL.yellow],
      [7.0, 1.25, 0.74, PAL.yellow],
      [band, 1.22, 0.73, PAL.yellow],
      [band, 1.22, 0.73, PAL.white],
      [band + 2.4, 1.2, 0.72, PAL.white],
      [band + 2.4, 1.2, 0.72, PAL.yellow],
      [A - 0.9, 1.1, 0.68, PAL.yellow],
    ].map(([z, a, b, colour]) => [[0, 0, z], [a, 0, 0], [0, b, 0], colour]),
    16
  )
  const nacelle = revolve(
    [
      [-4.6, 0.1, PAL.white],
      [-4.3, 0.42, PAL.white],
      [-3.7, 0.82, PAL.white],
      [-2.8, 1.14, PAL.white],
      [-1.7, 1.3, PAL.white],
      [1.7, 1.3, PAL.white],
      [1.7, 1.3, PAL.steelDark],
      [2.2, 1.3, PAL.steelDark],
    ],
    'x',
    20
  ).translate(0, 0, A)
  return merge([arm, nacelle])
}

/**
 * A two-blade rotor about the x axis (nose toward +x), blades along y. Chord, thickness and twist follow
 * a real tidal blade: round at the root, broadest a quarter of the way out, fine and nearly flat to the
 * disc at the tip. It turns positive about x, leading edges first.
 */
function rotorGeometry() {
  const R = BLADE_R
  const hub = revolve(
    [
      [-0.9, 1.26, PAL.steel],
      [0.45, 1.2, PAL.steel],
      [0.95, 1.0, PAL.steel],
      [1.25, 0.7, PAL.steel],
      [1.42, 0.34, PAL.steel],
      [1.47, 0.05, PAL.steel],
    ],
    'x',
    20
  )
  const station = (r, colour) => {
    const foil = smoothstep(1.4, 2.8, r) // 0 on the round root, 1 where the blade is a foil
    const out = clamp01((r - 2.8) / (R - 2.8))
    const round = Math.max(0.08, Math.sqrt(clamp01(1 - Math.pow(Math.max(0, r - (R - 0.8)) / 0.8, 2)))) // rounded tip
    const chord = lerp(0.78, lerp(1.9, 0.66, out), foil) * round
    const thick = lerp(0.78, lerp(0.46, 0.1, out), foil) * (0.4 + 0.6 * round)
    const twist = (2 / 3) * Math.atan(R / (4.4 * r)) - 5 * DEG // pitch of the chord off the rotor disc
    const sx = Math.sin(twist)
    const cx = Math.cos(twist)
    const back = -0.2 * chord * foil // the pitch axis sits at 30 % of the chord
    return [[sx * back, r, cx * back], [(sx * chord) / 2, 0, (cx * chord) / 2], [(cx * thick) / 2, 0, (-sx * thick) / 2], colour]
  }
  const rings = []
  for (const r of [0.8, 1.4, 1.9, 2.4, 3.0, 4.0, 5.2, 6.4, 7.6, 8.7]) rings.push(station(r, PAL.white))
  for (const r of [8.7, 9.2, 9.5, 9.75, 9.92, R]) rings.push(station(r, PAL.red))
  const blade = loft(rings, 10)
  return merge([hub, blade, blade.clone().rotateX(Math.PI)])
}

/** Hinge bracket of one station: a pedestal on the plating and the ball the leg turns on. */
function bracketParts(s) {
  const pedestal = flat(new THREE.CylinderGeometry(1.05, 2.1, 0.72, 4, 1, false, Math.PI / 4))
  pedestal.rotateX(Math.PI / 2).translate(0, 0, CLEAR + 0.36) // foot on the plating, top just under the ball
  // Seat it square on the plating, which flares outward and runs in toward the ends of the ship.
  pedestal.applyMatrix4(platingFrame(s.x, UNDER.hingeY, s.side))
  const ball = new THREE.SphereGeometry(0.95, 18, 12).translate(s.x, UNDER.hingeY, s.side * s.pz)
  return [paint(pedestal, PAL.hazeDark), paint(ball, PAL.steelDark)]
}

// ----------------------------------------------------------------- propulsion and intake

/** One azimuth pod without its propeller: torpedo body, the strut up into the hull and its slewing seat. */
function podParts(pod) {
  const y = UNDER.podY
  const light = PAL.hazeLight
  const body = revolve(
    [
      [-2.45, 0.78, light],
      [-1.6, 1.0, light],
      [1.2, 1.0, light],
      [2.4, 0.84, light],
      [3.1, 0.5, light],
      [3.45, 0.1, light],
    ],
    'x',
    18
  ).translate(pod.x, y, pod.z)
  // The strut stops at the bottom plating, where the flange of its slewing ring covers the joint.
  const sx = pod.x + 0.3
  const depth = hullBottomY(sx, pod.z) - (y + 0.4)
  const strut = hangUnder(
    loft(
      [
        [-depth, 1.45],
        [0, 1.75],
      ].map(([h, half]) => [[sx, h, pod.z], [0, 0, 0.42], [half, 0, 0], light]),
      14
    )
  )
  const flange = hangUnder(
    revolve(
      [
        [-0.24, 1.9, PAL.hazeDark],
        [0, 1.9, PAL.hazeDark],
      ],
      'y',
      20
    ).translate(sx, 0, pod.z)
  )
  return [body, strut, flange]
}

/** A four-blade pusher propeller about the x axis, 4.6 m across. Turns positive about x to drive the ship ahead. */
function propellerGeometry() {
  const boss = revolve(
    [
      [-0.95, 0.06, BRONZE],
      [-0.6, 0.42, BRONZE],
      [-0.25, 0.66, BRONZE],
      [0.45, 0.78, BRONZE],
    ],
    'x',
    14
  )
  const rings = [
    [0.4, 0.7, 0.22],
    [0.8, 1.15, 0.18],
    [1.2, 1.5, 0.14],
    [1.6, 1.55, 0.1],
    [2.0, 1.25, 0.07],
    [2.2, 0.82, 0.05],
    [2.3, 0.28, 0.03],
  ].map(([r, chord, thick]) => {
    const pitch = Math.atan(4.4 / (TAU * r)) // constant-pitch blade: steep at the root, flat at the tip
    const sx = Math.sin(pitch)
    const cx = Math.cos(pitch)
    return [[0, r, 0], [(sx * chord) / 2, 0, (cx * chord) / 2], [(cx * thick) / 2, 0, (-sx * thick) / 2], BRONZE]
  })
  const blade = loft(rings, 8)
  const parts = [boss]
  for (let k = 0; k < 4; k++) parts.push(blade.clone().rotateX((k * Math.PI) / 2))
  return merge(parts)
}

/** Seawater intake strainer: a grated box bent to the turn of the bilge, its bars lying along the flow. */
function intakeParts() {
  const { x, side } = UNDER.intake
  const y0 = INTAKE_Y - 1.15
  const y1 = INTAKE_Y + 1.15
  const parts = [
    hullPlate(x - 2.6, x + 2.6, y0, y1, side, CLEAR, 0.5, PAL.hazeLight, 6),
    hullPlate(x - 2.25, x + 2.25, y0 + 0.28, y1 - 0.28, side, CLEAR + 0.5, 0.04, PAL.bootTop, 6),
  ]
  for (let i = 0; i < 6; i++) {
    const y = lerp(y0 + 0.44, y1 - 0.44, i / 5)
    parts.push(hullPlate(x - 2.25, x + 2.25, y - 0.07, y + 0.07, side, CLEAR + 0.54, 0.12, PAL.white))
  }
  for (const dx of [-1.12, 0, 1.12]) {
    parts.push(hullPlate(x + dx - 0.09, x + dx + 0.09, y0 + 0.37, y1 - 0.37, side, CLEAR + 0.54, 0.16, PAL.white, 6))
  }
  return parts
}

// ----------------------------------------------------------------- mooring

/**
 * The part of the turret that stays with the ship: a trunk let into the stem, painted with the hull
 * (antifouling, boot-top, grey), and the collar the buoy locks into.
 */
function trunkGeometry() {
  const dark = PAL.steelDark
  return revolve(
    [
      [-1.6, 2.05, dark],
      [-0.6, 2.05, dark, 1],
      [-0.6, 1.5, dark],
      [-0.6, 1.5, PAL.antifoul],
      [0.12, 1.5, PAL.antifoul],
      [0.12, 1.5, PAL.bootTop],
      [1.03, 1.5, PAL.bootTop],
      [1.03, 1.5, PAL.haze],
      [9, 1.5, PAL.haze],
    ],
    'y',
    24
  ).translate(UNDER.turret.x, 0, 0)
}

/** The turret buoy: a short float under the collar, a cone below it, the chain table and the riser guide. */
function buoyGeometry() {
  const dark = PAL.steelDark
  return revolve(
    [
      [UNDER.buoyDepth - 0.4, 0.8, dark],
      [-15.3, 0.8, dark, 1],
      [-15.3, 2.3, dark, 1],
      [-14.5, 2.3, dark, 1],
      [-14.5, 1.3, dark],
      [-14.5, 1.3, PAL.yellow],
      [-6.0, 2.7, PAL.yellow, 1],
      [-4.6, 2.7, PAL.yellow],
      [-4.6, 2.7, PAL.white],
      [-3.4, 2.7, PAL.white],
      [-3.4, 2.7, PAL.yellow],
      [-2.1, 2.7, PAL.yellow, 1],
      [-1.6, 2.05, PAL.yellow],
    ],
    'y',
    24
  ).translate(UNDER.turret.x, 0, 0)
}

/** Where a chain's anchor pile stands. */
function anchorPoint(bearing) {
  const x = UNDER.turret.x + UNDER.anchorRadius * Math.cos(bearing)
  const z = UNDER.anchorRadius * Math.sin(bearing)
  return { x, z, y: sandY(x, z) }
}

/** A driven anchor pile with the padeye its chain shackles to. */
function pileParts(bearing) {
  const p = anchorPoint(bearing)
  const pile = revolve(
    [
      [-2, 1.1, PAL.steel],
      [3.0, 1.1, PAL.steel, 1],
      [3.0, 1.3, PAL.steel],
      [3.0, 1.3, PAL.yellow],
      [3.4, 1.3, PAL.yellow],
    ],
    'y',
    16
  ).translate(p.x, p.y, p.z)
  const eye = new THREE.BoxGeometry(0.9, 1.0, 0.4).translate(-1.3, 1.5, 0).rotateY(-bearing).translate(p.x, p.y, p.z)
  return [pile, paint(eye, PAL.steelDark)]
}

/**
 * Points one metre apart along a mooring chain: down its catenary from the chain table, along the sand,
 * and up onto the padeye of its pile.
 */
function chainPath(bearing) {
  const cos = Math.cos(bearing)
  const sin = Math.sin(bearing)
  const start = 2.0 // the fairleads sit this far out on the chain table
  const top = -14.9
  const span = UNDER.anchorRadius - start - 1.3
  const anchor = anchorPoint(bearing)
  const at = (h) => [UNDER.turret.x + (start + h) * cos, (start + h) * sin]
  const touch = span * 0.5 // the chain meets the sand half-way out
  const bed = sandY(...at(touch)) + 0.3
  // Catenary parameter that hangs the chain from the table to a level touchdown, by bisection.
  let lo = 5
  let hi = 5000
  for (let i = 0; i < 60; i++) {
    const a = (lo + hi) / 2
    if (a * (Math.cosh(touch / a) - 1) > top - bed) lo = a
    else hi = a
  }
  const a = (lo + hi) / 2
  const pts = []
  for (let h = 0; h <= span; h += 1) {
    const [x, z] = at(h)
    const sand = sandY(x, z) + 0.3
    let y = h < touch ? Math.max(bed + a * (Math.cosh((touch - h) / a) - 1), sand) : sand
    y = lerp(y, anchor.y + 1.5, smoothstep(span - 6, span, h))
    pts.push(new THREE.Vector3(x, y, z))
  }
  return pts
}

/** One chain link in the xy plane, long axis along x. */
function linkGeometry() {
  const g = new THREE.TorusGeometry(LINK.width / 2 - LINK.bar, LINK.bar, 4, 8).rotateZ(Math.PI / 8)
  const p = g.attributes.position
  const half = (LINK.length - LINK.width) / 2
  for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) + Math.sign(p.getX(i)) * half) // pull the round ends apart
  g.computeVertexNormals()
  return g
}

/** Link placements one pitch apart along a path, each link turned a quarter against the last. */
function chainMatrices(path, out) {
  const pitch = LINK.length - 4 * LINK.bar
  const t = new THREE.Vector3()
  const side = new THREE.Vector3()
  const up = new THREE.Vector3()
  const p = new THREE.Vector3()
  let next = 0
  let run = 0
  let count = 0
  for (let i = 0; i < path.length - 1; i++) {
    const len = path[i].distanceTo(path[i + 1])
    t.subVectors(path[i + 1], path[i]).normalize()
    side.set(-t.z, 0, t.x).normalize()
    up.crossVectors(side, t)
    while (next <= run + len) {
      p.lerpVectors(path[i], path[i + 1], (next - run) / len)
      const m = new THREE.Matrix4()
      if (count % 2) m.makeBasis(t, up, side)
      else m.makeBasis(t, side, up.clone().negate())
      m.setPosition(p)
      out.push(m)
      next += pitch
      count++
    }
    run += len
  }
}

/**
 * A line from the buoy to the island: down in a lazy wave (a sag, a buoyant arch, then the sand) and
 * away toward +z until it buries itself. offset shifts it sideways; first is the path step of its first float.
 */
function riserParts(offset, radius, colour, first) {
  const spread = Math.sign(offset) * 0.5
  const xAt = (d) =>
    UNDER.turret.x + offset + spread * smoothstep(2, 14, d) - 9 * (1 - Math.exp(-d / 45)) + 7 * Math.sin((d - 60) / 85) * smoothstep(60, 150, d)
  const hang = [
    [0, UNDER.buoyDepth - 0.4],
    [1.2, -21],
    [6, -29.5],
    [13, -36],
    [20, -37.6],
    [27, -35.2],
    [34, -32.6],
    [41, -33.6],
    [49, -38],
    [56, -42.4],
  ]
  const pts = hang.map(([d, y]) => new THREE.Vector3(xAt(d), y, d))
  for (let d = 63; d <= 560; d += 12) {
    const x = xAt(d)
    pts.push(new THREE.Vector3(x, sandY(x, d) + radius * 0.8 - 2.6 * smoothstep(470, 560, d), d))
  }
  const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal')
  const last = pts.length - 1
  const across = new THREE.Vector3(1, 0, 0)
  const frame = (step, r, c) => {
    const t = step / last
    const p = curve.getPoint(t)
    const tan = curve.getTangent(t)
    const u = new THREE.Vector3().crossVectors(tan, across).normalize().multiplyScalar(r)
    const v = new THREE.Vector3().crossVectors(tan, u)
    return { p, tan, ring: [p.toArray(), u.toArray(), v.toArray(), c] }
  }
  // Fine steps where it hangs and bends, coarse ones where it lies on the sand.
  const rings = []
  for (let i = 0; i < last; i++) {
    const steps = i < hang.length ? 6 : 2
    for (let k = 0; k < steps; k++) rings.push(frame(i + k / steps, radius, colour).ring)
  }
  rings.push(frame(last, radius, colour).ring)
  const parts = [loft(rings, 6)]
  // Buoyancy floats carry the arch.
  const yAxis = new THREE.Vector3(0, 1, 0)
  for (let k = 0; k < 5; k++) {
    const f = frame(first + k * 0.6, 1, colour)
    const float = new THREE.CylinderGeometry(0.7, 0.7, 1.6, 12)
    float.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(yAxis, f.tan)).translate(f.p.x, f.p.y, f.p.z)
    parts.push(paint(float, PAL.yellow))
  }
  return { parts, touch: pts[hang.length].clone(), lay: pts.slice(hang.length) }
}

// ----------------------------------------------------------------- seabed

/**
 * Seen from above the surface, whatever lies on the bottom fades with the length of water the eye looks
 * through and with its distance from the mooring, so the site melts into deep water instead of ending at
 * a rim. Seen from below nothing changes: there the fog does the same job.
 */
function fadeFromAbove(material) {
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWetPos;')
      .replace(
        '#include <begin_vertex>',
        /* glsl */ `#include <begin_vertex>
        {
          vec4 wetPos = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            wetPos = instanceMatrix * wetPos;
          #endif
          vWetPos = (modelMatrix * wetPos).xyz;
        }`
      )
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWetPos;')
      .replace(
        '#include <color_fragment>',
        /* glsl */ `#include <color_fragment>
        if (cameraPosition.y > 0.0) {
          vec3 ray = vWetPos - cameraPosition;
          float wet = length(ray) * clamp(vWetPos.y / min(ray.y, -0.001), 0.0, 1.0); // metres of water looked through
          float clear = exp(-pow(wet / ${SIGHT.water.toFixed(1)}, 2.0));
          float near = 1.0 - smoothstep(${SIGHT.near.toFixed(1)}, ${SIGHT.far.toFixed(1)}, distance(vWetPos.xz, vec2(${SITE.x.toFixed(1)}, ${SITE.z.toFixed(1)})));
          diffuseColor.a *= smoothstep(0.0, 0.8, clear * near);
        }`
      )
  }
  material.customProgramCacheKey = () => 'underwater-from-above'
  return material
}

/** Sand ripples as a repeating grey tile: crests across the current that wander and fork. */
function paintRipples(ctx, w, h) {
  const img = ctx.createImageData(w, h)
  const d = img.data
  for (let j = 0; j < h; j++) {
    const v = j / h
    for (let i = 0; i < w; i++) {
      const u = i / w
      // Every term repeats over the tile, so the tile repeats without a seam.
      const wander = 0.32 * Math.sin(TAU * (2 * v + 0.25 * Math.sin(TAU * 3 * u))) + 0.12 * Math.sin(TAU * (5 * v + u))
      const crest = 0.5 + 0.5 * Math.sin(TAU * 8 * u + wander * 4)
      const fine = 0.5 + 0.5 * Math.sin(TAU * (21 * u + 3 * v) + 2.2 * Math.sin(TAU * 4 * v))
      const g = 205 + 40 * Math.pow(crest, 1.5) + 10 * fine
      const k = (j * w + i) * 4
      d[k] = d[k + 1] = d[k + 2] = g
      d[k + 3] = 255
    }
  }
  ctx.putImageData(img, 0, 0)
}

/** The seabed disc: rings that widen outward, lifted into dunes, with a rim that fades to nothing. */
function seabedGeometry() {
  const rings = 56
  const around = 144
  const pos = []
  const uv = []
  const col = []
  const idx = []
  const add = (r, a) => {
    const x = SITE.x + r * Math.cos(a)
    const z = SITE.z + r * Math.sin(a)
    pos.push(x, sandY(x, z), z)
    uv.push(x / RIPPLE_TILE, z / RIPPLE_TILE)
    // Slow mottling, so the ripple tile never reads as a grid.
    const m = 0.88 + 0.12 * Math.sin(x * 0.017 + 2 * Math.sin(z * 0.013)) * Math.sin(z * 0.023 + 1.1)
    col.push(m, m, m, 1 - smoothstep(SITE.radius - SITE.fade, SITE.radius, r))
  }
  add(0, 0)
  for (let i = 1; i <= rings; i++) {
    const r = SITE.radius * Math.pow(i / rings, 1.5)
    for (let k = 0; k < around; k++) add(r, (k / around) * TAU)
  }
  for (let k = 0; k < around; k++) idx.push(0, 1 + ((k + 1) % around), 1 + k)
  for (let i = 0; i < rings - 1; i++) {
    for (let k = 0; k < around; k++) {
      const a = 1 + i * around + k
      const b = 1 + i * around + ((k + 1) % around)
      idx.push(a, b, a + around, b, b + around, a + around)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}

/** A few dozen rocks in loose groups, half sunk in the sand and kept off the chains and cables. */
function buildRocks(material, keepOff) {
  const rand = seeded(5)
  const geo = new THREE.IcosahedronGeometry(1, 1)
  const p = geo.attributes.position
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i)
    const y = p.getY(i)
    const z = p.getZ(i)
    const k = 1 + 0.22 * Math.sin(x * 7.1 + y * 3.3) * Math.cos(z * 5.7 + x * 2.9) // knobbly, the same at shared corners
    p.setXYZ(i, x * k, y * k, z * k)
  }
  geo.computeVertexNormals()
  const spots = []
  while (spots.length < 52) {
    const cx = -240 + rand() * 540
    const cz = -230 + rand() * 460
    const n = 2 + Math.floor(rand() * 4)
    for (let k = 0; k < n && spots.length < 52; k++) {
      const x = cx + (rand() * 2 - 1) * 9
      const z = cz + (rand() * 2 - 1) * 9
      const size = 0.8 + rand() * rand() * 3
      if (keepOff(x, z, size + 4)) spots.push([x, z, size])
    }
  }
  const mesh = new THREE.InstancedMesh(geo, material, spots.length)
  const m = new THREE.Matrix4()
  const q = new THREE.Quaternion()
  const e = new THREE.Euler()
  const scale = new THREE.Vector3()
  const at = new THREE.Vector3()
  const tint = new THREE.Color(PAL.rock).multiply(new THREE.Color(0.62, 0.92, 1))
  const c = new THREE.Color()
  spots.forEach(([x, z, size], i) => {
    q.setFromEuler(e.set(rand() * 0.5, rand() * TAU, rand() * 0.5))
    scale.set(size * (0.8 + rand() * 0.5), size * (0.45 + rand() * 0.3), size * (0.8 + rand() * 0.5))
    at.set(x, sandY(x, z) + scale.y * 0.3, z)
    mesh.setMatrixAt(i, m.compose(at, q, scale))
    mesh.setColorAt(i, c.copy(tint).multiplyScalar(0.8 + rand() * 0.45))
  })
  mesh.receiveShadow = true
  return mesh
}

// ----------------------------------------------------------------- moving water

/**
 * Faint streaks that drift with the current: thin quads turned to the camera, moved and wrapped in the
 * vertex shader so one number per frame drives them all. Group 0 fills a box round the ship, groups 1..8
 * thicken the water through each rotor and only show where a rotor is working.
 */
function buildStreaks(specs) {
  const rand = seeded(11)
  const base = []
  const dims = []
  const kind = []
  const add = (centre, half, y, z, group) => {
    base.push(centre + (rand() * 2 - 1) * half, y, z, centre)
    dims.push(3.5 + rand() * 5.5, 0.07 + rand() * 0.09, half, 0.85 + rand() * 0.3)
    kind.push(group, 0.45 + 0.55 * rand())
  }
  for (let n = 0; n < 280; ) {
    const y = -1.5 - rand() * 40
    const z = (rand() * 2 - 1) * 95
    // No streak may run through the hull: it would show inside the opened ship.
    if (y > G.Y_KEEL - 1 && Math.abs(z) < hullHalfBreadth(-10, Math.max(y, G.Y_KEEL + 1.5), 1) + 1.5) continue
    add(0, 210, y, z, 0)
    n++
  }
  specs.forEach((s, i) => {
    for (let k = 0; k < 22; k++) {
      const a = rand() * TAU
      const r = Math.sqrt(rand()) * (BLADE_R + 2)
      add(s.hub.x - 8, 52, s.hub.y + r * Math.sin(a) * 0.95, s.hub.z + r * Math.cos(a), i + 1)
    }
  })

  const quad = new THREE.PlaneGeometry(1, 1)
  const geo = new THREE.InstancedBufferGeometry()
  geo.index = quad.index
  geo.setAttribute('position', quad.attributes.position)
  geo.setAttribute('uv', quad.attributes.uv)
  geo.setAttribute('aBase', new THREE.InstancedBufferAttribute(new Float32Array(base), 4))
  geo.setAttribute('aDims', new THREE.InstancedBufferAttribute(new Float32Array(dims), 4))
  geo.setAttribute('aKind', new THREE.InstancedBufferAttribute(new Float32Array(kind), 2))
  geo.instanceCount = kind.length / 2

  const material = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      { uShift: { value: 0 }, uAlpha: { value: 0.3 }, uColor: { value: new THREE.Color(0xc8f0f4) }, uFit: { value: [1, 0, 0, 0, 0, 0, 0, 0, 0] } },
    ]),
    transparent: true,
    depthWrite: false,
    fog: true,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    vertexShader: /* glsl */ `
      attribute vec4 aBase; // x, y, z, centre of its run
      attribute vec4 aDims; // length, width, half-length of its run, speed factor
      attribute vec2 aKind; // group, brightness
      uniform float uShift;
      uniform float uFit[9];
      varying vec2 vUv;
      varying float vAlpha;
      #include <common>
      #include <fog_pars_vertex>
      void main() {
        float x = aBase.w - aDims.z + mod(aBase.x - aBase.w + aDims.z - uShift * aDims.w, 2.0 * aDims.z);
        vec3 c = vec3(x, aBase.y, aBase.z);
        vec3 toCam = cameraPosition - c;
        vec3 side = normalize(cross(vec3(1.0, 0.0, 0.0), toCam));
        float width = max(aDims.y, 0.0011 * length(toCam)); // never thinner than about a pixel
        vec3 p = c + vec3(position.x * aDims.x, 0.0, 0.0) + side * (position.y * width);
        float ends = 1.0 - smoothstep(aDims.z - 14.0, aDims.z, abs(x - aBase.w)); // fade where it wraps round
        vAlpha = aKind.y * ends * uFit[int(aKind.x + 0.5)];
        vUv = uv;
        vec4 mvPosition = viewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uAlpha;
      varying vec2 vUv;
      varying float vAlpha;
      #include <common>
      #include <fog_pars_fragment>
      void main() {
        // Brightest just behind the head (the down-current end), a long tail, soft edges.
        float along = smoothstep(0.0, 0.1, vUv.x) * (1.0 - smoothstep(0.1, 1.0, vUv.x));
        float across = 1.0 - abs(vUv.y * 2.0 - 1.0);
        gl_FragColor = vec4(uColor, uAlpha * vAlpha * along * across);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  })
  const mesh = new THREE.Mesh(geo, material)
  mesh.frustumCulled = false
  mesh.renderOrder = 2
  mesh.name = 'current-streaks'
  return mesh
}

/**
 * Foam as a repeating tile: a thin sheet everywhere, broad soft patches and fine bright flecks, all drawn
 * out along the flow. Used as an alpha map.
 */
function paintFoam(ctx, w, h) {
  ctx.fillStyle = '#4a4a4a'
  ctx.fillRect(0, 0, w, h)
  ctx.globalCompositeOperation = 'lighter'
  const rand = seeded(7)
  for (let i = 0; i < 260; i++) {
    const broad = i < 80
    const x = rand() * w
    const y = h * (0.05 + 0.9 * rand())
    const len = broad ? 50 + rand() * 90 : 10 + rand() * 50
    const thick = broad ? 7 + rand() * 9 : 1.5 + rand() * 4.5
    const a = broad ? 0.12 + 0.2 * rand() : 0.15 + 0.5 * rand()
    for (const dx of [-w, 0, w]) {
      ctx.save()
      ctx.translate(x + dx, y)
      ctx.scale(len / thick, 1)
      const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, thick)
      grad.addColorStop(0, `rgba(255,255,255,${a})`)
      grad.addColorStop(1, 'rgba(255,255,255,0)')
      ctx.fillStyle = grad
      ctx.beginPath()
      ctx.arc(0, 0, thick, 0, TAU)
      ctx.fill()
      ctx.restore()
    }
  }
}

/**
 * A flat ribbon of foam lying on the water. rows are [x, zA, zB, strength] from the head down-current;
 * profile is the strength across the ribbon from zA to zB. The foam texture runs along it.
 */
function ribbon(rows, profile = [0, 0.75, 1, 0.75, 0]) {
  const n = profile.length
  const pos = []
  const uv = []
  const col = []
  const idx = []
  for (const [x, zA, zB, strength] of rows) {
    for (let j = 0; j < n; j++) {
      const t = j / (n - 1)
      pos.push(x, 0, lerp(zA, zB, t))
      uv.push((rows[0][0] - x) / FOAM_TILE, t)
      col.push(1, 1, 1, strength * profile[j])
    }
  }
  for (let i = 0; i < rows.length - 1; i++) {
    for (let j = 0; j < n - 1; j++) {
      const a = i * n + j
      idx.push(a, a + n, a + 1, a + 1, a + n, a + n + 1)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4))
  g.setIndex(idx)
  return g
}

/** Wake of one lowered leg: from where its arm cuts the surface, widening down-current and kept off the hull. */
function legWake(s) {
  const z0 = s.pz + UNDER.hingeY / Math.tan(s.down)
  const rows = []
  for (let d = -2; d <= 46; d += 2) {
    const x = s.x - d
    const half = 1.2 + 0.1 * Math.max(0, d)
    const inner = Math.max(z0 + 0.03 * d - half, halfBreadthWL(x) + 0.5)
    rows.push([x, s.side * inner, s.side * (inner + 2 * half), smoothstep(-2, 2.5, d) * Math.pow(1 - clamp01(d / 46), 1.4)])
  }
  return ribbon(rows)
}

/** At the mooring: the ripple the current raises round the turret trunk and along both bows. */
function bowRipple() {
  const tx = UNDER.turret.x
  const parts = []
  for (const side of [-1, 1]) {
    const rows = []
    for (let x = tx + 3.2; x >= 86; x -= 1.4) {
      const trunk = Math.sqrt(Math.max(0, 1.75 * 1.75 - (x - tx) * (x - tx)))
      const inner = Math.max(x < G.X_STEM_WL ? halfBreadthWL(x) + 0.3 : 0, trunk)
      const width = 1 + 1.6 * smoothstep(tx + 3, 116, x) - 0.9 * smoothstep(110, 86, x)
      const strength = smoothstep(tx + 3.2, tx + 0.5, x) * (0.3 + 0.7 * smoothstep(92, 118, x)) * smoothstep(86, 96, x)
      rows.push([x, side * inner, side * (inner + width), strength])
    }
    parts.push(ribbon(rows, [1, 1, 0.7, 0.3, 0]))
  }
  return mergeGeometries(parts)
}

/** Under way: the bow wave peeling off each side of the stem. */
function bowWave() {
  const parts = []
  for (const side of [-1, 1]) {
    const rows = []
    for (let x = G.X_STEM_WL + 1; x >= 28; x -= 2) {
      const d = G.X_STEM_WL - x
      const inner = (x < G.X_STEM_WL ? halfBreadthWL(x) + 0.3 : 0) + 0.2 * Math.max(0, d - 10)
      rows.push([x, side * inner, side * (inner + 2.2 + 0.09 * Math.max(0, d)), smoothstep(-1, 3, d) * Math.pow(1 - clamp01(d / 93), 1.1)])
    }
    parts.push(ribbon(rows, [0.35, 1, 0.7, 0.3, 0]))
  }
  return mergeGeometries(parts)
}

/** Under way: the long wake astern, with the wash of the two pods running down it. */
function sternWake() {
  const rows = []
  const x0 = G.X_STERN + 3.5 // just clear of the after end of the waterline
  for (let d = 0; d <= 258; d += 6) {
    const half = 9 + 0.04 * d
    rows.push([x0 - d, -half, half, smoothstep(0, 8, d) * Math.pow(1 - d / 258, 1.2)])
  }
  return ribbon(rows, [0, 0.6, 1, 0.7, 1, 0.6, 0])
}

// ----------------------------------------------------------------- assembly

/**
 * Build everything below the waterline. Returns { group, update(state, dt), anchors }.
 * Legs, pods and brackets use the cut ("env") material; the mooring and the seabed stay whole in the cutaway.
 */
export function buildUnderwater(stage) {
  const { mats } = stage
  const group = new THREE.Group()
  group.name = 'underwater'

  const paintMat = mats.env('underwater:paint', { vertexColors: true, roughness: 0.62 })
  // The stage's cutaway plane rests 32 m to port, inside the sweep of the port rotors, and would slice them
  // off the whole ship. The legs get a plane of their own: it rests beyond the blade tips and falls in with
  // the stage's plane as soon as the hull starts to open.
  const legCut = new THREE.Plane(new THREE.Vector3(0, 0, 1), CUT_REST)
  const legMat = mats.env('underwater:leg', { vertexColors: true, roughness: 0.62 })
  legMat.clippingPlanes = [legCut]

  // --- turbine legs: a mirrored rig per station and side
  const specs = []
  for (const leg of UNDER.legs) for (const side of [-1, 1]) specs.push(legSpec(leg, side))
  const rotorGeo = rotorGeometry()
  const armGeos = UNDER.legs.map((leg) => legGeometry(specs.find((s) => s.leg === leg).A))
  const legs = specs.map((s, i) => {
    const root = new THREE.Group() // at the hinge, mirrored for the port side so each pair is a true mirror image
    root.position.set(s.x, UNDER.hingeY, s.side * s.pz)
    root.scale.z = s.side
    const yaw = new THREE.Group()
    const roll = new THREE.Group()
    const body = new THREE.Mesh(armGeos[UNDER.legs.indexOf(s.leg)], legMat)
    body.castShadow = true
    body.receiveShadow = true
    const rotor = new THREE.Mesh(rotorGeo, legMat)
    rotor.position.set(ARM_AFT, 0, s.A)
    rotor.receiveShadow = true
    roll.add(body, rotor)
    yaw.add(roll)
    root.add(yaw)
    group.add(root)
    return { ...s, root, yaw, roll, rotor, phase: 0.7 + i * 1.13 }
  })

  // --- fixed to the hull: hinge brackets, pods, intake strainer
  const fixed = []
  for (const s of specs) fixed.push(...bracketParts(s))
  for (const pod of UNDER.pods) fixed.push(...podParts(pod))
  fixed.push(...intakeParts())
  const fittings = new THREE.Mesh(merge(fixed), paintMat)
  fittings.castShadow = true
  fittings.receiveShadow = true
  fittings.name = 'hull-fittings'
  group.add(fittings)

  const bronze = mats.env('underwater:bronze', { color: BRONZE, roughness: 0.42, metalness: 0.3 })
  const propGeo = propellerGeometry()
  const props = UNDER.pods.map((pod) => {
    const m = new THREE.Mesh(propGeo, bronze)
    m.position.set(pod.x - 2.9, UNDER.podY, pod.z)
    m.scale.z = Math.sign(pod.z) // handed propellers: the pair turns outward
    group.add(m)
    return m
  })

  // --- mooring: the trunk stays with the ship, the buoy and all it carries stay on the site
  const trunk = new THREE.Mesh(trunkGeometry(), mats.std('underwater:trunk', { vertexColors: true, roughness: 0.7 }))
  trunk.castShadow = true
  trunk.receiveShadow = true
  group.add(trunk)

  const site = new THREE.Group()
  site.name = 'mooring-site'
  group.add(site)
  // Hashed alpha lets these solids fade out when the ship leaves, without becoming see-through surfaces.
  const gearMat = fadeFromAbove(mats.std('underwater:gear', { vertexColors: true, roughness: 0.7, alphaHash: true }))
  const chainMat = fadeFromAbove(mats.std('underwater:chain', { color: PAL.steelDark, roughness: 0.85, alphaHash: true }))
  const rockMat = fadeFromAbove(mats.std('underwater:rock', { flatShading: true, roughness: 1, alphaHash: true }))

  const cable = riserParts(-0.45, 0.22, PAL.orange, 4.5)
  const hose = riserParts(0.45, 0.32, PAL.water, 4.8)
  const gearParts = [buoyGeometry(), ...cable.parts, ...hose.parts]
  for (const b of CHAIN_BEARINGS) gearParts.push(...pileParts(b))
  const gear = new THREE.Mesh(merge(gearParts), gearMat)
  gear.receiveShadow = true
  site.add(gear)

  const paths = CHAIN_BEARINGS.map(chainPath)
  const placed = []
  for (const path of paths) chainMatrices(path, placed)
  const chains = new THREE.InstancedMesh(linkGeometry(), chainMat, placed.length)
  placed.forEach((m, i) => chains.setMatrixAt(i, m))
  chains.name = 'mooring-chains'
  site.add(chains)

  // --- seabed
  const rippleTex = canvasTexture(512, 512, paintRipples, { repeat: true, anisotropy: stage.renderer.capabilities.getMaxAnisotropy() })
  const sandMat = fadeFromAbove(
    mats.std('underwater:sand', {
      map: rippleTex,
      bumpMap: rippleTex,
      bumpScale: 1,
      roughness: 1,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
    })
  )
  const seabed = new THREE.Mesh(seabedGeometry(), sandMat)
  seabed.receiveShadow = true
  seabed.renderOrder = 1 // before every other see-through thing in the water
  seabed.name = 'seabed'
  site.add(seabed)

  // Rocks keep clear of whatever lies on the sand.
  const lines = [...paths.flat(), ...cable.lay, ...hose.lay]
  const keepOff = (x, z, gap) => lines.every((p) => Math.hypot(p.x - x, p.z - z) > gap)
  site.add(buildRocks(rockMat, keepOff))

  // --- the water itself
  const streaks = buildStreaks(specs)
  group.add(streaks)

  const foamTex = canvasTexture(512, 128, paintFoam, { repeat: true })
  foamTex.colorSpace = THREE.NoColorSpace
  const foamMaterial = () =>
    new THREE.MeshBasicMaterial({
      alphaMap: foamTex,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide, // seen from below too
      forceSinglePass: true, // flat sheets: nothing to sort between their two faces
    })
  const legFoam = mats.clip(foamMaterial()) // goes with the port legs when the hull is opened
  const mooredFoam = foamMaterial()
  const wayFoam = foamMaterial()
  const foamMesh = (geo, material) => {
    const m = new THREE.Mesh(geo, material)
    m.position.y = 0.09 // just above the sea and the hull's dry waterplane
    m.renderOrder = 8
    group.add(m)
    return m
  }
  // One mesh for the two wakes of a station: a pair of legs is fitted or not as a whole.
  const pairWakes = UNDER.legs.map((leg) => foamMesh(mergeGeometries(legs.filter((L) => L.leg === leg).map(legWake)), legFoam))
  const ripple = foamMesh(bowRipple(), mooredFoam)
  const wayWakes = [foamMesh(bowWave(), wayFoam), foamMesh(sternWake(), wayFoam)]

  // --- labels
  const first = legs.find((L) => L.leg.pair === 0 && L.side < 0)
  // The mooring is tagged where the port chain still hangs clear of the sand: the named views look from port.
  const portChain = paths[CHAIN_BEARINGS.findIndex((b) => b < 0)]
  const hanging = portChain[Math.round(portChain.length * 0.15)]
  const anchors = {
    rotor: new THREE.Vector3(first.hub.x, first.hub.y, first.hub.z),
    hinge: new THREE.Vector3(first.x, UNDER.hingeY, first.side * first.pz),
    turret: new THREE.Vector3(UNDER.turret.x, UNDER.turret.y, 0),
    mooring: hanging.clone(),
    cable: cable.touch.clone().lerp(hose.touch, 0.5),
    pod: new THREE.Vector3(UNDER.pods[0].x, UNDER.podY, UNDER.pods[0].z),
    seabed: new THREE.Vector3(0, sandY(0, -22), -22),
    intake: new THREE.Vector3(UNDER.intake.x, INTAKE_Y, UNDER.intake.side * (hullHalfBreadth(UNDER.intake.x, INTAKE_Y, UNDER.intake.side) + 0.6)),
  }

  // --- animation
  const deepColour = new THREE.Color(DEEP_WATER.light)
  const seen = { deploy: -1, pairs: -1, parked: null, sited: null, theme: '' }
  let spin = 0 // rotor angle, integrated so a change of current never makes it jump
  let propTurn = 0
  let drift = 0 // metres of water gone past, for the streaks

  function update(state, dt) {
    const working = (1 - state.portK) * (1 - state.transitK) // 1 while moored in the current
    const run = state.flow * working + CRUISE * state.transitK // water speed past the hull
    const sited = 1 - smoothstep(0, 0.5, Math.max(state.transitK, state.portK)) // the mooring is left behind

    legCut.constant = Math.max(mats.clipPlane.constant, CUT_REST * (1 - smoothstep(0, 0.4, state.cut)))

    // Legs: swing out from the hull, then down into the current. The two moves overlap a little.
    const swing = smoothstep(0, 0.55, state.deploy)
    const lower = smoothstep(0.45, 1, state.deploy)
    const pairs = Math.max(0, Math.min(4, Math.floor((Number(state.rotors) || 0) / 2 + 1e-6)))
    const parked = lower < 0.1
    if (state.deploy !== seen.deploy || pairs !== seen.pairs || parked !== seen.parked) {
      for (let i = 0; i < legs.length; i++) {
        const L = legs[i]
        L.yaw.rotation.y = L.stowYaw * (1 - swing)
        L.roll.rotation.x = lerp(L.up, L.down, lower)
        L.root.visible = FILL_RANK[L.leg.pair] < pairs
        L.rotor.castShadow = parked // a turning rotor would leave a stale shadow
      }
      seen.deploy = state.deploy
      seen.pairs = pairs
      seen.parked = parked
      stage.invalidateShadows(2)
    }

    // Rotors turn only when their leg is well down, and stop level before it comes out of the water.
    spin += TIP_SPEED * state.flow * smoothstep(0.5, 1, lower) * working * dt
    const turning = smoothstep(0.1, 0.5, lower)
    for (let i = 0; i < legs.length; i++) {
      const L = legs[i]
      const level = Math.PI / 2 - L.roll.rotation.x // blade angle that lies level at this roll
      L.rotor.rotation.x = level + turning * halfTurn(L.phase + spin - (Math.PI / 2 - L.down))
    }
    // The label follows the hub of the forward port rotor.
    const cy = Math.cos(first.yaw.rotation.y)
    const sy = Math.sin(first.yaw.rotation.y)
    const out = first.A * Math.cos(first.roll.rotation.x)
    anchors.rotor.set(
      first.x + ARM_AFT * cy + out * sy,
      UNDER.hingeY - first.A * Math.sin(first.roll.rotation.x),
      first.side * (first.pz - ARM_AFT * sy + out * cy)
    )

    propTurn += 5 * state.transitK * dt
    for (let i = 0; i < props.length; i++) props[i].rotation.x = props[i].scale.z * propTurn

    // The mooring site fades out as the ship lets go of the buoy.
    if (sited !== seen.sited) {
      site.visible = sited > 0.004
      gearMat.opacity = chainMat.opacity = rockMat.opacity = sandMat.opacity = sited
      seen.sited = sited
    }
    if (state.theme !== seen.theme) {
      const dark = state.theme === 'dark'
      deepColour.set(dark ? DEEP_WATER.dark : DEEP_WATER.light)
      streaks.material.uniforms.uColor.value.set(dark ? 0x7fa9c4 : 0xc8f0f4)
      legFoam.color.set(dark ? 0x8fa6bd : 0xffffff)
      mooredFoam.color.copy(legFoam.color)
      wayFoam.color.copy(legFoam.color)
      seen.theme = state.theme
    }
    // From above the surface the sand is seen through the whole water column: sink it into deep water.
    const veil = state.underwater ? 0 : lerp(0.62, 0.45, state.xray)
    sandMat.color.copy(SAND_DEEP).multiplyScalar(1 - veil)
    sandMat.emissive.copy(deepColour).multiplyScalar(veil)

    // Streaks drift with the water; the ones through each rotor show only where a rotor works.
    drift += run * dt
    const u = streaks.material.uniforms
    u.uShift.value = drift
    u.uAlpha.value = 0.34 * (1 - state.portK)
    for (let i = 0; i < legs.length; i++) {
      const L = legs[i]
      u.uFit.value[i + 1] = L.root.visible ? lower * working * (L.side < 0 ? 1 - state.cut : 1) : 0
    }

    // Foam scrolls down-current; how much there is follows the speed of the water.
    foamTex.offset.x = (foamTex.offset.x - (run * dt) / FOAM_TILE) % 1
    const strength = clamp01(Math.pow(state.flow / 3, 1.4)) * working
    legFoam.opacity = 0.9 * strength * lower
    mooredFoam.opacity = 0.85 * strength
    wayFoam.opacity = 0.95 * state.transitK
    for (let i = 0; i < pairWakes.length; i++) pairWakes[i].visible = FILL_RANK[UNDER.legs[i].pair] < pairs && legFoam.opacity > 0.01
    ripple.visible = mooredFoam.opacity > 0.01
    for (let i = 0; i < wayWakes.length; i++) wayWakes[i].visible = wayFoam.opacity > 0.01
  }

  return { group, update, anchors }
}
