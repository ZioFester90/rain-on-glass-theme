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
  pow,
  px,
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

// ---- the clock ----------------------------------------------------------------------------

// The drops' own clock, in seconds. The app pauses the shader when Claude isn't the active
// window, and `time` may run on through the pause; this clock moves a tenth of a second at
// most a frame, so on the way back the drops go on from where they were instead of all
// jumping at once. It comes round every six hours (one jump then), so it keeps its
// precision however long the app stays open.
const LAP = 21600
const clock: Buffer = buffer({ size: [1, 1], float: 32, filter: 'nearest' }, p => {
  if (first) {
    return vec4(0, 0, 0, 1)
  }
  return vec4(mod(clock.at(vec2(p.cell)).x + min(dt, 0.1), LAP), 0, 0, 1)
})
const now = () => clock.at(vec2(0, 0)).x

// ---- where each press began ---------------------------------------------------------------

// A press wipes the glass only if it began on the bare backdrop: a drag that starts on the
// app (selecting text, say) and runs out over the backdrop leaves the mist alone. The app
// hands the pointers over in no fixed order, so each has a texel here, with where it is
// (x, y) and 1 if its press began over the app (z), and is found again the next frame by
// where it was.
const presses: Buffer = buffer({ size: [4, 1], float: 32, filter: 'nearest' }, p => {
  let out = vec4(0, 0, 0, 0)
  let k = 0
  for (const ptr of pointers) {
    if (abs(k - p.cell.x) < 0.5) {
      let began = ptr.over
      if (ptr.age > 0) {
        for (let j = 0; j < 4; j++) {
          const was = presses.at(vec2(j, 0))
          if (was.w > 0.5 && length(vec2(vec2(was.x, was.y) - ptr.was)) < 0.5) {
            began = was.z
          }
        }
      }
      out = vec4(ptr.at.x, ptr.at.y, began, 1)
    }
    k += 1
  }
  return out
})

// ---- the drops that slide down ------------------------------------------------------------

// One a column, in two layers of columns. Each goes down in spurts, resting between them,
// with a gentle wobble, and is there only some of the time.
const COLUMNS_A = 48
const COLUMNS_B = 77
const columnWidth = (layer: number) => mix(COLUMNS_A, COLUMNS_B, layer)

// A drop's way down runs from just above the window to well below it: once out of sight it
// keeps going, so the droplets it left near the bottom shrink away (they go 150 points above
// it) before it starts again at the top. `prog` is how far along, 0 to 1.
const BELOW = 174
const wayY = (prog: number) => mix(size.y + 24, -BELOW, prog)
const progAt = (y: number) => clamp((size.y + 24 - y) / (size.y + 24 + BELOW), 0, 1)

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
  const period = mix(28, 57, h1)
  const ph = now() / period + h2
  const cycle = floor(ph)
  const on = step(0.7, hash(vec2(i + cycle * 7.3, s * 3.3 + 0.5)))
  const steps = floor(mix(4, 10, h3))
  const sx = fract(ph) * steps
  const prog = (floor(sx) + smoothstep(0.62, 1, fract(sx))) / steps
  const x = mid + 2.5 * sin(prog * 19 + h1 * 6.28) + 1.2 * sin(prog * 47 + h2 * 6.28)
  const r = mix(3.4, 6.2, hash(vec2(i + cycle, 2.2 + s)))
  return vec4(x, wayY(prog), r, on)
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

