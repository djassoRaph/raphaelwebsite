// The ship itself: hull shell, flight-deck slab with its painted markings, and the island.
import * as THREE from 'three'
import {
  G,
  halfBreadthWL,
  hullStations,
  keelY,
  hullHalfBreadth,
  deckOutline,
  deckEdgePort,
  deckEdgeStarboard,
} from './shipgeom.js'
import { DECK, deckPlots } from './layout.js'
import { PAL, canvasTexture, hex } from './mats.js'

const NY = 30 // points from keel to deck edge on each half section

function shellGeometry(side) {
  const xs = hullStations()
  const nx = xs.length
  const pos = new Float32Array(nx * NY * 3)
  const uv = new Float32Array(nx * NY * 2)
  for (let i = 0; i < nx; i++) {
    const x = xs[i]
    const bottom = Math.min(keelY(x), G.Y_TOP)
    const span = G.Y_TOP - bottom
    for (let j = 0; j < NY; j++) {
      const f = Math.pow(j / (NY - 1), 1.55)
      const y = bottom + span * f
      const k = (i * NY + j) * 3
      pos[k] = x
      pos[k + 1] = y
      pos[k + 2] = side * hullHalfBreadth(x, y, side)
      uv[(i * NY + j) * 2] = (x - G.X_STERN) / G.LOA
      uv[(i * NY + j) * 2 + 1] = (y - G.Y_KEEL) / (G.Y_TOP - G.Y_KEEL)
    }
  }
  const idx = []
  for (let i = 0; i < nx - 1; i++) {
    for (let j = 0; j < NY - 1; j++) {
      const a = i * NY + j
      const b = (i + 1) * NY + j
      const c = a + 1
      const d = b + 1
      if (side > 0) idx.push(a, b, c, b, d, c)
      else idx.push(a, c, b, b, c, d)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}

function transomGeometry() {
  const x = G.X_STERN
  const bottom = keelY(x)
  const pts = []
  const n = 14
  for (let j = 0; j <= n; j++) {
    const y = bottom + ((G.Y_TOP - bottom) * j) / n
    pts.push([y, hullHalfBreadth(x, y, 1)])
  }
  for (let j = n; j >= 0; j--) {
    const y = bottom + ((G.Y_TOP - bottom) * j) / n
    pts.push([y, -hullHalfBreadth(x, y, -1)])
  }
  const pos = []
  const idx = []
  pos.push(x, G.Y_TOP, 0)
  for (const [y, z] of pts) pos.push(x, y, z)
  for (let i = 1; i < pts.length; i++) idx.push(0, i + 1, i)
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}

// Paint the shell by height: antifouling red below the water, a black boot-top, haze grey above,
// one green cheat line under the deck edge. The inside face gets its own pale colour for the cutaway.
function paintHull(material) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uAnti = { value: new THREE.Color(PAL.antifoul) }
    shader.uniforms.uBoot = { value: new THREE.Color(PAL.bootTop) }
    shader.uniforms.uInner = { value: new THREE.Color(PAL.inner) }
    shader.uniforms.uStripe = { value: new THREE.Color(PAL.leaf) }
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vHullPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvHullPos = (modelMatrix * vec4(transformed, 1.0)).xyz;')
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying vec3 vHullPos;\nuniform vec3 uAnti;\nuniform vec3 uBoot;\nuniform vec3 uInner;\nuniform vec3 uStripe;'
      )
      .replace(
        '#include <color_fragment>',
        /* glsl */ `#include <color_fragment>
        {
          float y = vHullPos.y;
          vec3 c = diffuseColor.rgb;
          c = mix(c, uStripe, smoothstep(11.55, 11.6, y) * (1.0 - smoothstep(12.15, 12.2, y)));
          c = mix(uBoot, c, smoothstep(1.0, 1.05, y));
          c = mix(uAnti, c, smoothstep(0.1, 0.15, y));
          if (!gl_FrontFacing) c = uInner;
          diffuseColor.rgb = c;
        }`
      )
  }
  material.customProgramCacheKey = () => 'hull-paint'
  return material
}

// ----------------------------------------------------------------- flight deck

const TEX_Z0 = -30
const TEX_Z1 = 23
const TEX_W = 4096
const TEX_H = Math.round((TEX_W * (TEX_Z1 - TEX_Z0)) / G.LOA)

