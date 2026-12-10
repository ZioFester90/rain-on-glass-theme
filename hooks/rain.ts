// Rain on the glass, played on the GPU over the city drawn below.
// The city (the Svg) is copied once into a texture with mip levels, so it can be read
// as blurred as the glass needs. A thin layer of mist lives in its own buffer: it builds up
// again slowly, and the drops that slide down and a finger dragged over the bare backdrop
// wipe it. The picture then draws the city through the glass, blurrier where it is misted,
// the rain outside, and the drops: each a small lens that shows the city upside down.
//
// What changes from place to place only by column or by cell (where each sliding drop is,
// where each still droplet sits) is worked out once a frame in small buffers, so each pixel
// of the picture only reads it: that keeps the picture cheap enough to draw sharp.
// Every place is in points, with y pointing up.
import type { Buffer, Pixel } from 'claude-code/shader'
import {
  abs,
  buffer,
  clamp,
  dot,
  dt,
  exp,
  first,
  floor,
  fract,
  fresh,
  length,
  max,
  min,
  mix,
  mod,
  picture,
  pointers,
  scene,
  shader,
  sin,
  size,
  smoothstep,
  step,
  time,
  vec2,
  vec3,
  vec4,
} from 'claude-code/shader'

// A hash with no sine in it, for whole-number lattice points.
const hash = (p: vec2) => {
  let p3 = vec3(fract(vec3(p.x, p.y, p.x) * 0.1031))
  p3 = vec3(p3 + dot(p3, vec3(p3.y + 33.33, p3.z + 33.33, p3.x + 33.33)))
  return fract((p3.x + p3.y) * p3.z)
}

// As the theme starts, the rain comes in over a second and a half, over the city already there.
const RISE = 1.5
const rise = () => smoothstep(0, RISE, time)

// The city, once: it doesn't move, so it is copied at the start and at a new size only, at a
// texel a point. Through clear glass it is seen as it is drawn, already a little soft.
const city = buffer({ scale: 1, filter: 'mipmap', once: true }, p => scene.sample(p.uv))
const cityAt = (at: vec2, lod: number) => vec3(city.sample(vec2(at / size), lod).rgb)

// The city through misted glass: blurred once too, with a Gaussian, so its lights stay round
// discs (the blur of mip levels would draw them as squares). Two blurs, a light one and a
// heavy one, each made of a pass across and a pass down; the heavy one blurs the light one
// further. How wide each is, in points.
const LIGHT = 3.5
const HEAVY = 8
const weight = (d: number, sigma: number) => exp(-(d * d) / (2 * sigma * sigma))
const blur = (from: Buffer, uv: vec2, across: vec2, gap: number, sigma: number, taps: number) => {
  let sum = vec4(0, 0, 0, 0)
  let total = 0
  for (let k = 0; k < 25; k++) {
    const d = (k - (taps - 1) / 2) * gap
    if (k < taps) {
      const w = weight(d, sigma)
      sum = vec4(sum + from.sample(vec2(uv + vec2(across * d / size))) * w)
      total += w
    }
  }
  return vec4(sum / total)
}
// a tap a point, out to three widths: 21 taps; then a tap every 2 points of the light blur
const ALONG = vec2(1, 0)
const DOWN = vec2(0, 1)
const LIGHT_TAPS = 21
// blurring the light blur further: its width and the light one add up to HEAVY (7.2² + 3.5² ≈ 8²)
const HEAVY_SIGMA = 7.2
const lightAcross = buffer({ scale: 1, filter: 'linear', once: true }, p =>
  blur(city, p.uv, ALONG, 1, LIGHT, LIGHT_TAPS),
)
const light = buffer({ scale: 0.5, filter: 'linear', once: true }, p => blur(lightAcross, p.uv, DOWN, 1, LIGHT, LIGHT_TAPS))
const heavyAcross = buffer({ scale: 0.5, filter: 'linear', once: true }, p => blur(light, p.uv, ALONG, 2, HEAVY_SIGMA, 25))
const heavy = buffer({ scale: 0.25, filter: 'linear', once: true }, p => blur(heavyAcross, p.uv, DOWN, 2, HEAVY_SIGMA, 25))

// ---- the drops that slide down ------------------------------------------------------------

