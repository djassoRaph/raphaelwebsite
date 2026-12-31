// Number formats for the calculators. Same rules as the build (dev/dump.mjs), so the text and the
// live figures never disagree about rounding.

const group = (s) => s.replace(/\B(?=(\d{3})+(?!\d))/g, ',')

/**
 * fmt: 'int' whole number, 'd1' 'd2' decimals, 'pct' share as a whole percentage (sign included),
 * 'r2' 'r3' rounded to that many significant figures.
 */
export function fmt(value, f = 'int', scale = 1) {
  const v = value * scale
  if (!Number.isFinite(v)) return 'n/a'
  if (f === 'int') return group(String(Math.round(v)))
  if (f === 'pct') return `${Math.round(v * 100)}%`
  const d = /^d(\d)$/.exec(f)
  if (d) {
    const [whole, frac] = v.toFixed(Number(d[1])).split('.')
    return frac ? `${group(whole)}.${frac}` : group(whole)
  }
  const r = /^r(\d)$/.exec(f)
  if (r) {
    if (v === 0) return '0'
    const digits = Number(r[1])
    const mag = Math.pow(10, Math.floor(Math.log10(Math.abs(v))) - digits + 1)
    const rounded = Math.round(v / mag) * mag
    const decimals = Math.max(0, -Math.floor(Math.log10(mag)))
    const [whole, frac] = rounded.toFixed(decimals).split('.')
    return frac ? `${group(whole)}.${frac}` : group(whole)
  }
  throw new Error(`unknown number format "${f}"`)
}

export const int = (v) => fmt(v, 'int')
export const d1 = (v) => fmt(v, 'd1')
export const d2 = (v) => fmt(v, 'd2')
export const pct = (v) => fmt(v, 'pct')

/** Money in EUR million: one decimal under a hundred, none above. */
export const money = (v) => (Math.abs(v) >= 99.95 ? int(v) : d1(v))

/** A share that may be tiny: "under 1%" reads better than "0%". */
export function share(v) {
  if (v > 0 && v < 0.005) return 'under 1%'
  return pct(v)
}

/** "1 rotor", "4 rotors". */
export const plural = (n, one, many = `${one}s`) => `${int(n)} ${n === 1 ? one : many}`
