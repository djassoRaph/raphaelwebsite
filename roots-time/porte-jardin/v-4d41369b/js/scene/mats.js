// Shared colours and materials for the 3D scene.
import * as THREE from 'three'

/** Scene palette (sRGB hex). Scene modules take their colours from here so the model reads as one object. */
export const PAL = {
  haze: 0x98a4aa, // hull and island paint (haze grey)
  hazeLight: 0xb9c2c6,
  hazeDark: 0x6c787f,
  inner: 0xdfe4e0, // inside face of the plating, seen in the cutaway
  bootTop: 0x1a2226,
  antifoul: 0x7a2d24,
  deck: 0x39423f,
  deckLane: 0x4c5653,
  yellow: 0xf2b705, // flight-deck marking yellow
  white: 0xf3f5f2,
  red: 0xc8402e,
  glass: 0xdff3ea,
  frame: 0xe9edea,
  leaf: 0x46a85c,
  leafDeep: 0x2a7a42,
  leafLight: 0x8fce6c,
  soil: 0x4c3a2a,
  solar: 0x13203a,
  solarLine: 0x8296b4,
  steel: 0x7c8990,
  steelDark: 0x46525a,
  led: 0xff62c8, // grow-light magenta
  ledWarm: 0xffe0b0,
  water: 0x2a86a6,
  tank: 0x45acc9,
  battery: 0xe9edee,
  mushroom: 0xeadfca,
  wood: 0x9a7b55,
  sand: 0xa89f86,
  rock: 0x5d6a6b,
  concrete: 0xb5b6b0,
  rope: 0x2b3134,
  orange: 0xe8742c,
  container: [0x2f6f8f, 0xc8402e, 0xe9edee, 0x46a85c, 0xf2b705],
}

/**
 * Material kit.
 *  - mats.std(key, params): cached MeshStandardMaterial.
 *  - mats.env(key, params): the same, but cut by the cutaway plane (use it for everything that belongs
 *    to the outside of the ship: shell, flight deck and whatever stands on it).
 *  - mats.glow(key, colour, intensity): cached emissive material (lights, LEDs, screens).
 *  - mats.clipPlane: the cutaway plane. Its constant is animated by the stage.
 */
export function createMats() {
  const cache = new Map()
  const clipPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 60) // keeps z >= -constant
  const envList = []
  const glowList = []

  function std(key, params = {}) {
    if (cache.has(key)) return cache.get(key)
    const m = new THREE.MeshStandardMaterial({ roughness: 0.82, metalness: 0.0, ...params })
    m.name = key
    cache.set(key, m)
    return m
  }

  function env(key, params = {}) {
    const k = 'env:' + key
    if (cache.has(k)) return cache.get(k)
    const m = new THREE.MeshStandardMaterial({ roughness: 0.82, metalness: 0.0, ...params })
    m.name = k
    m.clippingPlanes = [clipPlane]
    m.clipShadows = true
    cache.set(k, m)
    envList.push(m)
    return m
  }

  let glowScale = 1
  function glow(key, color, intensity = 1.6, params = {}) {
    const k = 'glow:' + key
    if (cache.has(k)) return cache.get(k)
    const m = new THREE.MeshStandardMaterial({
      color: 0x111111,
      emissive: color,
      // a material made after the theme was set still takes the theme's strength
      emissiveIntensity: intensity * glowScale,
      roughness: 0.6,
      ...params,
    })
    m.name = k
    m.userData.baseGlow = intensity
    cache.set(k, m)
    glowList.push(m)
    return m
  }

  /** Clip any other material (shader materials, basic materials) with the cutaway plane. */
  function clip(material) {
    material.clippingPlanes = [clipPlane]
    material.clipShadows = true
    envList.push(material)
    return material
  }

  /** Night makes the lights count for more: scale every glow material. */
  function setGlowScale(k) {
    glowScale = k
    for (const m of glowList) m.emissiveIntensity = m.userData.baseGlow * k
  }

  return { std, env, glow, clip, clipPlane, setGlowScale, PAL }
}

/** Draw on a canvas and get a texture back. draw(ctx, w, h). */
export function canvasTexture(w, h, draw, { repeat = false, anisotropy = 8 } = {}) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const ctx = c.getContext('2d')
  draw(ctx, w, h)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = anisotropy
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping
  return t
}

export const hex = (n) => '#' + n.toString(16).padStart(6, '0')