// The mist as the sliding drops have left it, worked out from the clock alone: each drop wiped
// its way down, and its way has been misting up again since. So at the start, and at a new
// size, the glass looks as it would have, not misted all over. This cycle's drop and the
// last one's, in the columns around P. When a drop passed P's height is taken as if each
// spurt moved at an even pace: a second off at most, a few hundredths of mist.
const rebuilt = (P: vec2) => {
  let f = 1
  const t0 = now()
  const prog = progAt(P.y)
  for (let layer = 0; layer < 2; layer++) {
    const colw = columnWidth(layer)
    const s = layer * 11
    const i0 = floor(P.x / colw)
    for (let k = 0; k < 3; k++) {
      const i = i0 + k - 1
      const h1 = hash(vec2(i, 1.7 + s))
      const h2 = hash(vec2(i, 9.1 + s))
      const period = mix(28, 57, h1)
      const steps = floor(mix(4, 10, hash(vec2(i, 4.4 + s))))
      const sx = prog * steps
      // where in its cycle the drop was at P's height, and where across its column
      const u = (floor(sx) + 0.62 + 0.38 * fract(sx)) / steps
      const x = (i + 0.5 + 0.5 * (h2 - 0.5)) * colw + 2.5 * sin(prog * 19 + h1 * 6.28) + 1.2 * sin(prog * 47 + h2 * 6.28)
      const lap = floor(t0 / period + h2)
      for (let c = 0; c < 2; c++) {
        const cycle = lap - c
        const age = t0 - (cycle - h2 + u) * period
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
  // a finger dragged over the bare backdrop, from a press that began there too
  let k = 0
  for (const ptr of pointers) {
    if (ptr.down > 0.5 && ptr.over < 0.5 && ptr.gone <= 0 && presses.at(vec2(k, 0)).z < 0.5) {
      f = min(f, smoothstep(13, 24, segDist(P, ptr.was, ptr.at)))
    }
    k += 1
  }
  return vec4(f, 0, 0, 1)
})

// ---- the still droplets -------------------------------------------------------------------

// Smooth noise, changing over about a unit: where the glass is wetter.
const wetness = (p: vec2) => {
  const i = floor(p)
  const u = fract(p)
  const f = vec2(u * u * (3 - u * 2))
  const below = mix(hash(i), hash(vec2(i + vec2(1, 0))), f.x)
  const over = mix(hash(vec2(i + vec2(0, 1))), hash(vec2(i + vec2(1, 1))), f.x)
  return mix(below, over, f.y)
}

// One at most a cell, a texel a cell: each lands, stays a while, and goes. It may sit
// anywhere in its cell (`across` is the cell, in points), there are more of them where the
// glass is wetter (patches about 150 points across), most of them are small (`skew`), and
// none is quite round. With `fit` 1 it stays inside its cell, so the picture need look at
// that cell alone. It keeps only where the glass is still wet, so a drop sliding by takes
// it away. x, y, radius, and how much it is drawn out across.
const stillCell = (p: Pixel, across: vec2, r0: number, r1: number, s: number, skew: number, fit: number) => {
  const id = vec2(p.cell)
  const life = mix(5, 18, hash(vec2(id + s * 3.1)))
  const ph = now() / life + hash(vec2(id * 1.3 + s * 17))
  const epoch = floor(ph)
  const h = hash(vec2(id + epoch * 1.37 + s))
  const wet = smoothstep(0.25, 0.75, wetness(vec2(p.point / 150 + s * 7.7)))
  if (h < mix(0.77, 0.37, wet)) {
    return vec4(0, 0, 0, 1)
  }
  const hx = hash(vec2(id * 2.71 + epoch * 0.73 + s * 5))
  const hy = hash(vec2(id * 1.93 + epoch * 2.17 + s * 3))
  const hr = hash(vec2(id * 3.37 + epoch * 1.11 + s * 9))
  const full = mix(r0, r1, pow(hr, skew))
  // drawn out by up to 1.12, and its rim softened over a point
  const c = vec2(p.point + (vec2(hx, hy) - 0.5) * (across - fit * (2.3 * full + 1)))
  let r = full * smoothstep(0, 0.12, fract(ph) * life)
  r = r * smoothstep(0.35, 0.65, mist.sample(vec2(c / size)).r)
  return vec4(c, r, mix(0.9, 1.12, fract(hr * 17.3)))
}
// The widest droplet of each is no wider than half its cell.
const BIG = 22
const SMALL = 10
const TINY = 7
const bigDrops: Buffer = buffer({ scale: 1 / BIG, float: 32, filter: 'nearest' }, p =>
  stillCell(p, vec2(size / bigDrops.size), 1.8, 5.0, 1, 1.3, 0),
)
const smallDrops: Buffer = buffer({ scale: 1 / SMALL, float: 32, filter: 'nearest' }, p =>
  stillCell(p, vec2(size / smallDrops.size), 0.8, 2.4, 2, 1.5, 0),
)
const tinyDrops: Buffer = buffer({ scale: 1 / TINY, float: 32, filter: 'nearest' }, p =>
  stillCell(p, vec2(size / tinyDrops.size), 0.7, 1.6, 3, 1.5, 1),
)

// ---- the picture ----------------------------------------------------------------------------

// How much of a pixel at q a drop covers (q in the drop's own units, its rim at 1). Its
// edge is about a point and a fifth wide, so it stays water, not a hard dot, when the app
// draws the picture larger on a big window.
// Its edge is 1.2 points wide, or a pixel where a pixel is wider (a slow GPU draws fewer), so
// a droplet smaller than a pixel fades instead of showing as a hard speck.
const cover = (q: vec2, r: number) => 1 - smoothstep(1 - max(1.2, px) / r, 1, length(q))

// A still droplet's own units, drawn out across by `e` and as much shorter up and down.
const squash = (q: vec2, e: number) => vec2(q.x * e, q.y / e)

// How deep P is in a still droplet, in its own units squared: under 1 inside it, and 1 or
// more outside it or when there is no droplet.
const depth = (P: vec2, d: vec4) => {
  const q = squash(vec2((P - vec2(d.x, d.y)) / max(d.z, 0.01)), d.w)
  return mix(1, dot(q, q), step(0.3, d.z))
}

// Of `pick` and the droplets of the four cells nearest P, the one P is deepest in (taken for
// the one that covers it most): x, y, radius, squash. A droplet is no wider than half its
// cell, so only these four can reach P.
const nearest = (drops: Buffer, uv: vec2, P: vec2, pick: vec4) => {
  let best = pick
  let least = depth(P, pick)
  const base = floor(uv * drops.size - 0.5)
  for (let k = 0; k < 4; k++) {
    const d = drops.at(vec2(base + vec2(mod(k, 2), floor(k / 2))))
    const n = depth(P, d)
    if (n < least) {
      least = n
      best = d
    }
  }
  return best
}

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
  const t = mod(now(), 3600)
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

  let still = nearest(bigDrops, p.uv, P, vec4(0, 0, 0, 1))
  still = nearest(smallDrops, p.uv, P, still)
  const tiny = tinyDrops.at(vec2(floor(p.uv * tinyDrops.size)))
  if (depth(P, tiny) < depth(P, still)) {
    still = tiny
  }
  if (still.z >= 0.3) {
    const c = vec2(still.x, still.y)
    const q = squash(vec2((P - c) / still.z), still.w)
    const a = cover(q, still.z)
    if (a > best) {
      best = a
      at = q
      from = vec2(c - q * still.z * 7)
    }
  }

  for (let layer = 0; layer < 2; layer++) {
    const i = floor(P.x / columnWidth(layer))
    const d = sliderAt(i, layer)
    if (d.w > 0.5) {
      // the tiny droplets it left behind, up to 150 points above it: one at most in each 7
      // points of its way, anywhere in them, so the two nearest P
      const above = P.y - d.y
      if (above >= d.z * 1.6 && above <= 150) {
        const way = wayAt(i, layer)
        const jb = floor(P.y / 7 - 0.5)
        for (let k = 0; k < 2; k++) {
          const j = jb + k
          const h = hash(vec2(i * 13.1 + layer * 11, j))
          const cy = (j + 0.5 + (fract(h * 91.3) - 0.5)) * 7
          const prog = progAt(cy)
          const cx = way.x + 2.5 * sin(prog * 19 + way.y) + 1.2 * sin(prog * 47 + way.z) + (fract(h * 7.13) - 0.5) * 3
          const r = mix(0.7, 2.3, pow(fract(h * 31.7), 1.8)) * (1 - smoothstep(50, 150, cy - d.y))
          if (h >= 0.5 && cy - d.y >= d.z * 1.6 && r >= 0.3) {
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
  passes: [city, lightAcross, light, heavyAcross, heavy, clock, presses, sliders, mist, bigDrops, smallDrops, tinyDrops, glass],
})