function paintDeck(ctx, w, h) {
  const s = w / G.LOA // pixels per metre
  const X = (x) => (x - G.X_STERN) * s
  const Z = (z) => (z - TEX_Z0) * s

  ctx.fillStyle = hex(PAL.deck)
  ctx.fillRect(0, 0, w, h)
  // Non-skid coating: fine speckle, plus a few long wear streaks along the old runway.
  for (let i = 0; i < 26000; i++) {
    const v = Math.random()
    ctx.fillStyle = v > 0.5 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.06)'
    ctx.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 3, 1 + Math.random() * 2)
  }

  // Ghost of the old flight-deck markings: the angled runway and its landing spots.
  const ax = [-128, -3]
  const bx = [26, -15.5]
  const ang = Math.atan2(bx[1] - ax[1], bx[0] - ax[0])
  ctx.save()
  ctx.translate(X(ax[0]), Z(ax[1]))
  ctx.rotate(ang)
  const runLen = Math.hypot(bx[0] - ax[0], bx[1] - ax[1]) * s
  ctx.strokeStyle = 'rgba(240,240,235,0.20)'
  ctx.lineWidth = 0.55 * s
  for (const off of [-9.5, 9.5]) {
    ctx.beginPath()
    ctx.moveTo(0, off * s)
    ctx.lineTo(runLen, off * s)
    ctx.stroke()
  }
  ctx.setLineDash([6 * s, 5 * s])
  ctx.beginPath()
  ctx.moveTo(0, 0)
  ctx.lineTo(runLen, 0)
  ctx.stroke()
  ctx.setLineDash([])
  ctx.font = `700 ${Math.round(6 * s)}px "Big Shoulders Display", "Arial Narrow", sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  for (let i = 0; i < 5; i++) {
    const cx = runLen * (0.16 + i * 0.18)
    ctx.strokeStyle = 'rgba(240,240,235,0.17)'
    ctx.lineWidth = 0.45 * s
    ctx.beginPath()
    ctx.arc(cx, 0, 6.5 * s, 0, Math.PI * 2)
    ctx.stroke()
    ctx.fillStyle = 'rgba(240,240,235,0.15)'
    ctx.fillText(String(i + 1), cx, 0.4 * s)
  }
  ctx.restore()

  // New lanes for the farm: the fore-and-aft service lane and the cross lanes between plots.
  ctx.fillStyle = hex(PAL.deckLane)
  ctx.fillRect(X(-112), Z(DECK.lane.z0), X(112) - X(-112), (DECK.lane.z1 - DECK.lane.z0) * s)
  const P = DECK.plots
  for (let col = 0; col <= P.count; col++) {
    const x0 = P.xStart + col * P.pitch - (P.pitch - P.length)
    ctx.fillRect(X(x0), Z(-28.5), (P.pitch - P.length) * s, (21 + 28.5) * s)
  }
  ctx.strokeStyle = hex(PAL.yellow)
  ctx.lineWidth = 0.3 * s
  ctx.setLineDash([3 * s, 3 * s])
  ctx.beginPath()
  ctx.moveTo(X(-110), Z(0))
  ctx.lineTo(X(112), Z(0))
  ctx.stroke()
  ctx.setLineDash([])

  // Plot outlines and their numbers.
  ctx.font = `700 ${Math.round(2.1 * s)}px "Big Shoulders Display", "Arial Narrow", sans-serif`
  ctx.textAlign = 'left'
  ctx.textBaseline = 'top'
  for (const p of deckPlots()) {
    ctx.strokeStyle = 'rgba(243,245,242,0.55)'
    ctx.lineWidth = 0.22 * s
    ctx.strokeRect(X(p.x0), Z(p.z0), (p.x1 - p.x0) * s, (p.z1 - p.z0) * s)
    ctx.fillStyle = 'rgba(243,245,242,0.6)'
    ctx.fillText(p.id, X(p.x0) + 0.6 * s, Z(p.z0) + 0.4 * s)
  }

  // Helipad at the stern, kept for medical flights and drone deliveries.
  ctx.strokeStyle = hex(PAL.yellow)
  ctx.lineWidth = 0.6 * s
  ctx.beginPath()
  ctx.arc(X(DECK.helipad.x), Z(DECK.helipad.z), DECK.helipad.r * s, 0, Math.PI * 2)
  ctx.stroke()
  ctx.fillStyle = hex(PAL.white)
  ctx.font = `700 ${Math.round(10 * s)}px "Big Shoulders Display", "Arial Narrow", sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.save()
  ctx.translate(X(DECK.helipad.x), Z(DECK.helipad.z))
  ctx.rotate(-Math.PI / 2)
  ctx.fillText('H', 0, 0.6 * s)
  ctx.restore()

  // Timber decking under the bow grove.
  for (let x = DECK.grove.x0; x < DECK.grove.x1; x += 0.6) {
    const half = Math.min(deckEdgePort(x), deckEdgeStarboard(x)) - 1.6
    if (half <= 0.5) continue
    ctx.fillStyle = Math.round(x / 0.6) % 2 ? '#8a6d4b' : '#967853'
    ctx.fillRect(X(x), Z(-half), 0.6 * s + 1, 2 * half * s)
  }

  // Deck-edge safety line, one metre inboard all the way round.
  ctx.strokeStyle = hex(PAL.yellow)
  ctx.lineWidth = 0.32 * s
  ctx.lineJoin = 'round'
  ctx.beginPath()
  let first = true
  for (let x = G.X_STERN + 1; x <= G.X_BOW - 2; x += 1) {
    const z = deckEdgeStarboard(x) - 1
    if (z < 0.6) continue
    if (first) ctx.moveTo(X(x), Z(z))
    else ctx.lineTo(X(x), Z(z))
    first = false
  }
  for (let x = G.X_BOW - 2; x >= G.X_STERN + 1; x -= 1) {
    const z = -(deckEdgePort(x) - 1)
    if (z > -0.6) continue
    ctx.lineTo(X(x), Z(z))
  }
  ctx.closePath()
  ctx.stroke()
}

