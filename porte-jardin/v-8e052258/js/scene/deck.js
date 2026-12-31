// Everything that stands on the flight deck: the 26 growing plots (each one a greenhouse or a solar field),
// the solar spine over the service lane, the bow grove, the rotor sails, cranes, the guard rail and people.
//
// Both versions of every plot are built once, in the order the plots turn solar (layout.js). "The first n
// plots are solar" is then one draw range per mesh instead of 26 meshes to switch on and off.
import * as THREE from 'three'
import { G, DECK_BREAKS, deckEdgePort, deckEdgeStarboard } from './shipgeom.js'
import { DECK, deckPlots, solarOrder, solarCount } from './layout.js'
import { PAL, canvasTexture, hex } from './mats.js'

const Y = G.Y_DECK
const DEG = Math.PI / 180
const FONT = '"Big Shoulders Display", "Arial Narrow", sans-serif'
const AXIS_X = new THREE.Vector3(1, 0, 0)
const AXIS_Y = new THREE.Vector3(0, 1, 0)
const UP = [0, 1, 0]

const MODULE = { w: 1.13, l: 2.38, gap: 0.02 } // one 620 W module
const HOUSE = { inset: 0.6, eave: 3.0, plinth: 0.45, bay: 3.4, post: 0.18, doorW: 1.6, doorH: 2.3 }
const FIELD = { inset: 0.55, low: 0.7, tilt: 10 * DEG, walk: 1.0, gap: 0.15 }
const SPINE = { tilt: 5 * DEG, bay: 6 }
const RAIL = { inset: 0.6, height: 1.1, spacing: 3 }
// The carts turn round half-way between two portal frames of the spine, so their tails swing clear of the posts.
const CARTS = { count: 4, xa: -107, xb: 109, off: 0.68, speed: 1.6 }
const WALKER_Z = 1.5 // people on the service lane keep to its edge, outside the cart tracks
const SAIL = { base: 1.5, disc: 0.6, ring: 0.12, spin: 2.4 } // spin in rad/s: slower than the real thing, so the eye can follow it
const GROVE = { margin: 1.5, lean: 0.2 } // crowns stay `margin` inside the deck edge; trunks lean up to `lean`
const CRANES = [
  { x: -70, z: 15.8, slew: 0 },
  { x: 72, z: 15.8, slew: 0.3 },
]
const SOCK = { x: -109.6, z: 15.5, mast: 5.6 }
// Olive foliage is greyer than any crop green in the palette.
const OLIVE = { leaf: 0x7f9272, light: 0x9aaa88, dark: 0x64775c, trunk: 0x6e6457 }
const blend = (a, b, t) => new THREE.Color(a).lerp(new THREE.Color(b), t)
// Vine rows: deep green, a shade darker at the foot where the leaves are stripped.
const VINE = { low: blend(PAL.leafDeep, PAL.bootTop, 0.25), top: PAL.leafDeep, topLight: blend(PAL.leafDeep, PAL.leaf, 0.3) }

const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
const lerp = (a, b, t) => a + (b - a) * t

/**
 * How far a point of the deck is from the nearest deck edge, measured square to the edge. At the bow the
 * edge runs at an angle, so the gap measured along z alone would flatter the clearance.
 */
function edgeDistance(x, z) {
  let best = x - G.X_STERN
  for (let u = Math.max(G.X_STERN, x - 6); u <= Math.min(G.X_BOW, x + 6); u += 0.05) {
    best = Math.min(best, Math.hypot(u - x, deckEdgeStarboard(u) - z), Math.hypot(u - x, deckEdgePort(u) + z))
  }
  return best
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

function cached(make) {
  const store = new Map()
  return (...args) => {
    const key = args.join(':')
    if (!store.has(key)) store.set(key, make(...args))
    return store.get(key)
  }
}

// ----------------------------------------------------------------- geometry kits

const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1)
const unitCyl = cached((sides, taper) => new THREE.CylinderGeometry(taper, 1, 1, sides))
const unitBall = cached((detail) => new THREE.IcosahedronGeometry(1, detail))

/**
 * Collects painted solids into one geometry (position, normal, a colour per vertex), so a whole family
 * of parts is a single draw call. All sizes in metres; y is always the underside of the part.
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

  /** Any geometry under a matrix. colorTop, if given, blends in from the bottom of the part to its top. */
  function add(geo, matrix, color, colorTop = color) {
    const base = pos.length / 3
    const P = geo.attributes.position
    const N = geo.attributes.normal
    if (!geo.boundingBox) geo.computeBoundingBox()
    const y0 = geo.boundingBox.min.y
    const dy = geo.boundingBox.max.y - y0 || 1
    c0.set(color)
    c1.set(colorTop)
    nm.getNormalMatrix(matrix)
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i)
      const t = (v.y - y0) / dy
      v.applyMatrix4(matrix)
      pos.push(v.x, v.y, v.z)
      v.fromBufferAttribute(N, i).applyMatrix3(nm).normalize()
      nor.push(v.x, v.y, v.z)
      rgb.push(lerp(c0.r, c1.r, t), lerp(c0.g, c1.g, t), lerp(c0.b, c1.b, t))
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
  function cyl(r, h, x, y, z, color, sides = 16, taper = 1) {
    add(unitCyl(sides, taper), m.compose(p.set(x, y + h / 2, z), q.identity(), s.set(r, h, r)), color)
  }

  /** A cylinder lying athwartships (axis along z), w long, centred on (x, y, z): a wheel. */
  function roll(r, w, x, y, z, color, sides = 12) {
    q.setFromAxisAngle(AXIS_X, Math.PI / 2)
    add(unitCyl(sides, 1), m.compose(p.set(x, y, z), q, s.set(r, w, r)), color)
  }

  /** An ellipsoid centred on (x, y, z). */
  function ball(rx, ry, rz, x, y, z, color, colorTop, detail = 1) {
    add(unitBall(detail), m.compose(p.set(x, y, z), q.identity(), s.set(rx, ry, rz)), color, colorTop)
  }

  function geometry() {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
    g.setAttribute('color', new THREE.Float32BufferAttribute(rgb, 3))
    g.setIndex(idx)
    return g
  }

  return { add, box, beam, cyl, roll, ball, geometry, count: () => idx.length }
}

/** Does the triangle a-b-c face the side that `out` points to? */
function facing(a, b, c, out) {
  const ux = b[0] - a[0]
  const uy = b[1] - a[1]
  const uz = b[2] - a[2]
  const vx = c[0] - a[0]
  const vy = c[1] - a[1]
  const vz = c[2] - a[2]
  return (uy * vz - uz * vy) * out[0] + (uz * vx - ux * vz) * out[1] + (ux * vy - uy * vx) * out[2] >= 0
}

/** Collects flat sheets (glass panes, solar modules) into one geometry with uvs. */
function sheetKit() {
  const pos = []
  const uv = []
  const idx = []

  /** A sheet a-b-c-d seen from the side `out` points to. The texture repeats u times from a to b, v times from a to d. */
  function quad(a, b, c, d, out, u = 1, v = 1) {
    const i = pos.length / 3
    pos.push(...a, ...b, ...c, ...d)
    uv.push(0, 0, u, 0, u, v, 0, v)
    if (facing(a, b, c, out)) idx.push(i, i + 1, i + 2, i, i + 2, i + 3)
    else idx.push(i, i + 2, i + 1, i, i + 3, i + 2)
  }

  function tri(a, b, c, out) {
    const i = pos.length / 3
    pos.push(...a, ...b, ...c)
    uv.push(0, 0, 1, 0, 0.5, 1)
    if (facing(a, b, c, out)) idx.push(i, i + 1, i + 2)
    else idx.push(i, i + 2, i + 1)
  }

  function geometry() {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
    g.setIndex(idx)
    g.computeVertexNormals()
    return g
  }

  return { quad, tri, geometry, count: () => idx.length }
}