// One a column, in two layers of columns. Each goes down in spurts, resting between them,
// with a gentle wobble, and is there only some of the time.
const COLUMNS_A = 48
const COLUMNS_B = 77
const columnWidth = (layer: number) => mix(COLUMNS_A, COLUMNS_B, layer)

// A row of texels a layer for where its drops are (x, y, radius, 1 if there), and a row for
// what places a drop's way across its column (its middle, and the phases of its wobble).
// Texel 0 is column -1, so a pixel at the left edge finds the column beyond it.
const sliders: Buffer = buffer({ size: [128, 4], float: 32, filter: 'nearest' }, p => {
  const i = p.cell.x - 1
  const layer = floor(p.cell.y / 2)
  const colw = columnWidth(layer)
  const s = layer * 11
  const h1 = hash(vec2(i, 1.7 + s))
  const h2 = hash(vec2(i, 9.1 + s))
  const mid = (i + 0.5 + 0.5 * (h2 - 0.5)) * colw
  if (p.cell.y - layer * 2 > 0.5) {
    return vec4(mid, h1 * 6.28, h2 * 6.28, 0)
  }
  const h3 = hash(vec2(i, 4.4 + s))
  const period = mix(24, 50, h1)
  const ph = time / period + h2
  const cycle = floor(ph)
  const on = step(0.7, hash(vec2(i + cycle * 7.3, s * 3.3 + 0.5)))
  const steps = floor(mix(4, 9, h3))
  const sx = fract(ph) * steps
  const prog = (floor(sx) + smoothstep(0.62, 1, fract(sx))) / steps
  const x = mid + 2.5 * sin(prog * 19 + h1 * 6.28) + 1.2 * sin(prog * 47 + h2 * 6.28)
  const r = mix(3.4, 6.2, hash(vec2(i + cycle, 2.2 + s)))
  return vec4(x, mix(size.y + 24, -24, prog), r, on)
})
const sliderAt = (i: number, layer: number) => sliders.at(vec2(i + 1, layer * 2))
const wayAt = (i: number, layer: number) => sliders.at(vec2(i + 1, layer * 2 + 1))

// ---- the mist -----------------------------------------------------------------------------

const segDist = (p: vec2, a: vec2, b: vec2) => {
  const pa = vec2(p - a)
  const ba = vec2(b - a)
  const h = clamp(dot(pa, ba) / max(dot(ba, ba), 0.0001), 0, 1)
  return length(vec2(pa - ba * h))
}

// The mist as the sliding drops have left it, worked out from time alone: each drop wiped
// its way down, and its way has been misting up again since. So at the start, and at a new
// size, the glass looks as it would have, not misted all over. This cycle's drop and the
// last one's, in the columns around P. When a drop passed P's height is taken as if each
// spurt moved at an even pace: a second off at most, a few hundredths of mist.
const rebuilt = (P: vec2) => {
  let f = 1
  const prog = clamp((size.y + 24 - P.y) / (size.y + 48), 0, 1)
  for (let layer = 0; layer < 2; layer++) {
    const colw = columnWidth(layer)
    const s = layer * 11
    const i0 = floor(P.x / colw)
    for (let k = 0; k < 3; k++) {
      const i = i0 + k - 1
      const h1 = hash(vec2(i, 1.7 + s))
      const h2 = hash(vec2(i, 9.1 + s))
      const period = mix(24, 50, h1)
      const steps = floor(mix(4, 9, hash(vec2(i, 4.4 + s))))
      const sx = prog * steps
      // where in its cycle the drop was at P's height, and where across its column
      const u = (floor(sx) + 0.62 + 0.38 * fract(sx)) / steps
      const x = (i + 0.5 + 0.5 * (h2 - 0.5)) * colw + 2.5 * sin(prog * 19 + h1 * 6.28) + 1.2 * sin(prog * 47 + h2 * 6.28)
      const now = floor(time / period + h2)
      for (let c = 0; c < 2; c++) {
        const cycle = now - c
        const age = time - (cycle - h2 + u) * period
        if (age >= 0 && hash(vec2(i + cycle * 7.3, s * 3.3 + 0.5)) >= 0.7) {
          const r = mix(3.4, 6.2, hash(vec2(i + cycle, 2.2 + s)))
          f = min(f, min(1, smoothstep(r * 0.9, r * 1.9, abs(P.x - x)) + age / 15))
        }
      }
    }
  }
  return f
}