function deckGeometries() {
  const outline = deckOutline(2)
  const contour = outline.map(([x, z]) => new THREE.Vector2(x, z))
  const tris = THREE.ShapeUtils.triangulateShape(contour, [])
  const pos = []
  const uv = []
  for (const [x, z] of outline) {
    pos.push(x, G.Y_DECK, z)
    uv.push((x - G.X_STERN) / G.LOA, 1 - (z - TEX_Z0) / (TEX_Z1 - TEX_Z0))
  }
  const idx = []
  for (const [a, b, c] of tris) {
    const ux = outline[b][0] - outline[a][0]
    const uz = outline[b][1] - outline[a][1]
    const vx = outline[c][0] - outline[a][0]
    const vz = outline[c][1] - outline[a][1]
    // y component of (u x v): keep the triangle facing up
    if (uz * vx - ux * vz >= 0) idx.push(a, b, c)
    else idx.push(a, c, b)
  }
  const top = new THREE.BufferGeometry()
  top.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  top.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  top.setIndex(idx)
  top.computeVertexNormals()

  // Edge of the slab
  const epos = []
  const eidx = []
  const n = outline.length
  for (let i = 0; i < n; i++) {
    const [x, z] = outline[i]
    epos.push(x, G.Y_DECK, z, x, G.Y_TOP, z)
  }
  for (let i = 0; i < n; i++) {
    const a = i * 2
    const b = ((i + 1) % n) * 2
    eidx.push(a, a + 1, b, b, a + 1, b + 1)
  }
  const edge = new THREE.BufferGeometry()
  edge.setAttribute('position', new THREE.Float32BufferAttribute(epos, 3))
  edge.setIndex(eidx)
  edge.computeVertexNormals()
  return { top, edge }
}

// ----------------------------------------------------------------- island

function box(w, h, d, material, x, y, z) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material)
  m.position.set(x, y + h / 2, z)
  m.castShadow = true
  m.receiveShadow = true
  return m
}