function mesh(geometry, material, { cast = false, receive = true, order = 0 } = {}) {
  const m = new THREE.Mesh(geometry, material)
  m.castShadow = cast
  m.receiveShadow = receive
  m.renderOrder = order
  return m
}

// ----------------------------------------------------------------- textures and materials

/** One module with its share of the gap to the next: pale frame, dark cells, a fine cell grid. */
function paintModule(ctx, w, h) {
  const gap = 1
  const frame = 4
  const inset = gap + frame
  ctx.fillStyle = hex(PAL.bootTop)
  ctx.fillRect(0, 0, w, h)
  ctx.fillStyle = hex(PAL.solarLine)
  ctx.fillRect(gap, gap, w - 2 * gap, h - 2 * gap)
  ctx.fillStyle = hex(PAL.solar)
  ctx.fillRect(inset, inset, w - 2 * inset, h - 2 * inset)
  ctx.fillStyle = 'rgba(130,150,180,0.32)'
  for (let i = 1; i < 6; i++) ctx.fillRect(Math.round(inset + ((w - 2 * inset) * i) / 6), inset, 1, h - 2 * inset)
  for (let j = 1; j < 12; j++) ctx.fillRect(inset, Math.round(inset + ((h - 2 * inset) * j) / 12), w - 2 * inset, 1)
}

/** Rotor-sail skin, unrolled: u runs round the cylinder, the top of the canvas is the top of the sail. */
function paintRotor(ctx, w, h) {
  const R = DECK.rotorSail
  ctx.fillStyle = hex(PAL.white)
  ctx.fillRect(0, 0, w, h)
  // Two pale helical bands, so a turning sail reads like a barber's pole.
  ctx.fillStyle = 'rgba(108,120,127,0.2)'
  const band = w * 0.1
  for (let k = -3; k < 4; k++) {
    const x = (k * w) / 2
    ctx.beginPath()
    ctx.moveTo(x, h)
    ctx.lineTo(x + band, h)
    ctx.lineTo(x + band + w * 1.5, 0)
    ctx.lineTo(x + w * 1.5, 0)
    ctx.fill()
  }
  // Plate seams every 4 m.
  ctx.fillStyle = 'rgba(70,82,90,0.18)'
  for (let y = 4; y < R.height; y += 4) ctx.fillRect(0, Math.round(h * (1 - y / R.height)), w, 2)
  ctx.fillStyle = hex(PAL.leaf)
  ctx.fillRect(0, h * (1 - 26.2 / R.height), w, (h * 1.8) / R.height)
  // The ship's name up the sail, on the quarter the default camera sees. Drawn in decimetres so the
  // letters keep their shape on a canvas that is not square to the cylinder.
  ctx.save()
  ctx.scale(w / (Math.PI * R.diameter * 10), h / (R.height * 10))
  ctx.translate(Math.PI * R.diameter * 10 * 0.39, (R.height - 12.5) * 10)
  ctx.rotate(-Math.PI / 2)
  ctx.fillStyle = hex(PAL.leafDeep)
  ctx.font = `800 26px ${FONT}`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText('PORTE-JARDIN', 0, 0)
  ctx.restore()
}

/**
 * Lets a vertex-coloured material glow in its own colours: at dusk the greenhouse frames, floors and
 * crops are lit by their lamps without a single real light.
 */
function litFromInside(material) {
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\n#ifdef USE_COLOR\n  totalEmissiveRadiance *= vColor.rgb;\n#endif'
    )
  }
  material.customProgramCacheKey = () => 'deck-lit-from-inside'
  return material
}

function deckMaterials(mats, anisotropy) {
  const moduleTex = canvasTexture(128, 256, paintModule, { repeat: true, anisotropy })
  const rotorTex = canvasTexture(256, 1024, paintRotor, { repeat: true, anisotropy })
  // Fonts load after the first paint: redraw the name once the stencil face is in.
  if (document.fonts?.ready) {
    document.fonts.ready.then(() => {
      paintRotor(rotorTex.image.getContext('2d'), 256, 1024)
      rotorTex.needsUpdate = true
    })
  }
  return {
    paint: mats.env('deck:paint', { vertexColors: true, roughness: 0.8 }),
    house: litFromInside(mats.env('deck:house', { vertexColors: true, roughness: 0.8, emissive: PAL.ledWarm, emissiveIntensity: 0 })),
    glass: mats.env('deck:glass', {
      color: PAL.glass,
      transparent: true,
      opacity: 0.3,
      roughness: 0.12,
      depthWrite: false,
      emissive: PAL.ledWarm,
      emissiveIntensity: 0,
    }),
    panel: mats.env('deck:panel', { map: moduleTex, metalness: 0.3, roughness: 0.35, side: THREE.DoubleSide }),
    rotor: mats.env('deck:rotor', { map: rotorTex, roughness: 0.55 }),
    sock: mats.env('deck:sock', { vertexColors: true, roughness: 0.9, side: THREE.DoubleSide }),
    lamp: mats.clip(mats.glow('deck:lamp', PAL.ledWarm, 1.2)),
    padLight: mats.clip(mats.glow('deck:padLight', PAL.leafLight, 1.5)),
    rotorTex,
  }
}

// ----------------------------------------------------------------- greenhouses

/** Spans near 4.8 m wide: one for the narrow strips beside the island, three on the widest plots. */
function spanCount(width) {
  let best = 1
  for (let n = 2; n <= 4; n++) if (Math.abs(width / n - 4.8) < Math.abs(width / best - 4.8)) best = n
  return best
}

/** Tall vine rows (tomato, pepper, cucumber) on both sides of the path under the ridge. */
function addVines(S, rng, xa, xb, zc, half) {
  const path = 0.65
  const room = half - 0.35 - path
  const rows = Math.max(1, Math.round(room / 0.8))
  const pitch = room / rows
  const w = Math.min(0.55, pitch * 0.62)
  const xm = (xa + xb) / 2
  const fruit = [PAL.red, PAL.yellow, null][Math.floor(rng() * 3)]
  for (const side of [-1, 1]) {
    for (let r = 0; r < rows; r++) {
      const z = zc + side * (path + (r + 0.5) * pitch)
      S.box(xb - xa, 0.22, w * 0.7, xm, Y + 0.1, z, PAL.white) // grow gutter
      S.box(xb - xa, 2.0, w, xm, Y + 0.3, z, VINE.low, rng() < 0.5 ? VINE.top : VINE.topLight)
      if (!fruit) continue
      for (let k = 0; k < 9; k++) {
        const face = rng() < 0.5 ? -1 : 1
        S.box(0.17, 0.17, 0.17, lerp(xa, xb, rng()), Y + 0.7 + rng() * 1.2, z + face * (w / 2), fruit)
      }
    }
  }
}

/** Low beds (lettuce, herbs, strawberries): a patchwork of light greens in raised troughs. */
function addBeds(S, rng, xa, xb, zc, half) {
  const path = 0.65
  const room = half - 0.35 - path
  const beds = room > 1.9 ? 2 : 1
  const w = (room - (beds - 1) * 0.4) / beds - 0.1
  const greens = [PAL.leafLight, PAL.leaf, PAL.leafLight, 0xb4d67a]
  const plots = 5
  const step = (xb - xa) / plots
  for (const side of [-1, 1]) {
    for (let b = 0; b < beds; b++) {
      const z = zc + side * (path + 0.05 + w / 2 + b * (w + 0.4))
      S.box(xb - xa, 0.5, w, (xa + xb) / 2, Y + 0.1, z, PAL.soil)
      for (let k = 0; k < plots; k++) {
        const x = xa + (k + 0.5) * step
        const green = greens[Math.floor(rng() * greens.length)]
        S.box(step - 0.14, 0.14 + rng() * 0.14, w - 0.12, x, Y + 0.6, z, green)
        if (green !== PAL.leaf) continue
        // Strawberries: red specks on the darker green.
        for (let i = 0; i < 5; i++) S.box(0.13, 0.1, 0.13, x + (rng() - 0.5) * (step - 0.5), Y + 0.74, z + (rng() - 0.5) * (w - 0.3), PAL.red)
      }
    }
  }
}

