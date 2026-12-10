// Generates hooks/scene.ts for the rain-on-glass theme: the still drawings under the shader,
// and the whole scene where no shader plays. Seeded, so it is reproducible.
// Run from the plugin folder: node tools/gen-scene.js hooks/scene.ts [previewDir]
// With previewDir, it also writes city.svg and still.svg there, to look at in a browser.
//
// CITY: a night city far out of focus, as seen through clear glass: soft discs of light,
// small and dim up high (windows), bigger and warmer low down (the street), a few pairs of
// car lights along the bottom. It sits under the shader, which blurs it more where the glass
// is misted and shows it upside down inside each drop; it shows alone where no shader plays.
// STILL: CITY behind misted glass with still drops on it, for `/rain svg` and the mobile app.
//
// The city is drawn in a 2400 x 1000 box, scaled to the window's height and centered
// (`xMidYMax slice`): a window narrower than 2.4:1 crops its sides, never its street.
// The root itself has no viewBox, so the drops on the glass are drawn in CSS pixels and keep
// their size in every window.
const fs = require('fs')
const path = require('path')
const out = process.argv[2]
const previewDir = process.argv[3]
if (!out) {
  console.error('usage: node tools/gen-scene.js <scene.ts> [previewDir]')
  process.exit(2)
}

let seed = 20261210
const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296
const R = (a, b) => a + rnd() * (b - a)
const pick = list => list[Math.floor(rnd() * list.length)]
const n1 = x => String(Math.round(x * 10) / 10)
const op = x => (Math.round(x * 100) / 100).toFixed(2).replace(/^0/, '')

// ---- the city -------------------------------------------------------------------------

const W = 2400
const H = 1000
// The spike's counts were for a 1600 x 900 window; the box is wider and a little taller.
const AREA = (W * H) / (1600 * 900)

// Lights: the spike's seven colors, then tail red and head white.
const COLORS = [
  [255, 170, 90],
  [255, 125, 140],
  [120, 190, 255],
  [255, 214, 150],
  [160, 125, 255],
  [255, 95, 80],
  [255, 200, 120],
]
const RED = 7
const WHITE = 8
const ALL = [...COLORS, [255, 60, 50], [255, 235, 200]]

// A disc out of focus: nearly even, a slightly brighter rim, then a soft edge, as the
// spike's discs look through clear glass (its city a little blurred, about lod 1.2).
// That blur is a few pixels whatever the disc's size, so small discs (`s`) get an edge
// wider for their radius than big ones (`c`).
const gradient = (id, [r, g, b], stops) =>
  `<radialGradient id="${id}">` +
  stops.map(([at, a]) => `<stop offset="${at}" stop-color="rgb(${r},${g},${b})" stop-opacity="${a}"/>`).join('') +
  '</radialGradient>'
const BIG_EDGE = [
  [0, 0.8],
  [0.78, 1],
  [0.9, 0.9],
  [1, 0],
]
const SMALL_EDGE = [
  [0, 0.8],
  [0.55, 1],
  [0.78, 0.8],
  [1, 0],
]
const discGradients = ALL.map((rgb, i) => gradient(`c${i}`, rgb, BIG_EDGE) + gradient(`s${i}`, rgb, SMALL_EDGE)).join(
  '',
)

const lights = []
const disc = (x, y, r, color, a) =>
  lights.push(
    `<circle cx="${n1(x)}" cy="${n1(y)}" r="${n1(r)}" fill="url(#${r < 16 ? 's' : 'c'}${color})" opacity="${op(a)}"/>`,
  )
const anyColor = () => Math.floor(rnd() * COLORS.length)

// windows, high up: small and dim
for (let i = 0; i < Math.round(260 * AREA); i++) disc(R(0, W), R(0.08, 0.6) * H, R(5, 14), anyColor(), R(0.08, 0.22))
// the street's lights, lower down: bigger and brighter
for (let i = 0; i < Math.round(170 * AREA); i++)
  disc(R(0, W), (0.45 + Math.pow(rnd(), 0.7) * 0.6) * H, R(12, 30), anyColor(), R(0.12, 0.32))
// a few very big, faint ones, close to the glass
for (let i = 0; i < Math.round(40 * AREA); i++) disc(R(0, W), R(0.5, 1.05) * H, R(32, 70), anyColor(), R(0.05, 0.12))
// tail lights and headlights down on the street, in pairs
for (let i = 0; i < Math.round(18 * AREA); i++) {
  const x = R(0, W)
  const y = R(0.86, 0.98) * H
  const r = R(8, 14)
  const color = rnd() < 0.6 ? RED : WHITE
  disc(x, y, r, color, R(0.25, 0.45))
  disc(x + r * 2.6, y, r, color, R(0.25, 0.45))
}

const city =
  `<svg width="100%" height="100%" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMax slice">` +
  '<defs>' +
  '<linearGradient id="sky" x2="0" y2="1"><stop offset="0" stop-color="#06071a"/>' +
  '<stop offset=".55" stop-color="#0f0b1d"/><stop offset="1" stop-color="#1c111f"/></linearGradient>' +
  `<linearGradient id="haze" x2="0" y2="1"><stop offset="0" stop-color="rgb(255,140,80)" stop-opacity="0"/>` +
  '<stop offset="1" stop-color="rgb(255,140,80)" stop-opacity=".1"/></linearGradient>' +
  discGradients +
  '</defs>' +
  `<rect width="${W}" height="${H}" fill="url(#sky)"/>` +
  `<rect y="${H * 0.55}" width="${W}" height="${H * 0.45}" fill="url(#haze)"/>` +
  `<g class="L">${lights.join('')}</g>` +
  '</svg>'