// 1 misted, 0 clear. It builds up again over fifteen seconds (a long pause of the app
// counts as a tenth of a second), and the sliding drops and a finger wipe it.
const mist: Buffer = buffer({ scale: 0.5, float: 16, filter: 'linear' }, p => {
  if (first || fresh) {
    return vec4(rebuilt(p.point), 0, 0, 1)
  }
  const P = p.point
  let f = min(1, mist.sample(p.uv).r + min(dt, 0.1) / 15)
  for (let layer = 0; layer < 2; layer++) {
    const i0 = floor(P.x / columnWidth(layer))
    for (let k = 0; k < 3; k++) {
      const d = sliderAt(i0 + k - 1, layer)
      if (d.w > 0.5) {
        const dist = length(vec2((P - vec2(d.x, d.y)) * vec2(1, 0.85)))
        f = min(f, smoothstep(d.z * 0.9, d.z * 1.9, dist))
      }
    }
  }
  // a finger dragged over the bare backdrop: never a press on the app itself
  for (const ptr of pointers) {
    if (ptr.down > 0.5 && ptr.over < 0.5 && ptr.gone <= 0) {
      f = min(f, smoothstep(13, 24, segDist(P, ptr.was, ptr.at)))
    }
  }
  return vec4(f, 0, 0, 1)
})

// ---- the still droplets -------------------------------------------------------------------

// One at most a cell, a texel a cell: each lands, stays a while, and goes. It keeps only
// where the glass is still wet, so a drop sliding by takes it away. x, y and radius.
const stillCell = (p: Pixel, cell: number, r0: number, r1: number, s: number) => {
  const id = vec2(p.cell)
  const life = mix(5, 18, hash(vec2(id + s * 3.1)))
  const ph = time / life + hash(vec2(id * 1.3 + s * 17))
  const epoch = floor(ph)
  const h = hash(vec2(id + epoch * 1.37 + s))
  if (h < 0.45) {
    return vec4(0, 0, 0, 0)
  }
  const reach = cell * 0.5 - r1 - 0.5
  const c = vec2(p.point + vec2(fract(h * 7.13) - 0.5, fract(h * 31.7) - 0.5) * 2 * reach)
  let r = mix(r0, r1, fract(h * 53.3)) * smoothstep(0, 0.12, fract(ph) * life)
  r = r * smoothstep(0.35, 0.65, mist.sample(vec2(c / size)).r)
  return vec4(c, r, 0)
}
const BIG = 22
const SMALL = 10
const bigDrops: Buffer = buffer({ scale: 1 / BIG, float: 32, filter: 'nearest' }, p => stillCell(p, BIG, 2.0, 4.6, 1))
const smallDrops: Buffer = buffer({ scale: 1 / SMALL, float: 32, filter: 'nearest' }, p =>
  stillCell(p, SMALL, 0.9, 2.2, 2),
)

// ---- the picture ----------------------------------------------------------------------------

// How much of a pixel at q a drop covers (q in the drop's own units, its rim at 1). Its
// edge is about a point and a fifth wide, so it stays water, not a hard dot, when the app
// draws the picture larger on a big window.
const cover = (q: vec2, r: number) => 1 - smoothstep(1 - 1.2 / r, 1, length(q))