/** One gable end of one span: framing, a sliding door on the path under the ridge, and its glass. */
function addGable(K, x, dir, za, zb, yE, yR) {
  const S = K.solid
  const zc = (za + zb) / 2
  const doorW = Math.min(HOUSE.doorW, (zb - za) * 0.4)
  const jamb = doorW / 2 + 0.05
  S.box(0.1, 0.1, zb - za, x, yE - 0.05, zc, PAL.frame) // tie at eave height
  S.box(0.08, yR - yE, 0.08, x, yE, zc, PAL.frame) // king post
  for (const side of [-1, 1]) {
    S.box(0.1, HOUSE.eave, 0.1, x, Y, zc + side * jamb, PAL.frame)
    // A mullion between the jamb and the corner when the pane would be too wide for a storm.
    if ((zb - za) / 2 - jamb > 1.3) S.box(0.08, HOUSE.eave, 0.08, x, Y, zc + (side * (jamb + (zb - za) / 2)) / 2, PAL.frame)
  }
  S.box(0.1, 0.1, doorW + 0.2, x, Y + HOUSE.doorH, zc, PAL.frame)
  // The door leaf slides outside the wall: solid white, with one dark light at eye height.
  S.box(0.07, HOUSE.doorH, doorW, x + dir * 0.14, Y, zc, PAL.white)
  S.box(0.09, 0.75, doorW * 0.5, x + dir * 0.14, Y + 1.25, zc, PAL.steelDark)
  const out = [dir, 0, 0]
  K.glass.quad([x, Y + HOUSE.plinth, za], [x, Y + HOUSE.plinth, zb], [x, yE, zb], [x, yE, za], out)
  K.glass.tri([x, yE, za], [x, yE, zb], [x, yR, zc], out)
}

/**
 * A storm-rated greenhouse on one plot: low gabled spans with their ridges fore and aft, a solid plinth,
 * a portal frame every bay. Returns where its doors are, for the people.
 */
function addHouse(plot, K, rng) {
  const S = K.solid
  const x0 = plot.x0 + HOUSE.inset
  const x1 = plot.x1 - HOUSE.inset
  const z0 = plot.z0 + HOUSE.inset
  const z1 = plot.z1 - HOUSE.inset
  const len = x1 - x0
  const xm = (x0 + x1) / 2
  const zm = (z0 + z1) / 2
  const n = spanCount(z1 - z0)
  const span = (z1 - z0) / n
  const rise = clamp(0.56 * (span / 2), 0.95, 1.5)
  const yE = Y + HOUSE.eave
  const yR = yE + rise
  const yP = Y + HOUSE.plinth
  const bays = Math.round(len / HOUSE.bay)
  const doors = []

  S.box(len, 0.1, z1 - z0, xm, Y, zm, PAL.concrete) // floor slab, pale to throw light back up
  for (const z of [z0, z1]) S.box(len + 0.2, HOUSE.plinth, 0.2, xm, Y, z, PAL.frame)
  for (const x of [x0, x1]) S.box(0.2, HOUSE.plinth, z1 - z0, x, Y, zm, PAL.frame)

  // Long members: gutters in the valleys and along the eaves, a ridge and two purlins per span.
  for (let j = 0; j <= n; j++) S.box(len + 0.3, 0.18, 0.3, xm, yE - 0.1, z0 + j * span, PAL.frame)
  for (let j = 0; j < n; j++) {
    const zc = z0 + (j + 0.5) * span
    S.box(len + 0.3, 0.16, 0.16, xm, yR - 0.1, zc, PAL.frame)
    for (const side of [-1, 1]) S.box(len, 0.07, 0.07, xm, (yE + yR) / 2 - 0.02, zc + (side * span) / 4, PAL.frame)
    K.lamp.box(len - 1.4, 0.07, 0.16, xm, yR - 0.42, zc, PAL.ledWarm)
  }

  // Portal frames.
  for (let i = 0; i <= bays; i++) {
    const x = x0 + (len * i) / bays
    for (let j = 0; j <= n; j++) S.box(HOUSE.post, HOUSE.eave, HOUSE.post, x, Y, z0 + j * span, PAL.frame)
    for (let j = 0; j < n; j++) {
      const za = z0 + j * span
      S.beam([x, yE, za], [x, yR, za + span / 2], 0.1, 0.12, PAL.frame)
      S.beam([x, yR, za + span / 2], [x, yE, za + span], 0.1, 0.12, PAL.frame)
    }
  }

  // Glass: two long walls, then per span the two roof slopes, the gables and what grows inside.
  K.glass.quad([x0, yP, z0], [x1, yP, z0], [x1, yE, z0], [x0, yE, z0], [0, 0, -1])
  K.glass.quad([x0, yP, z1], [x1, yP, z1], [x1, yE, z1], [x0, yE, z1], [0, 0, 1])
  for (let j = 0; j < n; j++) {
    const za = z0 + j * span
    const zc = za + span / 2
    const zb = za + span
    K.glass.quad([x0, yE, za], [x1, yE, za], [x1, yR, zc], [x0, yR, zc], UP)
    K.glass.quad([x0, yE, zb], [x1, yE, zb], [x1, yR, zc], [x0, yR, zc], UP)
    addGable(K, x0, -1, za, zb, yE, yR)
    addGable(K, x1, 1, za, zb, yE, yR)
    doors.push([x0 - 1.0, zc], [x1 + 1.0, zc])
    const tall = (plot.col + plot.row + j + (plot.side === 'port' ? 0 : 1)) % 2 === 0
    if (tall) addVines(S, rng, x0 + 1.5, x1 - 1.5, zc, span / 2)
    else addBeds(S, rng, x0 + 1.5, x1 - 1.5, zc, span / 2)
  }
  return doors
}

// ----------------------------------------------------------------- solar fields

/** The galvanised rack under one tent: three rails across the plot on legs, with rafters under the modules. */
function addRack(S, xa, xr, xb, za, zb, yLow, yHigh) {
  const zm = (za + zb) / 2
  const len = zb - za
  S.box(0.08, 0.1, len, xa + 0.1, yLow - 0.14, zm, PAL.steel)
  S.box(0.08, 0.1, len, xb - 0.1, yLow - 0.14, zm, PAL.steel)
  S.box(0.08, 0.1, len, xr, yHigh - 0.16, zm, PAL.steel)
  const legs = Math.max(2, Math.round(len / 3.2) + 1)
  for (let i = 0; i < legs; i++) {
    const z = za + 0.15 + ((len - 0.3) * i) / (legs - 1)
    S.box(0.08, yLow - 0.14 - Y, 0.08, xa + 0.1, Y, z, PAL.steel)
    S.box(0.08, yLow - 0.14 - Y, 0.08, xb - 0.1, Y, z, PAL.steel)
    S.box(0.08, yHigh - 0.16 - Y, 0.08, xr, Y, z, PAL.steel)
    S.beam([xa + 0.1, yLow - 0.08, z], [xr, yHigh - 0.1, z], 0.06, 0.08, PAL.steel)
    S.beam([xr, yHigh - 0.1, z], [xb - 0.1, yLow - 0.08, z], 0.06, 0.08, PAL.steel)
  }
}

/**
 * A solar field on one plot: four east-west "tents" (two modules leaning on a shared ridge at 10 degrees),
 * low enough to shrug off a storm, with a walkway through the middle.
 */