function buildIsland(mats) {
  const g = new THREE.Group()
  g.name = 'island'
  const I = DECK.island
  const grey = mats.env('haze', { color: PAL.haze })
  const light = mats.env('hazeLight', { color: PAL.hazeLight })
  const dark = mats.env('hazeDark', { color: PAL.hazeDark })
  const glass = mats.glow('bridgeGlass', 0x9fd8ff, 0.35, { color: 0x10202c, roughness: 0.25 })
  const y0 = G.Y_DECK
  const zc = (I.z0 + I.z1) / 2

  // Three stepped tiers
  g.add(box(70, 6.4, 11.4, grey, 5, y0, zc + 0.2))
  g.add(box(52, 5.4, 9.6, light, 4, y0 + 6.4, zc + 0.3))
  g.add(box(24, 4.2, 10.4, grey, 16, y0 + 11.8, zc + 0.2)) // bridge
  g.add(box(24.6, 1.5, 10.9, glass, 16, y0 + 13.6, zc + 0.2)) // bridge windows
  g.add(box(12, 5.2, 7, grey, -10, y0 + 11.8, zc - 1.2)) // farm control tower, where flying control used to sit
  g.add(box(12.5, 1.7, 7.5, glass, -10, y0 + 14.4, zc - 1.2))
  g.add(box(26, 0.5, 11.6, dark, 16, y0 + 16, zc + 0.2)) // bridge roof

  // The funnel, now the exhaust stack for the hangar's warm air
  const stack = new THREE.Mesh(new THREE.CylinderGeometry(3.1, 4.2, 10, 20), grey)
  stack.scale.set(1.5, 1, 1)
  stack.position.set(-18, y0 + 11.8 + 5, zc + 1.2)
  stack.rotation.z = 0.12
  stack.castShadow = true
  g.add(stack)
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(3.25, 3.25, 1.4, 20), mats.env('bootTop', { color: PAL.bootTop }))
  cap.scale.set(1.5, 1, 1)
  cap.position.set(-18.6, y0 + 11.8 + 10.4, zc + 1.2)
  cap.rotation.z = 0.12
  g.add(cap)
  const band = new THREE.Mesh(new THREE.CylinderGeometry(3.42, 3.6, 1.6, 20), mats.env('leafPaint', { color: PAL.leaf }))
  band.scale.set(1.5, 1, 1)
  band.position.set(-18.4, y0 + 11.8 + 8.2, zc + 1.2)
  band.rotation.z = 0.12
  g.add(band)

  // Mast with a yard, a slowly turning radar bar and two domes
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 1.0, 22, 10), dark)
  mast.position.set(12, y0 + 16 + 11, zc)
  mast.castShadow = true
  g.add(mast)
  g.add(box(0.6, 0.6, 15, dark, 12, y0 + 31, zc))
  g.add(box(3.2, 0.5, 3.2, dark, 12, y0 + 26, zc))
  const radar = box(7, 1.1, 0.5, light, 0, 0, 0)
  radar.position.set(12, y0 + 38.6, zc)
  radar.name = 'radar'
  g.add(radar)
  for (const [x, z] of [
    [22, zc + 3],
    [-1, zc - 2.5],
  ]) {
    const dome = new THREE.Mesh(new THREE.SphereGeometry(1.9, 18, 12), mats.env('dome', { color: PAL.white, roughness: 0.5 }))
    dome.position.set(x, y0 + 17.6, z)
    dome.castShadow = true
    g.add(dome)
  }

  // Window rows: thin dark bands on the long faces
  for (const [yy, len, cx, depth] of [
    [y0 + 3.6, 62, 5, 11.4],
    [y0 + 8.9, 46, 4, 9.6],
  ]) {
    g.add(box(len, 0.7, depth + 0.16, glass, cx, yy, zc + (depth === 11.4 ? 0.2 : 0.3)))
  }

  // The ship's number on both long faces of the island
  const numTex = canvasTexture(512, 256, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h)
    ctx.fillStyle = hex(PAL.white)
    ctx.font = `800 ${Math.round(h * 0.96)}px "Big Shoulders Display", "Arial Narrow", sans-serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText('01', w / 2, h * 0.56)
  })
  const numMat = mats.clip(new THREE.MeshStandardMaterial({ map: numTex, transparent: true, roughness: 0.8, alphaTest: 0.04 }))
  for (const s of [-1, 1]) {
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(10, 5), numMat)
    plate.position.set(31, y0 + 3.3, zc + 0.2 + s * 5.76)
    plate.rotation.y = s > 0 ? 0 : Math.PI
    g.add(plate)
  }

  // A living wall on the port face of the lower tier, toward the deck
  const leafA = mats.env('leaf', { color: PAL.leaf })
  const leafB = mats.env('leafDeep', { color: PAL.leafDeep })
  for (let i = 0; i < 19; i++) {
    const x = -27 + i * 2.9
    g.add(box(2.4, 3.9, 0.5, i % 3 === 1 ? leafA : leafB, x, y0 + 1.2, zc + 0.2 - 5.9))
  }

  // Signal flags on a halyard from the yard down to the stack
  const flagCols = [PAL.yellow, 0x2f6fb5, PAL.red, PAL.white, PAL.leaf, PAL.yellow, 0x2f6fb5]
  flagCols.forEach((col, i) => {
    const k = (i + 1) / (flagCols.length + 1)
    const f = new THREE.Mesh(
      new THREE.PlaneGeometry(1.5, 1.1),
      mats.clip(new THREE.MeshStandardMaterial({ color: col, side: THREE.DoubleSide, roughness: 0.9 }))
    )
    f.position.set(THREE.MathUtils.lerp(12, -16, k), THREE.MathUtils.lerp(y0 + 31, y0 + 23, k) - 0.55, THREE.MathUtils.lerp(zc, zc + 1.2, k))
    f.name = 'flag'
    g.add(f)
  })

  return g
}

// ----------------------------------------------------------------- assembly

/**
 * Build the ship. Returns { group, update(state, dt), anchors }.
 * Everything here uses "env" materials, so the cutaway plane opens it up.
 */
export function buildHull(stage) {
  const { mats } = stage
  const group = new THREE.Group()
  group.name = 'hull'

  const shellMat = paintHull(mats.env('shell', { color: PAL.haze, side: THREE.DoubleSide, roughness: 0.78 }))
  for (const side of [1, -1]) {
    const m = new THREE.Mesh(shellGeometry(side), shellMat)
    m.castShadow = true
    m.receiveShadow = true
    m.name = side > 0 ? 'shell-starboard' : 'shell-port'
    group.add(m)
  }
  const transom = new THREE.Mesh(transomGeometry(), shellMat)
  transom.castShadow = true
  group.add(transom)

  const { top, edge } = deckGeometries()
  const deckTex = canvasTexture(TEX_W, TEX_H, paintDeck, { anisotropy: stage.renderer.capabilities.getMaxAnisotropy() })
  const deckMat = mats.env('deckTop', { map: deckTex, roughness: 0.92, side: THREE.DoubleSide })
  const deckTop = new THREE.Mesh(top, deckMat)
  deckTop.receiveShadow = true
  deckTop.castShadow = true
  deckTop.name = 'flight-deck'
  group.add(deckTop)
  const deckEdge = new THREE.Mesh(edge, mats.env('deckEdge', { color: PAL.hazeDark, side: THREE.DoubleSide }))
  deckEdge.castShadow = true
  group.add(deckEdge)

  // Fonts load after the first paint: redraw the deck numbers once the stencil face is in.
  if (document.fonts?.ready) {
    document.fonts.ready.then(() => {
      const ctx = deckTex.image.getContext('2d')
      paintDeck(ctx, TEX_W, TEX_H)
      deckTex.needsUpdate = true
    })
  }

  // Keeps the sea out of the opened hull: an unseen sheet at the waterline, drawn just before the sea,
  // so the cutaway shows the decks below the waterline dry.
  const wl = []
  for (let x = G.X_STERN + 4.6; x <= G.X_STEM_WL - 0.8; x += 2) wl.push(new THREE.Vector2(x, Math.max(halfBreadthWL(x) - 0.25, 0.05)))
  const dry = new THREE.Shape([...wl, ...wl.map((p) => new THREE.Vector2(p.x, -p.y)).reverse()])
  const dryMesh = new THREE.Mesh(
    new THREE.ShapeGeometry(dry).rotateX(Math.PI / 2),
    new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: true, transparent: true, side: THREE.DoubleSide })
  )
  dryMesh.position.y = 0.04
  dryMesh.renderOrder = 4
  dryMesh.name = 'dry-waterplane'
  group.add(dryMesh)

  const island = buildIsland(mats)
  group.add(island)
  const radar = island.getObjectByName('radar')

  function update(state) {
    if (radar) radar.rotation.y = state.t * 0.9
  }

  const anchors = {
    island: new THREE.Vector3(16, G.Y_DECK + 20, (DECK.island.z0 + DECK.island.z1) / 2),
    bow: new THREE.Vector3(128, G.Y_DECK + 1, 0),
    stern: new THREE.Vector3(-134, G.Y_DECK, 0),
    helipad: new THREE.Vector3(DECK.helipad.x, G.Y_DECK + 0.5, DECK.helipad.z),
  }

  return { group, update, anchors }
}
