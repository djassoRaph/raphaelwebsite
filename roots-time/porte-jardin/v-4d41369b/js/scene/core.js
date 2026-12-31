// The stage: renderer, camera, sky, sea, light, the shared state every scene module reads,
// camera moves between named views, and the render loop.
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { createMats } from './mats.js'
import { G } from './shipgeom.js'

const SKY_GLSL = /* glsl */ `
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uBelow;
uniform vec3 uSunColor;
uniform vec3 uSunDir;
uniform float uGlow;
vec3 skyColor(vec3 d) {
  float h = d.y;
  vec3 c = mix(uHorizon, uZenith, pow(clamp(h, 0.0, 1.0), 0.5));
  c = mix(c, uBelow, smoothstep(0.0, -0.3, h));
  float s = max(dot(d, uSunDir), 0.0);
  c += uSunColor * (pow(s, 420.0) * 1.6 + pow(s, 10.0) * 0.16);
  c += uSunColor * uGlow * pow(s, 2.5) * pow(1.0 - clamp(abs(h), 0.0, 1.0), 6.0);
  return c;
}
`

// Looks for the two page themes. Colours are sRGB hex.
const LOOKS = {
  light: {
    zenith: 0x3d83c6,
    horizon: 0xcfe5f0,
    below: 0x0a3347,
    sun: 0xfff1d6,
    sunDir: [0.34, 0.74, -0.58],
    afterglow: 0,
    deep: 0x0d4a63,
    shallow: 0x1c7d95,
    seaOpacity: 0.8,
    hemiSky: 0xd6e9f7,
    hemiGround: 0x52727f,
    hemi: 1.25,
    sunLight: 0xfff3dd,
    sunPower: 3.3,
    glow: 1.0,
    exposure: 1.0,
    underFog: 0x0c4a5c,
    seaFog: 0xcfe5f0,
  },
  dark: {
    zenith: 0x070f22,
    horizon: 0x35486b,
    below: 0x040b14,
    sun: 0xff9a5c,
    sunDir: [0.62, 0.1, -0.78],
    afterglow: 0.55,
    deep: 0x041420,
    shallow: 0x0d2c3f,
    seaOpacity: 0.86,
    hemiSky: 0x5b74a8,
    hemiGround: 0x16222e,
    hemi: 1.05,
    sunLight: 0xffc9a4,
    sunPower: 0.85,
    glow: 2.6,
    exposure: 1.1,
    underFog: 0x04202e,
    seaFog: 0x35486b,
  },
}

/** Named camera views. az: degrees round the ship (0 = dead ahead, negative = port side), el: degrees above the horizon. */
export const VIEWS = {
  ship: { target: [2, 9, 0], az: -52, el: 13.5, dist: 395 },
  deck: { target: [0, 14, -4], az: -72, el: 40, dist: 345 },
  inside: { target: [-4, 3, 0], az: -78, el: 17, dist: 372 },
  under: { target: [40, -13, 0], az: -40, el: -3.7, dist: 318 },
  port: { target: [4, 8, 18], az: 58, el: 21, dist: 400 },
  bow: { target: [96, 12, 0], az: -34, el: 16, dist: 150 },
}

/** What each mode asks of the ship. */
export const MODES = {
  harvest: { deploy: 1, portK: 0, transitK: 0 }, // moored in the current, rotors down
  transit: { deploy: 0, portK: 0, transitK: 1 }, // under way, legs folded
  port: { deploy: 0, portK: 1, transitK: 0 }, // alongside, selling
}

const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)
const DEG = Math.PI / 180