function addField(plot, K) {
  const pitch = MODULE.w + MODULE.gap
  const slope = MODULE.l + MODULE.gap
  const run = slope * Math.cos(FIELD.tilt)
  const yLow = Y + FIELD.low
  const yHigh = yLow + slope * Math.sin(FIELD.tilt)
  const xm = (plot.x0 + plot.x1) / 2
  const zm = (plot.z0 + plot.z1) / 2
  const depth = plot.z1 - plot.z0 - 2 * FIELD.inset
  // Deep plots get a second walkway fore and aft, so every module can be reached for washing.
  const blocks = depth > 10 ? 2 : 1
  const perBlock = Math.floor((depth - (blocks - 1) * FIELD.walk) / blocks / pitch + 1e-6)
  const blockD = perBlock * pitch
  const usedD = blocks * blockD + (blocks - 1) * FIELD.walk
  const usedL = 8 * run + 2 * FIELD.gap + FIELD.walk
  const starts = [0, 2 * run + FIELD.gap, 4 * run + FIELD.gap + FIELD.walk, 6 * run + 2 * FIELD.gap + FIELD.walk]
  for (const off of starts) {
    const xa = xm - usedL / 2 + off
    const xr = xa + run
    const xb = xr + run
    for (let b = 0; b < blocks; b++) {
      const za = zm - usedD / 2 + b * (blockD + FIELD.walk)
      const zb = za + blockD
      K.panel.quad([xa, yLow, za], [xa, yLow, zb], [xr, yHigh, zb], [xr, yHigh, za], UP, perBlock, 1)
      K.panel.quad([xb, yLow, za], [xb, yLow, zb], [xr, yHigh, zb], [xr, yHigh, za], UP, perBlock, 1)
      addRack(K.solid, xa, xr, xb, za, zb, yLow, yHigh)
    }
  }
  // Grating laid on the deck along the walkways.
  K.solid.box(FIELD.walk - 0.25, 0.06, usedD, xm, Y, zm, PAL.steel)
  if (blocks === 2) K.solid.box(usedL, 0.05, FIELD.walk - 0.25, xm, Y, zm, PAL.steel)
}

// ----------------------------------------------------------------- the 26 plots

function buildPlots(M, rng) {
  const order = solarOrder()
  const rankOf = (id) => (order.includes(id) ? order.indexOf(id) : order.length)
  const plots = deckPlots()
    .map((p) => ({ ...p, rank: rankOf(p.id) }))
    .sort((a, b) => a.rank - b.rank)

  const house = { solid: solidKit(), glass: sheetKit(), lamp: solidKit() }
  const field = { solid: solidKit(), panel: sheetKit() }
  const marks = [] // where each plot starts in the five index buffers
  const doors = []
  const mark = () => [house.solid.count(), house.glass.count(), house.lamp.count(), field.solid.count(), field.panel.count()]
  for (const p of plots) {
    marks.push(mark())
    for (const d of addHouse(p, house, rng)) doors.push({ x: d[0], z: d[1], rank: p.rank })
    addField(p, field)
  }
  marks.push(mark())

  const houses = [
    mesh(house.solid.geometry(), M.house, { cast: true }),
    mesh(house.glass.geometry(), M.glass, { receive: false, order: 8 }),
    mesh(house.lamp.geometry(), M.lamp, { receive: false }),
  ]
  const fields = [mesh(field.solid.geometry(), M.paint, { cast: true }), mesh(field.panel.geometry(), M.panel, { cast: true })]

  /** Show the first n plots of the solar order as solar fields and the rest as greenhouses. */
  function show(n) {
    let k = 0
    while (k < plots.length && plots[k].rank < n) k++
    const at = marks[k]
    const end = marks[plots.length]
    houses.forEach((m, i) => {
      m.geometry.setDrawRange(at[i], end[i] - at[i])
      m.visible = end[i] > at[i]
    })
    fields.forEach((m, i) => {
      m.geometry.setDrawRange(0, at[3 + i])
      m.visible = at[3 + i] > 0
    })
  }

  return { meshes: [...houses, ...fields], show, doors, plots }
}

// ----------------------------------------------------------------- solar spine

/** Height of the top of the spine rafters at z: a single slope, low side to port where the sun is. */
function spineTop(z) {
  const sp = DECK.spine
  return Y + sp.clearance + 0.2 + (z + sp.width / 2) * Math.tan(SPINE.tilt)
}

/** The canopy over the service lane: slim white portals carrying a continuous roof of modules. */
function addSpine(S, lamp) {
  const sp = DECK.spine
  const half = sp.width / 2
  const len = sp.x1 - sp.x0
  const xm = (sp.x0 + sp.x1) / 2
  const frames = Math.round(len / SPINE.bay)
  for (let i = 0; i <= frames; i++) {
    const x = sp.x0 + (len * i) / frames
    // Posts stand just off the lane, between its edge and the greenhouse walls.
    for (const z of [-half + 0.15, half - 0.15]) S.box(0.14, spineTop(z) - 0.1 - Y, 0.14, x, Y, z, PAL.frame)
    S.beam([x, spineTop(-half) - 0.1, -half], [x, spineTop(half) - 0.1, half], 0.12, 0.2, PAL.frame)
  }
  for (const z of [-half + 0.06, 0, half - 0.06]) S.box(len + 0.3, 0.1, 0.12, xm, spineTop(z), z, PAL.frame)
  // A warm strip under each edge lights the lane at dusk.
  for (const z of [-half + 0.06, half - 0.06]) lamp.box(len, 0.05, 0.08, xm, spineTop(z) - 0.07, z, PAL.ledWarm)

  // Three modules across, long side along the lane.
  const roof = sheetKit()
  const across = (3 * (MODULE.w + MODULE.gap)) / 2
  const rows = Math.floor(len / (MODULE.l + MODULE.gap))
  const run = (rows * (MODULE.l + MODULE.gap)) / 2
  const ya = spineTop(-across) + 0.13
  const yb = spineTop(across) + 0.13
  roof.quad([xm - run, ya, -across], [xm - run, yb, across], [xm + run, yb, across], [xm + run, ya, -across], UP, 3, rows)
  return { roof: roof.geometry(), top: spineTop(half) + 0.15 }
}

// ----------------------------------------------------------------- bow grove

/** How far the crown of a tree reaches from its planter: its off-centre lobes, plus the lean of the trunk. */
const crownReach = (r) => 1.1 * r + Math.SQRT2 * GROVE.lean

/**
 * Where the olive trees stand: [x, z, crown radius]. Two rows along a central walk, a looser outer row,
 * one tree closing the walk at the bow. Crowns are 3.5 to 4.5 m across.
 */
function grovePlan(rng) {
  const rows = [
    [116.0, 2.6, 2.1],
    [119.5, 2.6, 2.0],
    [123.0, 2.6, 1.95],
    [126.4, 2.45, 1.8],
    [114.9, 7.0, 1.9],
    [117.9, 5.9, 1.95],
    [121.3, 4.9, 1.8],
  ]
  const trees = [[129.3, 0, 1.75]]
  for (const [x, z, r] of rows) {
    for (const side of [-1, 1]) {
      const radius = clamp(r * (0.93 + rng() * 0.14), 1.75, 2.25)
      const tx = x + (rng() - 0.5) * 0.3
      let tz = z + (rng() - 0.5) * 0.24
      // Whatever the jitter does, the whole crown stays 1.5 m inside the deck edge.
      while (tz > 0 && edgeDistance(tx, side * tz) < GROVE.margin + crownReach(radius)) tz -= 0.05
      trees.push([tx, side * tz, radius])
    }
  }
  return trees
}