// Each light adds to what is behind it, as light does (the spike drew them with `lighter`).
const STYLE = '<style>.L>circle{mix-blend-mode:plus-lighter}</style>'
const ROOT = '<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%">'
const BASE = '<rect width="100%" height="100%" fill="#000"/>'

// ---- the glass, for STILL ---------------------------------------------------------------

// Misted glass dims the city a little and greys it (the spike's mix toward bg·0.82 plus a
// faint blue grey, at 0.4): one flat veil of that grey.
const MIST = '<rect width="100%" height="100%" fill="rgb(28,31,43)" opacity=".072"/>'

// Still drops, placed as the shader places them. Each kind is a tile that repeats: the big
// drops' 418 CSS px (19 cells of 22) and the small ones' 370 (37 cells of 10), so the two
// line up again only far apart. A drop may sit anywhere in its cell, more often where the
// glass is wetter (patches of about a third of a tile), smaller more often than bigger, and
// drawn out a little across or up and down; one that would touch a drop already placed is
// left out. One near a tile's edge is drawn again past the opposite edge, so the tiles meet
// without a seam. A drop is a small lens: a faint light near its top left, darker toward
// its rim.
const dropGradient =
  '<radialGradient id="d" fx=".35" fy=".29">' +
  '<stop offset="0" stop-color="rgb(240,244,255)" stop-opacity=".8"/>' +
  '<stop offset=".2" stop-color="rgb(255,226,206)" stop-opacity=".16"/>' +
  '<stop offset=".6" stop-color="#000" stop-opacity=".45"/>' +
  '<stop offset=".88" stop-color="#000" stop-opacity=".55"/>' +
  '<stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient>'
const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
const dropTile = (id, cell, count, r0, r1, skew) => {
  const tile = cell * count
  // how wet the glass is: smooth noise on a 3 x 3 lattice that wraps round the tile
  const P = 3
  const lattice = Array.from({ length: P * P }, () => rnd())
  const at = (i, j) => lattice[(j % P) * P + (i % P)]
  const wetness = (x, y) => {
    const u = (x / tile) * P
    const v = (y / tile) * P
    const i = Math.floor(u)
    const j = Math.floor(v)
    const fx = smooth(0, 1, u - i)
    const fy = smooth(0, 1, v - j)
    const below = at(i, j) + (at(i + 1, j) - at(i, j)) * fx
    const over = at(i, j + 1) + (at(i + 1, j + 1) - at(i, j + 1)) * fx
    return below + (over - below) * fy
  }
  const placed = []
  const shapes = []
  for (let cy = 0; cy < count; cy++) {
    for (let cx = 0; cx < count; cx++) {
      const [h, hx, hy, hr, he] = [rnd(), rnd(), rnd(), rnd(), rnd()]
      const x = (cx + hx) * cell
      const y = (cy + hy) * cell
      if (h < 0.77 - 0.4 * smooth(0.25, 0.75, wetness(x, y))) continue
      const r = r0 + (r1 - r0) * hr ** skew
      const apart = d => {
        const dx = Math.abs(d.x - x)
        const dy = Math.abs(d.y - y)
        return Math.hypot(Math.min(dx, tile - dx), Math.min(dy, tile - dy)) > (d.r + r) * 1.12 + 0.6
      }
      if (!placed.every(apart)) continue
      placed.push({ x, y, r })
      const e = 0.9 + 0.22 * he
      const [rx, ry] = [r / e, r * e]
      for (const ox of [-tile, 0, tile]) {
        for (const oy of [-tile, 0, tile]) {
          const [X, Y] = [x + ox, y + oy]
          if (X + rx + 1 > 0 && X - rx - 1 < tile && Y + ry + 1 > 0 && Y - ry - 1 < tile) {
            shapes.push(`<ellipse cx="${n1(X)}" cy="${n1(Y)}" rx="${n1(rx)}" ry="${n1(ry)}"/>`)
          }
        }
      }
    }
  }
  return (
    `<pattern id="${id}" width="${tile}" height="${tile}" patternUnits="userSpaceOnUse">` +
    `<g fill="url(#d)">${shapes.join('')}</g></pattern>`
  )
}
const glass =
  MIST +
  `<defs>${dropGradient}${dropTile('big', 22, 19, 1.8, 5.0, 1.3)}${dropTile('small', 10, 37, 0.8, 2.4, 1.5)}</defs>` +
  '<rect width="100%" height="100%" fill="url(#big)"/><rect width="100%" height="100%" fill="url(#small)"/>'

const CITY = ROOT + STYLE + BASE + city + '</svg>'
const STILL = ROOT + STYLE + BASE + city + glass + '</svg>'

// ---- checks: what the app refuses, or what froze its animation before --------------------

const LIMIT = 131072
const FORBIDDEN = ['@media', '<filter', 'shape-rendering']
let bad = false
for (const [name, svg] of [
  ['CITY', CITY],
  ['STILL', STILL],
]) {
  if (svg.length > LIMIT) {
    console.error(`${name} is ${svg.length} chars, over the Svg limit of ${LIMIT}`)
    bad = true
  }
  for (const word of FORBIDDEN) {
    if (svg.includes(word)) {
      console.error(`${name} contains ${word}`)
      bad = true
    }
  }
}
if (bad) process.exit(1)

fs.writeFileSync(
  out,
  '// Generated by tools/gen-scene.js: the still drawings under the shader, and the whole scene where no shader plays.\n' +
    `export const CITY = ${JSON.stringify(CITY)}\n` +
    `export const STILL = ${JSON.stringify(STILL)}\n`,
)
if (previewDir) {
  fs.writeFileSync(path.join(previewDir, 'city.svg'), CITY)
  fs.writeFileSync(path.join(previewDir, 'still.svg'), STILL)
}
console.log(`CITY ${CITY.length} chars, STILL ${STILL.length} chars`)