export function createStage(canvas, opts = {}) {
  const reduced = !!opts.reducedMotion
  const fixedTime = opts.fixedTime ?? null

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
  let pixelRatio = Math.min(window.devicePixelRatio || 1, 2)
  renderer.setPixelRatio(pixelRatio)
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFSoftShadowMap
  renderer.shadowMap.autoUpdate = false
  renderer.localClippingEnabled = true
  renderer.toneMapping = THREE.NeutralToneMapping
  renderer.toneMappingExposure = 1.0

  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(30, 1.6, 2, 9000)
  const mats = createMats()

  // -------------------------------------------------------------- shared state
  const state = {
    t: 0, // seconds
    dt: 0,
    mode: 'harvest',
    view: 'ship',
    theme: 'light',
    deploy: 1, // 0 = turbine legs folded along the hull, 1 = lowered into the current
    portK: 0, // 0 = at sea, 1 = alongside the quay
    transitK: 0, // 1 = under way
    cut: 0, // 0 = whole ship, 1 = port side of the shell removed
    xray: 0, // 1 = sea surface nearly clear, to read the underwater parts from above
    flow: 2.4, // current speed at the mooring, m/s
    rotors: 4, // rotors fitted (0 to 8, in pairs)
    solarShare: 8 / 26, // share of the 26 deck plots under solar panels instead of greenhouses
    ledCanopy: 0, // m2 of LED racks fitted in the hangar (0 to 7,500): the plan fits none
    clearRoof: false, // see-through solar glass on the greenhouse roofs
    underwater: false, // is the camera below the surface
    reduced,
  }
  const goal = { deploy: 1, portK: 0, transitK: 0, cut: 0, xray: 0 }
  const rates = { deploy: 1 / 3.2, portK: 1 / 2.2, transitK: 1 / 2.0, cut: 1 / 1.3, xray: 1 / 0.8 }
  // When did something other than the sea last move (a drag, a camera flight, a slider)? See frame().
  let lastActive = 0
  const wake = () => {
    lastActive = performance.now()
  }

  // -------------------------------------------------------------- sky
  const skyUniforms = {
    uZenith: { value: new THREE.Color() },
    uHorizon: { value: new THREE.Color() },
    uBelow: { value: new THREE.Color() },
    uSunColor: { value: new THREE.Color() },
    uSunDir: { value: new THREE.Vector3(0, 1, 0) },
    uGlow: { value: 0 },
  }
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(6000, 32, 16),
    new THREE.ShaderMaterial({
      uniforms: skyUniforms,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          vec4 p = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * p;
        }`,
      fragmentShader: /* glsl */ `
        ${SKY_GLSL}
        varying vec3 vDir;
        void main() {
          gl_FragColor = vec4(skyColor(normalize(vDir)), 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    })
  )
  sky.renderOrder = -10
  sky.frustumCulled = false
  scene.add(sky)

  // -------------------------------------------------------------- sea
  const seaUniforms = {
    ...skyUniforms,
    uTime: { value: 0 },
    uDrift: { value: new THREE.Vector2() },
    uDeep: { value: new THREE.Color() },
    uShallow: { value: new THREE.Color() },
    uOpacity: { value: 0.8 },
    uCalm: { value: 1 },
    uFogColor: { value: new THREE.Color() },
    uUnderFog: { value: new THREE.Color() },
    uUnderDensity: { value: 0.0026 },
    uXray: { value: 0 },
  }
  const sea = new THREE.Mesh(
    new THREE.PlaneGeometry(12000, 12000, 1, 1).rotateX(-Math.PI / 2),
    new THREE.ShaderMaterial({
      uniforms: seaUniforms,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        varying vec3 vWorld;
        void main() {
          vec4 w = modelMatrix * vec4(position, 1.0);
          vWorld = w.xyz;
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: /* glsl */ `
        ${SKY_GLSL}
        uniform float uTime;
        uniform vec2 uDrift;
        uniform vec3 uDeep;
        uniform vec3 uShallow;
        uniform vec3 uFogColor;
        uniform float uOpacity;
        uniform float uCalm;
        uniform vec3 uUnderFog;
        uniform float uUnderDensity;
        uniform float uXray;
        varying vec3 vWorld;

        // Six wave trains. Each one fades out before it gets finer than the pixels that sample it,
        // so the far sea stays calm instead of shimmering.
        vec2 waveSlope(vec2 p, float t, float px) {
          vec2 g = vec2(0.0);
          #define WAVE(dx, dz, len, amp, spd) { float w = 1.0 - smoothstep(0.14 * len, 0.42 * len, px); if (w > 0.0) { vec2 d = normalize(vec2(dx, dz)); float k = 6.2831853 / len; g += d * (w * amp * k * cos(dot(d, p) * k + t * spd)); } }
          WAVE(1.0, 0.25, 61.0, 0.50, 0.75)
          WAVE(0.7, -0.6, 33.0, 0.30, 1.05)
          WAVE(-0.25, 1.0, 17.0, 0.15, 1.5)
          WAVE(0.9, 0.5, 8.3, 0.07, 2.1)
          WAVE(-0.6, 0.35, 3.9, 0.032, 3.0)
          WAVE(0.2, -0.9, 1.9, 0.013, 4.2)
          return g;
        }

        float hash21(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }
        float vnoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x), mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x), f.y);
        }

        void main() {
          float underMix = 1.0;
          vec3 toCam = cameraPosition - vWorld;
          float dist = length(toCam);
          vec3 V = toCam / dist;
          vec2 fx = dFdx(vWorld.xz);
          vec2 fy = dFdy(vWorld.xz);
          float px = max(length(fx), length(fy));
          vec2 wp = vWorld.xz + uDrift;
          // Bend the wave trains a little so they never line up into ruled stripes.
          wp += 9.0 * vec2(vnoise(wp * 0.013), vnoise(wp * 0.013 + 31.7)) * (1.0 - smoothstep(20.0, 60.0, px));
          vec2 slope = waveSlope(wp, uTime, px) * uCalm;
          vec3 N = normalize(vec3(-slope.x, 1.0, -slope.y));
          vec3 col;
          float alpha;
          if (cameraPosition.y >= 0.0) {
            float nv = max(dot(N, V), 0.0);
            float F = 0.02 + 0.98 * pow(1.0 - nv, 5.0);
            vec3 R = reflect(-V, N);
            R.y = abs(R.y);
            vec3 body = mix(uDeep, uShallow, 0.18 + 0.6 * nv * nv);
            // Wind lanes and cloud shadow: slow, large patches so the open sea is not one flat colour.
            vec2 q = (vWorld.xz + uDrift * 0.6) * 0.0045;
            float lanes = vnoise(q) * 0.6 + vnoise(q * 2.7 + 7.3) * 0.4;
            body *= 0.86 + 0.3 * lanes;
            col = mix(body, skyColor(R), F);
            alpha = mix(uOpacity, 1.0, F * (1.0 - 0.88 * uXray));
            float far = smoothstep(1800.0, 5200.0, dist);
            col = mix(col, uFogColor, far);
            alpha = mix(alpha, 1.0, far);
          } else {
            // Seen from below: a bright window straight up, dark mirror beyond the critical angle.
            float c = max(dot(-N, V), 0.0);
            float window = smoothstep(0.60, 0.74, c);
            vec3 lit = skyColor(normalize(vec3(-V.x, abs(V.y) + 0.35, -V.z))) * 0.9 + uShallow * 0.25;
            col = mix(uDeep * 1.15, lit, window);
            float fd = dist * uUnderDensity;
            underMix = exp(-fd * fd);
            alpha = 1.0;
          }
          gl_FragColor = vec4(col, alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          gl_FragColor.rgb = mix(uUnderFog, gl_FragColor.rgb, underMix);
        }`,
    })
  )
  sea.renderOrder = 5
  sea.frustumCulled = false
  scene.add(sea)

  // -------------------------------------------------------------- light
  const hemi = new THREE.HemisphereLight(0xffffff, 0x333333, 1)
  scene.add(hemi)
  const sun = new THREE.DirectionalLight(0xffffff, 3)
  sun.castShadow = true
  const big = renderer.capabilities.maxTextureSize >= 8192 && !opts.lowPower
  sun.shadow.mapSize.set(big ? 4096 : 2048, big ? 4096 : 2048)
  sun.shadow.camera.left = -190
  sun.shadow.camera.right = 190
  sun.shadow.camera.top = 120
  sun.shadow.camera.bottom = -120
  sun.shadow.camera.near = 80
  sun.shadow.camera.far = 900
  sun.shadow.bias = -0.0005
  sun.shadow.normalBias = 0.35
  scene.add(sun)
  scene.add(sun.target)
  // A weak fill from the starboard side so the shadowed island still reads.
  const fill = new THREE.DirectionalLight(0xbcd3e6, 0.5)
  fill.position.set(-120, 90, 260)
  scene.add(fill)

  const fogAbove = new THREE.Fog(0xffffff, 900, 5200)
  const UNDER_FOG = 0.0021
  const fogBelow = new THREE.FogExp2(0x0c4a5c, UNDER_FOG)
  scene.fog = fogAbove

  let look = LOOKS.light
  function setTheme(theme) {
    state.theme = theme === 'dark' ? 'dark' : 'light'
    look = LOOKS[state.theme]
    skyUniforms.uZenith.value.set(look.zenith)
    skyUniforms.uHorizon.value.set(look.horizon)
    skyUniforms.uBelow.value.set(look.below)
    skyUniforms.uSunColor.value.set(look.sun)
    skyUniforms.uSunDir.value.set(...look.sunDir).normalize()
    skyUniforms.uGlow.value = look.afterglow
    new THREE.Color(look.underFog).getRGB(seaUniforms.uUnderFog.value, THREE.SRGBColorSpace)
    seaUniforms.uDeep.value.set(look.deep)
    seaUniforms.uShallow.value.set(look.shallow)
    seaUniforms.uFogColor.value.set(look.horizon)
    hemi.color.set(look.hemiSky)
    hemi.groundColor.set(look.hemiGround)
    hemi.intensity = look.hemi
    wasUnder = false
    sun.color.set(look.sunLight)
    sun.intensity = look.sunPower
    // Keep the shadow light high enough to give readable shadows, even at dusk.
    const d = skyUniforms.uSunDir.value.clone()
    d.y = Math.max(d.y, 0.42)
    d.normalize()
    sun.position.copy(d).multiplyScalar(450)
    fogAbove.color.set(look.seaFog)
    fogBelow.color.set(look.underFog)
    renderer.toneMappingExposure = look.exposure
    mats.setGlowScale(look.glow)
    shadowsDirty = 3
    emit('theme', state.theme)
  }

  // -------------------------------------------------------------- camera
  const controls = new OrbitControls(camera, canvas)
  controls.enableDamping = true
  controls.dampingFactor = 0.08
  controls.minDistance = 25
  controls.maxDistance = 1100
  controls.zoomSpeed = 0.7
  controls.rotateSpeed = 0.55
  controls.panSpeed = 0.6
  controls.screenSpacePanning = true

  let aspectScale = 1
  function viewPose(name) {
    const v = Object.hasOwn(VIEWS, name) ? VIEWS[name] : VIEWS.ship
    const target = new THREE.Vector3(...v.target)
    const dist = v.dist * aspectScale
    const az = v.az * DEG
    const el = v.el * DEG
    const pos = new THREE.Vector3(
      target.x + dist * Math.cos(el) * Math.cos(az),
      target.y + dist * Math.sin(el),
      target.z + dist * Math.cos(el) * Math.sin(az)
    )
    return { pos, target }
  }

  let fly = null
  function flyTo(pose, seconds = 1.6) {
    wake()
    if (reduced || seconds <= 0 || fixedTime !== null) {
      camera.position.copy(pose.pos)
      controls.target.copy(pose.target)
      controls.update()
      fly = null
      return
    }
    const fromTarget = controls.target.clone()
    const a = new THREE.Spherical().setFromVector3(camera.position.clone().sub(fromTarget))
    const b = new THREE.Spherical().setFromVector3(pose.pos.clone().sub(pose.target))
    let dTheta = b.theta - a.theta
    while (dTheta > Math.PI) dTheta -= 2 * Math.PI
    while (dTheta < -Math.PI) dTheta += 2 * Math.PI
    fly = { t: 0, seconds, fromTarget, toTarget: pose.target.clone(), a, b, dTheta }
  }
  function stepFly(dt) {
    if (!fly) return
    fly.t = Math.min(1, fly.t + dt / fly.seconds)
    const k = ease(fly.t)
    const target = fly.fromTarget.clone().lerp(fly.toTarget, k)
    const s = new THREE.Spherical(
      THREE.MathUtils.lerp(fly.a.radius, fly.b.radius, k),
      THREE.MathUtils.lerp(fly.a.phi, fly.b.phi, k),
      fly.a.theta + fly.dTheta * k
    )
    camera.position.setFromSpherical(s).add(target)
    controls.target.copy(target)
    if (fly.t >= 1) fly = null
  }
  controls.addEventListener('start', () => {
    fly = null
    wake()
    emit('userMoved')
  })
  controls.addEventListener('change', wake)

  // -------------------------------------------------------------- modules and events
  const modules = []
  const listeners = {}
  function on(name, fn) {
    ;(listeners[name] ||= []).push(fn)
  }
  function emit(name, payload) {
    for (const fn of listeners[name] || []) fn(payload)
  }
  function add(mod) {
    if (!mod) return mod
    modules.push(mod)
    if (mod.group) scene.add(mod.group)
    shadowsDirty = 3
    wake()
    return mod
  }

  let shadowsDirty = 3
  let wasUnder = false
  function invalidateShadows(frames = 2) {
    shadowsDirty = Math.max(shadowsDirty, frames)
    wake()
  }

  function setMode(mode, { instant = false } = {}) {
    if (!Object.hasOwn(MODES, mode)) return
    state.mode = mode
    Object.assign(goal, MODES[mode])
    if (instant || reduced || fixedTime !== null) for (const k of ['deploy', 'portK', 'transitK']) state[k] = goal[k]
    invalidateShadows(4)
    emit('mode', mode)
  }

  function setView(view, { instant = false, seconds } = {}) {
    if (!Object.hasOwn(VIEWS, view)) return
    state.view = view
    goal.cut = view === 'inside' ? 1 : 0
    goal.xray = view === 'inside' ? 1 : 0
    if (instant || reduced || fixedTime !== null) {
      state.cut = goal.cut
      state.xray = goal.xray
    }
    flyTo(viewPose(view), instant ? 0 : seconds ?? 1.7)
    invalidateShadows(4)
    emit('view', view)
  }

  function setParam(name, value) {
    if (!(name in state)) return
    state[name] = value
    invalidateShadows(3)
    emit('param', { name, value })
  }

  // -------------------------------------------------------------- frame
  function resize() {
    const w = canvas.clientWidth || canvas.parentElement?.clientWidth || 800
    const h = canvas.clientHeight || canvas.parentElement?.clientHeight || 500
    renderer.setSize(w, h, false)
    wake()
    camera.aspect = w / h
    // Narrow canvases need the camera further back to keep the 273 m hull in frame.
    const next = Math.max(1, Math.min(2.6, 1.55 / camera.aspect))
    if (Math.abs(next - aspectScale) > 0.02) {
      aspectScale = next
      // a camera pulled back for a narrow canvas looks through more water: thin the haze to match
      fogBelow.density = UNDER_FOG / aspectScale
      if (!userHasMoved) flyTo(viewPose(state.view), 0)
    }
    camera.updateProjectionMatrix()
  }
  let userHasMoved = false
  on('userMoved', () => (userHasMoved = true))
  on('view', () => (userHasMoved = false))

  const clock = new THREE.Clock()
  let running = false
  let raf = 0
  let slowFrames = 0
  let waited = 0

  function frame(now) {
    raf = running ? requestAnimationFrame(frame) : 0
    // While nothing moves but the sea and the rotors, every second frame is enough. A reader who asked for
    // less motion gets a still sea, so there the picture is only refreshed a few times a second.
    let every = 1
    if (fixedTime === null && typeof now === 'number') {
      if (now - lastActive > 1500) every = reduced ? 12 : 2
      if (++waited < every) return
      waited = 0
    }
    let dt = Math.min(clock.getDelta(), 0.1)
    if (fixedTime !== null) {
      state.t = fixedTime
      dt = 0
    }
    // The sea, the rotors and the carts run on this clock; under reduced motion it stands still.
    const ambient = reduced ? 0 : dt
    state.t += ambient
    state.dt = ambient

    // Ease the mode and view parameters toward their goals.
    let moving = false
    for (const k of Object.keys(goal)) {
      if (state[k] === goal[k]) continue
      const stepSize = rates[k] * (dt || 1)
      state[k] = Math.abs(goal[k] - state[k]) <= stepSize ? goal[k] : state[k] + Math.sign(goal[k] - state[k]) * stepSize
      moving = true
    }
    if (moving) invalidateShadows(2)
    if (fly) wake()

    stepFly(dt)
    // Never let the camera sink into the seabed.
    const d = camera.position.distanceTo(controls.target)
    controls.maxPolarAngle = Math.acos(THREE.MathUtils.clamp((-40 - controls.target.y) / d, -1, 1))
    controls.update()

    state.underwater = camera.position.y < 0
    if (state.underwater !== wasUnder) {
      wasUnder = state.underwater
      hemi.groundColor.set(state.underwater ? 0x9fd0d8 : look.hemiGround)
      hemi.intensity = state.underwater ? look.hemi * 1.35 : look.hemi
    }
    scene.fog = state.underwater ? fogBelow : fogAbove
    sky.visible = !state.underwater
    // Seen from below the surface is a backdrop: draw it before the other see-through things.
    sea.renderOrder = state.underwater ? -5 : 5
    sky.position.copy(camera.position)
    scene.background = state.underwater ? fogBelow.color : null

    // The sea: the water runs past the hull with the current (or with the ship's own speed).
    const run = state.mode === 'transit' ? 4.1 * state.transitK : state.flow * (1 - state.portK) * (1 - state.transitK)
    seaUniforms.uTime.value = state.t
    seaUniforms.uDrift.value.x += run * ambient
    seaUniforms.uCalm.value = THREE.MathUtils.lerp(1, 0.35, state.portK)
    seaUniforms.uOpacity.value = THREE.MathUtils.lerp(look.seaOpacity, 0.1, Math.max(state.xray, 0))
    seaUniforms.uXray.value = state.xray
    seaUniforms.uUnderDensity.value = fogBelow.density

    mats.clipPlane.constant = THREE.MathUtils.lerp(32, 0, ease(state.cut))

    for (const m of modules) {
      try {
        m.update?.(state, ambient)
      } catch (err) {
        // one part that fails must not freeze the rest of the picture
        console.error('[scene] a part of the model stopped moving', err)
        m.update = null
      }
    }

    if (shadowsDirty > 0) {
      renderer.shadowMap.needsUpdate = true
      shadowsDirty--
    }
    renderer.render(scene, camera)
    emit('frame', state)

    // Drop the resolution if the machine cannot keep up.
    if (fixedTime === null && dt > 0 && every === 1) {
      slowFrames = dt > 0.034 ? slowFrames + 1 : Math.max(0, slowFrames - 2)
      if (slowFrames > 45 && pixelRatio > 1) {
        pixelRatio = Math.max(1, pixelRatio - 0.5)
        renderer.setPixelRatio(pixelRatio)
        resize()
        slowFrames = 0
      }
    }
  }

  function start() {
    if (running) return
    running = true
    clock.getDelta()
    raf = requestAnimationFrame(frame)
  }
  function stop() {
    running = false
    if (raf) cancelAnimationFrame(raf)
    raf = 0
  }

  /** Project a world point to canvas pixels. */
  const tmp = new THREE.Vector3()
  function project(v) {
    tmp.copy(v).project(camera)
    const w = canvas.clientWidth
    const h = canvas.clientHeight
    return { x: (tmp.x * 0.5 + 0.5) * w, y: (-tmp.y * 0.5 + 0.5) * h, visible: tmp.z > -1 && tmp.z < 1 }
  }

  setTheme(opts.theme || 'light')
  resize()
  flyTo(viewPose('ship'), 0)

  return {
    THREE,
    G,
    scene,
    camera,
    renderer,
    controls,
    mats,
    state,
    goal,
    sun,
    add,
    on,
    emit,
    setMode,
    setView,
    setParam,
    setTheme,
    flyTo,
    viewPose,
    resize,
    start,
    stop,
    frame,
    project,
    invalidateShadows,
  }
}