function addOlive(S, rng, x, z, r) {
  const top = Y + 0.85
  S.cyl(1.05, 0.85, x, Y, z, PAL.concrete, 20, 1.08)
  S.cyl(0.95, 0.06, x, top - 0.02, z, PAL.soil, 20)
  // A short trunk with a lean: olives never grow straight.
  const lean = [(rng() - 0.5) * 2 * GROVE.lean, (rng() - 0.5) * 2 * GROVE.lean]
  const fork = [x + lean[0], top + 1.5, z + lean[1]]
  S.beam([x, top, z], fork, 0.3, 0.3, OLIVE.trunk)
  for (let k = 0; k < 2; k++) {
    const a = rng() * Math.PI * 2
    S.beam(fork, [fork[0] + Math.cos(a) * 0.8, fork[1] + 0.9, fork[2] + Math.sin(a) * 0.8], 0.16, 0.16, OLIVE.trunk)
  }
  // The crown: one big rounded mass and two smaller ones off-centre, so no two trees match.
  const cy = fork[1] + r * 0.55
  S.ball(r, r * 0.72, r, fork[0], cy, fork[2], OLIVE.dark, OLIVE.leaf, 2)
  for (let k = 0; k < 2; k++) {
    const a = rng() * Math.PI * 2
    const rr = r * (0.5 + rng() * 0.15)
    const d = r - rr * 0.85
    S.ball(rr, rr * 0.8, rr, fork[0] + Math.cos(a) * d, cy + r * (0.12 + rng() * 0.25), fork[2] + Math.sin(a) * d, OLIVE.leaf, OLIVE.light, 1)
  }
}

/** A bench: timber seat and back on two steel legs. yaw 0 faces +z. */
function addBench(S, lamp, x, z, yaw) {
  const cos = Math.cos(yaw)
  const sin = Math.sin(yaw)
  const at = (along, back) => [x + along * cos + back * sin, z - along * sin + back * cos]
  S.box(1.8, 0.07, 0.46, x, Y + 0.42, z, PAL.frame, PAL.frame, yaw)
  const [bx, bz] = at(0, -0.24)
  S.box(1.8, 0.42, 0.06, bx, Y + 0.5, bz, PAL.frame, PAL.frame, yaw)
  for (const along of [-0.7, 0.7]) {
    const [lx, lz] = at(along, 0)
    S.box(0.07, 0.42, 0.4, lx, Y, lz, PAL.steelDark, PAL.steelDark, yaw)
  }
  lamp.box(1.6, 0.04, 0.06, x, Y + 0.34, z, PAL.ledWarm, PAL.ledWarm, yaw)
}

/** The olive grove on the timber deck at the bow: trees in planters, benches, low beds along the rails. */
function addGrove(S, lamp, rng) {
  for (const [x, z, r] of grovePlan(rng)) addOlive(S, rng, x, z, r)

  // Benches along the walk, facing each other between the planters, and one right forward looking over the bow.
  for (const x of [117.75, 121.25]) {
    addBench(S, lamp, x, -1.25, 0)
    addBench(S, lamp, x, 1.25, Math.PI)
  }
  addBench(S, lamp, 131.3, 0, Math.PI / 2)

  // Low beds follow the deck edge on both sides, just inside the rail walk.
  const half = (x) => Math.min(deckEdgePort(x), deckEdgeStarboard(x)) - 2.15
  for (const [xa, xb] of [
    [116.4, 120.3],
    [121.0, 124.8],
    [125.5, 128.4],
  ]) {
    for (const side of [-1, 1]) {
      const a = [xa, Y, side * half(xa)]
      const b = [xb, Y, side * half(xb)]
      S.beam([a[0], Y + 0.225, a[2]], [b[0], Y + 0.225, b[2]], 0.8, 0.45, PAL.concrete)
      S.beam([a[0], Y + 0.5, a[2]], [b[0], Y + 0.5, b[2]], 0.62, 0.16, PAL.leaf)
      lamp.beam([a[0], Y + 0.05, a[2] - side * 0.42], [b[0], Y + 0.05, b[2] - side * 0.42], 0.05, 0.05, PAL.ledWarm)
      // Clipped shrubs along the bed.
      const count = Math.round((xb - xa) / 1.1)
      for (let k = 0; k < count; k++) {
        const t = (k + 0.5) / count
        const rr = 0.3 + rng() * 0.12
        S.ball(rr, rr * 0.85, rr, lerp(a[0], b[0], t), Y + 0.62 + rr * 0.5, lerp(a[2], b[2], t), PAL.leafDeep, PAL.leaf, 1)
      }
    }
  }
}

// ----------------------------------------------------------------- rotor sails

/** Two Flettner rotors. The turning skin is one instanced cylinder; base and end disc stay put. */
function buildRotorSails(S, M) {
  const R = DECK.rotorSail
  const r = R.diameter / 2
  // Both end discs are as wide as the tighter sail allows: the aft one stands 2.5 m from the deck edge,
  // and nothing but a crane boom may overhang it.
  const disc = Math.min(r + SAIL.disc, ...DECK.rotorSails.map((p) => edgeDistance(p.x, p.z) - 0.08))
  const sails = new THREE.InstancedMesh(new THREE.CylinderGeometry(r, r, R.height, 40, 1, true), M.rotor, DECK.rotorSails.length)
  const m = new THREE.Matrix4()
  DECK.rotorSails.forEach((p, i) => {
    S.cyl(r - 0.05, SAIL.base, p.x, Y, p.z, PAL.hazeDark, 28)
    S.cyl(r + SAIL.ring, 0.22, p.x, Y, p.z, PAL.steelDark, 28) // foundation ring
    S.box(0.9, 1.1, 0.2, p.x, Y + 0.25, p.z - r + 0.1, PAL.steelDark) // access door, inboard
    S.cyl(disc, 0.3, p.x, Y + SAIL.base + R.height, p.z, PAL.white, 40)
    sails.setMatrixAt(i, m.makeTranslation(p.x, Y + SAIL.base + R.height / 2, p.z))
  })
  sails.castShadow = true
  sails.receiveShadow = true
  return sails
}

// ----------------------------------------------------------------- guard rail

/**
 * One side of the rail line: the deck edge pulled `inset` metres inboard, from the stern to the point
 * where it meets the centreline at the bow. sign is +1 for starboard, -1 for port.
 */
function railSide(edge, sign) {
  const xs = new Set(DECK_BREAKS)
  for (let x = G.X_STERN + RAIL.inset; x < G.X_BOW; x += x < 126 ? 1 : 0.1) xs.add(Math.round(x * 100) / 100)
  const raw = [...xs]
    .filter((x) => x >= G.X_STERN + RAIL.inset && x < G.X_BOW)
    .sort((a, b) => a - b)
    .map((x) => [x, sign * edge(x)])
  const inboard = (a, b) => {
    const dx = b[0] - a[0]
    const dz = b[1] - a[1]
    const len = Math.hypot(dx, dz)
    return [(sign * dz) / len, (-sign * dx) / len]
  }
  const out = []
  for (let i = 0; i < raw.length; i++) {
    const n2 = inboard(raw[Math.min(i, raw.length - 2)], raw[Math.min(i, raw.length - 2) + 1])
    const n1 = i > 0 ? inboard(raw[i - 1], raw[i]) : n2
    // Mitre the corner so the offset stays `inset` from both edges that meet here.
    const k = RAIL.inset / Math.max(0.35, 1 + n1[0] * n2[0] + n1[1] * n2[1])
    const pt = [raw[i][0] + (n1[0] + n2[0]) * k, raw[i][1] + (n1[1] + n2[1]) * k]
    if (pt[1] * sign <= 0 && out.length) {
      const prev = out[out.length - 1]
      const t = prev[1] / (prev[1] - pt[1])
      out.push([lerp(prev[0], pt[0], t), 0])
      break
    }
    out.push(pt)
  }
  return out
}