// A sliding drop and the droplets it leaves never stray out of their own column: the widest
// drop, at its widest wobble, keeps a margin of more than 2 points from the column's edge.
// So a pixel looks at its own column alone.
const glass = picture(p => {
  const P = p.point
  const f = mist.sample(p.uv).r

  // the city through the glass, out of focus, and more so where the glass is misted
  const clear = cityAt(P, 0)
  const lightly = vec3(light.sample(p.uv).rgb)
  const heavily = vec3(heavy.sample(p.uv).rgb)
  let col = vec3(mix(mix(clear, lightly, smoothstep(0, 0.45, f)), heavily, smoothstep(0.35, 1, f)))

  // The rain outside, far behind the glass: faint soft streaks, lit by the city behind them
  // (as blurred as the glass shows it).
  // Its clock comes round every hour, so the streaks keep their precision in a long session.
  const t = mod(time, 3600)
  const lit = vec3(col * 2.2 + vec3(0.05, 0.055, 0.07))
  let rain = 0
  for (let layer = 0; layer < 2; layer++) {
    const colw = mix(11, 17, layer)
    const i = floor(P.x / colw)
    const h = hash(vec2(i, 31 + layer * 29))
    const span = size.y + 400
    const head = size.y + 200 - mod(t * mix(650, 950, h) + fract(h * 13.7) * span, span)
    const along = (P.y - head) / mix(40, 90, fract(h * 7.31))
    if (along >= 0 && along <= 1) {
      const dx = P.x - (i + 0.5 + 0.6 * (h - 0.5)) * colw
      rain += exp(-(dx * dx) / 1.6) * sin(along * 3.1416) * mix(0.1, 0.07, layer)
    }
  }
  col = vec3(col + lit * rain * (1 - 0.5 * f))
  col = vec3(mix(col, col * 0.82 + vec3(0.02, 0.022, 0.03), 0.4 * f))

  // The drop over this pixel, if any: the one that covers it most. A drop is a small lens:
  // it shows the city from a place beyond it, upside down (`view` is how far), smaller and
  // sharper than the glass around it.
  let best = 0
  let at = vec2(0, 0)
  let from = vec2(0, 0)

  const big = bigDrops.at(vec2(floor(p.uv * bigDrops.size)))
  if (big.z >= 0.3) {
    const q = vec2((P - vec2(big.x, big.y)) / big.z)
    const a = cover(q, big.z)
    if (a > best) {
      best = a
      at = q
      from = vec2(vec2(big.x, big.y) - q * big.z * 7)
    }
  }
  const small = smallDrops.at(vec2(floor(p.uv * smallDrops.size)))
  if (small.z >= 0.3) {
    const q = vec2((P - vec2(small.x, small.y)) / small.z)
    const a = cover(q, small.z)
    if (a > best) {
      best = a
      at = q
      from = vec2(vec2(small.x, small.y) - q * small.z * 7)
    }
  }

  for (let layer = 0; layer < 2; layer++) {
    const i = floor(P.x / columnWidth(layer))
    const d = sliderAt(i, layer)
    if (d.w > 0.5) {
      // the tiny droplets it left behind, up to 150 points above it
      const above = P.y - d.y
      if (above >= d.z * 1.6 && above <= 150) {
        const j = floor(P.y / 8)
        const h = hash(vec2(i * 13.1 + layer * 11, j))
        if (h >= 0.45) {
          const cy = (j + 0.5) * 8
          const prog = clamp((size.y + 24 - cy) / (size.y + 48), 0, 1)
          const way = wayAt(i, layer)
          const cx = way.x + 2.5 * sin(prog * 19 + way.y) + 1.2 * sin(prog * 47 + way.z) + (fract(h * 7.13) - 0.5) * 2
          const r = mix(0.9, 2.2, fract(h * 31.7)) * (1 - smoothstep(50, 150, cy - d.y))
          if (r >= 0.3) {
            const q = vec2((P - vec2(cx, cy)) / r)
            const a = cover(q, r)
            if (a > best) {
              best = a
              at = q
              from = vec2(vec2(cx, cy) - q * r * 6)
            }
          }
        }
      }
      // the drop itself: rounder below, drawn out a little above
      let q = vec2((P - vec2(d.x, d.y)) / d.z)
      q = vec2(q.x, q.y * mix(1, 0.7, step(0, q.y)))
      const a = cover(q, d.z)
      if (a > best) {
        best = a
        at = q
        from = vec2(vec2(d.x, d.y) - q * d.z * 5)
      }
    }
  }

  if (best > 0) {
    // darker toward the rim, with a glint of light near the top
    const l = length(at)
    const glint = 1 - smoothstep(0, 0.32, length(vec2(at - vec2(-0.3, 0.42))))
    const inside = vec3(cityAt(from, 0.3) * 1.25 * mix(1, 0.25, smoothstep(0.45, 1, l)) + vec3(0.85, 0.9, 1) * glint * 0.45)
    col = vec3(mix(col, inside, best))
  }

  // A grain too faint to see, to hide steps in the darkest tones. Its pattern (the R2
  // sequence) has no rows or columns.
  const grain = fract(dot(p.pixel, vec2(0.7548777, 0.5698403))) - 0.5
  col = vec3(max(col + grain / 255, vec3(0, 0, 0)))
  // opaque once it has come in, premultiplied
  const a = rise()
  return vec4(col * a, a)
})

export default shader({
  fps: 30,
  passes: [city, lightAcross, light, heavyAcross, heavy, sliders, mist, bigDrops, smallDrops, glass],
})