/** Drop the points a straight rail does not need. */
function straighten(pts, tolerance = 0.012) {
  const out = [pts[0]]
  let from = 0
  for (let i = 2; i < pts.length; i++) {
    const [ax, az] = pts[from]
    const [bx, bz] = pts[i]
    const len = Math.hypot(bx - ax, bz - az)
    let bent = false
    for (let j = from + 1; j < i && !bent; j++) {
      bent = Math.abs((pts[j][0] - ax) * (bz - az) - (pts[j][1] - az) * (bx - ax)) / len > tolerance
    }
    if (bent) {
      out.push(pts[i - 1])
      from = i - 1
    }
  }
  out.push(pts[pts.length - 1])
  return out
}

/**
 * Cut a line where it runs inside any of the circles [x, z, radius], and give back the runs that are left.
 * The rail stops against whatever stands in its way and picks up again on the far side.
 */
function cutAround(path, circles) {
  const inside = (x, z) => circles.some(([cx, cz, r]) => Math.hypot(x - cx, z - cz) < r)
  const runs = []
  let run = null
  for (let i = 0; i + 1 < path.length; i++) {
    const [ax, az] = path[i]
    const dx = path[i + 1][0] - ax
    const dz = path[i + 1][1] - az
    // Where this stretch crosses a circle: |a + t d - c| = r.
    const cuts = [0, 1]
    for (const [cx, cz, r] of circles) {
      const A = dx * dx + dz * dz
      const B = 2 * ((ax - cx) * dx + (az - cz) * dz)
      const disc = B * B - 4 * A * ((ax - cx) ** 2 + (az - cz) ** 2 - r * r)
      if (disc <= 0) continue
      for (const sign of [-1, 1]) {
        const t = (-B + sign * Math.sqrt(disc)) / (2 * A)
        if (t > 0 && t < 1) cuts.push(t)
      }
    }
    cuts.sort((p, q) => p - q)
    for (let k = 0; k + 1 < cuts.length; k++) {
      const tm = (cuts[k] + cuts[k + 1]) / 2
      if (inside(ax + dx * tm, az + dz * tm)) {
        run = null
        continue
      }
      if (!run) runs.push((run = [[ax + dx * cuts[k], az + dz * cuts[k]]]))
      run.push([ax + dx * cuts[k + 1], az + dz * cuts[k + 1]])
    }
  }
  return runs
}

/** Points every `spacing` metres (near enough) along a line, both ends included. */
function pointsAlong(path, spacing) {
  const lengths = [0]
  for (let i = 1; i < path.length; i++) lengths.push(lengths[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]))
  const total = lengths[lengths.length - 1]
  const count = Math.max(1, Math.round(total / spacing))
  const out = []
  let seg = 0
  for (let k = 0; k <= count; k++) {
    const d = (total * k) / count
    while (seg < path.length - 2 && lengths[seg + 1] < d) seg++
    const t = (d - lengths[seg]) / (lengths[seg + 1] - lengths[seg])
    out.push([lerp(path[seg][0], path[seg + 1][0], t), lerp(path[seg][1], path[seg + 1][1], t)])
  }
  return out
}

/**
 * The guard rail: starboard quarter, round the bow, port quarter. The transom stays open, as the edge of
 * a helideck does on the approach side. Rails go in the kit; the posts come back as one instanced mesh.
 */
function buildRail(S, M) {
  const line = straighten([...railSide(deckEdgeStarboard, 1), ...railSide(deckEdgePort, -1).reverse().slice(1)])
  // The aft rotor sail stands so close to the edge that its foundation takes the place of the rail there.
  const foundations = DECK.rotorSails.map((p) => [p.x, p.z, DECK.rotorSail.diameter / 2 + SAIL.ring + 0.06])
  const spots = []
  for (const run of cutAround(line, foundations)) {
    for (let i = 0; i + 1 < run.length; i++) {
      const [ax, az] = run[i]
      const [bx, bz] = run[i + 1]
      S.beam([ax, Y + RAIL.height - 0.04, az], [bx, Y + RAIL.height - 0.04, bz], 0.08, 0.08, PAL.white)
      S.beam([ax, Y + RAIL.height * 0.52, az], [bx, Y + RAIL.height * 0.52, bz], 0.05, 0.05, PAL.white)
    }
    spots.push(...pointsAlong(run, RAIL.spacing))
  }
  const post = solidKit()
  post.box(0.08, RAIL.height, 0.08, 0, 0, 0, PAL.white)
  const posts = new THREE.InstancedMesh(post.geometry(), M.paint, spots.length)
  const m = new THREE.Matrix4()
  spots.forEach(([x, z], i) => posts.setMatrixAt(i, m.makeTranslation(x, Y, z)))
  posts.receiveShadow = true
  return posts
}

// ----------------------------------------------------------------- cranes

/**
 * A knuckle-boom crane for loading the supply tender: grey pedestal, yellow column and cab, a main boom
 * up and outboard, a jib folding down from the knuckle, the hook hanging over the water.
 * slew 0 points the boom straight to starboard. Returns the top of the knuckle.
 */
function addCrane(S, F, lamp, cx, cz, slew) {
  const sin = Math.sin(slew)
  const cos = Math.cos(slew)
  // Crane coordinates: r along the boom, y above the deck, t to the side.
  const at = (r, y, t = 0) => [cx + r * sin + t * cos, Y + y, cz + r * cos - t * sin]
  const yaw = slew
  const foot = at(0, 0)
  S.cyl(0.54, 0.14, foot[0], Y, foot[2], PAL.steelDark, 20)
  S.cyl(0.48, 5.0, foot[0], Y, foot[2], PAL.hazeDark, 20)
  S.cyl(0.66, 0.3, foot[0], Y + 5.0, foot[2], PAL.steelDark, 20) // slew ring
  S.box(0.95, 1.9, 0.95, foot[0], Y + 5.3, foot[2], PAL.yellow, PAL.yellow, yaw)
  const cab = at(0.15, 5.4, 1.05)
  S.box(1.1, 1.35, 1.3, cab[0], cab[1], cab[2], PAL.yellow, PAL.yellow, yaw)
  const pane = at(0.5, 5.95, 1.05)
  S.box(1.14, 0.6, 0.66, pane[0], pane[1], pane[2], PAL.bootTop, PAL.bootTop, yaw)

  const pivot = at(0.3, 7.0)
  const knuckle = at(0.3 + 6.5 * Math.cos(48 * DEG), 7.0 + 6.5 * Math.sin(48 * DEG))
  const tipR = 0.3 + 6.5 * Math.cos(48 * DEG) + 4.4 * Math.cos(28 * DEG)
  const tipY = 7.0 + 6.5 * Math.sin(48 * DEG) - 4.4 * Math.sin(28 * DEG)
  const tip = at(tipR, tipY)
  S.beam(pivot, knuckle, 0.5, 0.62, PAL.yellow)
  S.beam(knuckle, tip, 0.4, 0.46, PAL.yellow)
  // Hydraulic rams: column to main boom, main boom to jib.
  const mix = (a, b, t, drop = 0) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t) + drop, lerp(a[2], b[2], t)]
  F.beam(at(0.85, 5.6), mix(pivot, knuckle, 0.48, -0.3), 0.2, 0.2, PAL.steel)
  F.beam(mix(pivot, knuckle, 0.62, 0.45), mix(knuckle, tip, 0.34, 0.36), 0.16, 0.16, PAL.steel)

  // Hook block on its wire, over the water where the tender lies.
  const hookY = tipY - 4.2
  F.beam(at(tipR - 0.1, tipY - 0.2), at(tipR - 0.1, hookY + 0.5), 0.06, 0.06, PAL.rope)
  const block = at(tipR - 0.1, hookY)
  S.box(0.34, 0.5, 0.26, block[0], block[1], block[2], PAL.yellow, PAL.yellow, yaw)
  S.box(0.12, 0.32, 0.12, block[0], block[1] - 0.3, block[2], PAL.rope, PAL.rope, yaw)
  const flood = at(tipR - 0.6, tipY - 0.32)
  lamp.box(0.3, 0.1, 0.3, flood[0], flood[1], flood[2], PAL.ledWarm, PAL.ledWarm, yaw)
  return new THREE.Vector3(knuckle[0], knuckle[1] + 0.4, knuckle[2])
}

// ----------------------------------------------------------------- crates, carts, people

const CRATE_COLOURS = [PAL.orange, PAL.container[0], PAL.sand, PAL.orange, PAL.leafDeep]

/** A block of pallet bins, nx by nz, stacked one to three high. (x, z) is its low corner. */
function addCrates(S, rng, x, z, nx, nz) {
  for (let i = 0; i < nx; i++) {
    for (let j = 0; j < nz; j++) {
      const cx = x + 0.6 + i * 1.32
      const cz = z + 0.5 + j * 1.12
      const high = 1 + Math.floor(rng() * 3)
      for (let k = 0; k < high; k++) {
        S.box(1.2, 0.72, 1.0, cx, Y + 0.12 + k * 0.84, cz, CRATE_COLOURS[Math.floor(rng() * CRATE_COLOURS.length)])
        S.box(1.14, 0.12, 0.94, cx, Y + k * 0.84, cz, PAL.rope) // pallet feet
      }
      // Some bins are open and full.
      if (rng() < 0.6) S.box(1.04, 0.1, 0.84, cx, Y + high * 0.84 - 0.04, cz, rng() < 0.7 ? PAL.leafLight : PAL.red)
    }
  }
}

/** Where the produce waits: by the cranes, at the ends of cross lanes, and on the two open corners of the deck. */
function addAllCrates(S, rng) {
  addCrates(S, rng, 53.0, 8.6, 4, 3) // marshalling yard forward of the island
  addCrates(S, rng, 15.2, -21.0, 3, 3) // tip of the angled deck
  // At the outboard ends of cross lanes, to one side and clear of the greenhouse doors.
  addCrates(S, rng, -60.35, 13.75, 1, 2)
  addCrates(S, rng, -84.35, 13.75, 1, 2)
  addCrates(S, rng, 83.65, 13.6, 1, 2)
  addCrates(S, rng, -36.35, -22.3, 1, 2)
}

/** A flatbed electric cart with three crates, 2.7 m long and just over 1 m wide. It drives toward +x. */
function buildCarts(M) {
  const S = solidKit()
  for (const x of [-0.85, 0.85]) for (const z of [-0.41, 0.41]) S.roll(0.22, 0.14, x, 0.22, z, PAL.rope)
  S.box(2.6, 0.26, 0.98, 0, 0.26, 0, PAL.white)
  S.box(2.66, 0.1, 1.04, 0, 0.3, 0, PAL.leaf) // bumper strip
  S.box(0.5, 0.55, 0.9, 1.02, 0.52, 0, PAL.leaf) // battery and sensor pod
  S.box(0.14, 0.12, 0.14, 1.02, 1.07, 0, PAL.orange) // beacon
  const loads = [PAL.orange, PAL.container[0], PAL.orange]
  loads.forEach((colour, i) => {
    S.box(0.58, 0.46, 0.8, -0.95 + i * 0.64, 0.52, 0, colour)
    S.box(0.48, 0.08, 0.7, -0.95 + i * 0.64, 0.94, 0, i === 1 ? PAL.red : PAL.leafLight)
  })
  const carts = new THREE.InstancedMesh(S.geometry(), M.paint, CARTS.count)
  carts.frustumCulled = false // they move: the bounds taken at the first frame would go stale
  carts.receiveShadow = true
  return carts
}

/** Where a cart is after s metres round the lane: out along the starboard half, back along the port half. */
function cartPose(s, out) {
  const { xa, xb, off } = CARTS
  const straight = xb - xa
  const turn = Math.PI * off
  const loop = 2 * (straight + turn)
  s = ((s % loop) + loop) % loop
  if (s < straight) return out.set(xa + s, off, 0)
  s -= straight
  if (s < turn) return out.set(xb + off * Math.sin(s / off), off * Math.cos(s / off), s / off)
  s -= turn
  if (s < straight) return out.set(xb - s, -off, Math.PI)
  s -= straight
  return out.set(xa - off * Math.sin(s / off), -off * Math.cos(s / off), Math.PI + s / off)
}

// Muted workwear: slate, grey, sand, blue and grower's green. Riggers and deck crew wear orange.
const WORKWEAR = [PAL.steelDark, PAL.hazeDark, PAL.sand, PAL.container[0], PAL.leafDeep]

/** About forty people where the work is. Each spot is [x, z] or [x, z, colour]. */
function peopleSpots(doors, rng) {
  const spots = []
  // Nobody stands inside somebody else.
  const add = (x, z, colour) => {
    if (spots.every((s) => Math.hypot(s[0] - x, s[1] - z) > 0.8)) spots.push([x, z, colour])
  }
  const lanes = []
  for (let c = 0; c <= DECK.plots.count; c++) lanes.push(DECK.plots.xStart + c * DECK.plots.pitch - 1.25)

  // Walking the service lane, half-way between two portal frames (and not at x = 1, where the carts cross).
  for (const [x, side] of [[-95, 1], [-71, -1], [-47, 1], [-23, -1], [7, 1], [25, -1], [49, 1], [73, -1]]) add(x, side * WALKER_Z)
  // On the cross lanes: [lane, z].
  const crossing = [[1, -7.2], [1, 9.6], [2, -15.5], [3, -5.1], [3, -14.6], [4, -9.4]]
  crossing.push([5, -20.2], [5, 4.3], [6, -8.8], [7, 6.4], [7, -12.1], [8, 8.9])
  for (const [lane, z] of crossing) add(lanes[lane] + (rng() - 0.5) * 0.9, z + (rng() - 0.5))
  // At greenhouse doors, only on plots that keep their greenhouse at the default split.
  const kept = doors.filter((d) => d.rank >= 8)
  for (let i = 5; i < kept.length; i += 12) add(kept[i].x, kept[i].z + 0.5)
  // In the grove: on the walk, at its entrance, and one at the rail right forward.
  for (const [x, z] of [[118.4, 0.4], [119.0, -0.35], [122.6, 0.2], [112.9, -4.2], [113.3, 5.6], [132.6, 0.6]]) add(x, z)
  // A rigger in orange and a hand at each crane; deck crew by the windsock.
  for (const c of CRANES) {
    add(c.x - 1.5, 16.05, PAL.orange)
    add(c.x + 1.4, 16.0)
  }
  add(SOCK.x - 1.3, SOCK.z - 1.2, PAL.orange)
  add(SOCK.x - 0.4, SOCK.z - 2.1)
  // Checking loads in the two yards.
  add(52.2, 10.4)
  add(55.6, 13.0, PAL.orange)
  add(19.8, -19.6)
  add(17.2, -16.6, PAL.orange)
  return spots
}

/** One figure, 1.75 m tall, facing +x: dark legs, a torso in the colour of its instance, a paler head. */
function figureGeometry() {
  const S = solidKit()
  const m = new THREE.Matrix4()
  const shade = (v) => new THREE.Color(v, v, v)
  const leg = new THREE.CylinderGeometry(0.075, 0.065, 0.86, 6)
  for (const z of [-0.095, 0.095]) S.add(leg, m.makeTranslation(0, 0.43, z), shade(0.38))
  // Shoulders are wider than the chest is deep.
  S.add(new THREE.CapsuleGeometry(0.2, 0.28, 2, 8), m.makeScale(0.68, 1, 1).setPosition(0, 1.14, 0), shade(1))
  S.add(new THREE.SphereGeometry(0.12, 8, 5), m.makeTranslation(0, 1.61, 0), shade(1.3))
  return S.geometry()
}

function buildPeople(M, doors, rng) {
  const spots = peopleSpots(doors, rng)
  const people = new THREE.InstancedMesh(figureGeometry(), M.paint, spots.length)
  const m = new THREE.Matrix4()
  const at = new THREE.Vector3()
  const turn = new THREE.Quaternion()
  const size = new THREE.Vector3()
  const colour = new THREE.Color()
  spots.forEach(([x, z, c], i) => {
    turn.setFromAxisAngle(AXIS_Y, rng() * Math.PI * 2)
    people.setMatrixAt(i, m.compose(at.set(x, Y, z), turn, size.setScalar(0.94 + rng() * 0.1)))
    people.setColorAt(i, colour.set(c ?? WORKWEAR[Math.floor(rng() * WORKWEAR.length)]))
  })
  people.castShadow = true // they stand still, so their shadows only cost when the map is redrawn
  people.receiveShadow = true
  return people
}

// ----------------------------------------------------------------- helipad kit

/** Windsock mast, plus a ring of green lights just outside the painted circle (nothing stands on the pad). */
function addHelipadKit(F, pad) {
  F.cyl(0.07, SOCK.mast, SOCK.x, Y, SOCK.z, PAL.white, 8)
  F.cyl(0.2, 0.1, SOCK.x, Y, SOCK.z, PAL.steelDark, 8)
  const H = DECK.helipad
  for (let k = 0; k < 12; k++) {
    const a = ((k + 0.5) / 12) * Math.PI * 2
    pad.cyl(0.2, 0.1, H.x + Math.cos(a) * (H.r + 0.9), Y, H.z + Math.sin(a) * (H.r + 0.9), PAL.leafLight, 8)
  }
}

/** The sock itself: five bands, mouth at the mast top, tail along +x until update() turns it downwind. */
function buildWindsock(M) {
  const S = solidKit()
  const m = new THREE.Matrix4()
  const turn = new THREE.Matrix4().makeRotationZ(-Math.PI / 2)
  const bands = 5
  const len = 2.5 / bands
  for (let k = 0; k < bands; k++) {
    const r0 = lerp(0.45, 0.2, k / bands)
    const r1 = lerp(0.45, 0.2, (k + 1) / bands)
    const geo = new THREE.CylinderGeometry(r1, r0, len, 10, 1, true)
    S.add(geo, m.makeTranslation((k + 0.5) * len, 0, 0).multiply(turn), k % 2 ? PAL.white : PAL.orange)
  }
  const sock = mesh(S.geometry(), M.sock, { receive: false })
  sock.position.set(SOCK.x, Y + SOCK.mast - 0.45, SOCK.z)
  return sock
}

// ----------------------------------------------------------------- assembly

/**
 * Build everything on the flight deck. Returns { group, update(state, dt), anchors }.
 * Every material here is cut by the cutaway plane, so the port half goes when the hull is opened.
 */
export function buildDeck(stage) {
  const { mats, renderer } = stage
  const group = new THREE.Group()
  group.name = 'deck'
  const M = deckMaterials(mats, renderer.capabilities.getMaxAnisotropy())
  const rng = seeded(273)

  // Static parts: `solid` casts shadows, `fine` is too slim to (rails, portal frames), the last two glow.
  const solid = solidKit()
  const fine = solidKit()
  const lamp = solidKit()
  const pad = solidKit()

  const plots = buildPlots(M, rng)
  const spine = addSpine(fine, lamp)
  addGrove(solid, lamp, rng)
  const sails = buildRotorSails(solid, M)
  const posts = buildRail(fine, M)
  const craneTops = CRANES.map((c) => addCrane(solid, fine, lamp, c.x, c.z, c.slew))
  addAllCrates(solid, rng)
  addHelipadKit(fine, pad)
  const sock = buildWindsock(M)
  const carts = buildCarts(M)
  const people = buildPeople(M, plots.doors, rng)

  group.add(
    ...plots.meshes,
    mesh(spine.roof, M.panel, { cast: true }),
    mesh(solid.geometry(), M.paint, { cast: true }),
    mesh(fine.geometry(), M.paint),
    mesh(lamp.geometry(), M.lamp, { receive: false }),
    mesh(pad.geometry(), M.padLight, { receive: false }),
    sails,
    posts,
    sock,
    carts,
    people
  )

  let solarShown = -1
  let theme = ''
  let lastT = 0
  let cartClock = 0 // seconds the carts have been driving
  let glazed = false // see-through solar glass on the greenhouses: a darker, bluer pane
  let sailClock = 0 // seconds the sails have been turning
  const pose = new THREE.Vector3()
  const dummy = new THREE.Object3D()
  const cartLoop = 2 * (CARTS.xb - CARTS.xa + Math.PI * CARTS.off)

  function update(state) {
    const n = solarCount(state.solarShare)
    if (n !== solarShown) {
      solarShown = n
      plots.show(n)
      stage.invalidateShadows()
    }

    if (Boolean(state.clearRoof) !== glazed) {
      glazed = Boolean(state.clearRoof)
      M.glass.color.setHex(glazed ? 0x7d9fbd : PAL.glass)
      M.glass.opacity = glazed ? 0.55 : 0.3
    }

    // Seen from under the surface the glazing would draw over the underside of the sea.
    if (M.glass.visible === state.underwater) M.glass.visible = !state.underwater

    if (state.theme !== theme) {
      theme = state.theme
      const dusk = theme === 'dark' ? 1 : 0
      M.house.emissiveIntensity = 0.42 * dusk
      M.glass.emissiveIntensity = 0.55 * dusk
    }

    // The carts and the sails run on their own clocks, fed by state.t, so they coast to a stop (or spin
    // up) as the ship gets under way instead of jumping. With time frozen both are simply t times the mode.
    const step = Math.max(0, state.t - lastT)
    lastT = state.t
    cartClock += step * (1 - state.transitK)
    sailClock += step * state.transitK

    for (let i = 0; i < CARTS.count; i++) {
      cartPose(cartClock * CARTS.speed + (i + 0.37 * (i % 2)) * (cartLoop / CARTS.count), pose)
      dummy.position.set(pose.x, Y, pose.y)
      dummy.rotation.y = pose.z
      dummy.updateMatrix()
      carts.setMatrixAt(i, dummy.matrix)
    }
    carts.instanceMatrix.needsUpdate = true

    // A turning cylinder looks the same as its skin sliding round it.
    M.rotorTex.offset.x = ((sailClock * SAIL.spin) / (Math.PI * 2)) % 1

    // The windsock: a light breeze on the starboard bow at the mooring (so the sock streams inboard, never
    // over the side), straight aft and stiff when under way.
    const calm = 1 - state.transitK
    sock.rotation.y = Math.PI - 0.6 * calm + (0.14 * Math.sin(state.t * 1.7) + 0.05 * Math.sin(state.t * 3.3)) * (0.4 + 0.6 * calm)
    sock.rotation.z = -(0.07 + 0.2 * calm + 0.04 * Math.sin(state.t * 2.3))
  }

  const P6 = plots.plots.find((p) => p.id === 'P6')
  const S5 = plots.plots.find((p) => p.id === 'S5')
  const fwdSail = DECK.rotorSails.reduce((a, b) => (b.x > a.x ? b : a))
  const anchors = {
    greenhouse: new THREE.Vector3((P6.x0 + P6.x1) / 2, Y + HOUSE.eave + 1.3, (P6.z0 + P6.z1) / 2),
    solar: new THREE.Vector3((S5.x0 + S5.x1) / 2, Y + 3.5, (S5.z0 + S5.z1) / 2),
    spine: new THREE.Vector3(40, spine.top, 0),
    grove: new THREE.Vector3((DECK.grove.x0 + DECK.grove.x1) / 2, Y + 6.5, 0),
    rotorSail: new THREE.Vector3(fwdSail.x, Y + SAIL.base + DECK.rotorSail.height + 0.3, fwdSail.z),
    crane: craneTops[0],
    cart: new THREE.Vector3(-30, Y + 2.2, 0),
  }

  return { group, update, anchors }
}
