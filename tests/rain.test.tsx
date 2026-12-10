import type { On, ThemeSetArgs } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'

import { CITY, STILL } from '../hooks/scene'

const PLUGIN = 'rain-on-glass-theme'
const GLASS = { blur: 4, tint: '#000000', opacity: 0.6 }
const DRAWN = { isDrawn: true, requestId: 'r1' } as const
const START = { cwd: 'C:/work', surface: 'desktop', isInteractive: true } as const
// /rain as the person types it at the prompt.
const RUN = (args: string) =>
  ({ command: 'rain', args, origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 80 } }) as const

// A session starting, with what the engine beneath answers its start with.
function starting(on: On) {
  on('session.start', () => ({ cwd: 'C:/work' }))
  on('command.register', () => ({ value: { command: 'rain' } }))
}

// What reaches the engine beneath when the theme is set or cleared.
function engine(on: On, refuseStyle = false) {
  const sets: ThemeSetArgs[] = []
  let clears = 0
  on('theme.set', (_, e) => {
    if (refuseStyle && e.style !== undefined) throw new Error('this build takes no style')
    sets.push(e)
    return { value: DRAWN }
  })
  on('theme.clear', () => {
    clears++
    return { value: { isDrawn: false, reason: 'cleared' } }
  })
  return { sets, last: () => sets[sets.length - 1], clears: () => clears }
}

// `owner` is the plugin that set the backdrop.
const backdrop = (scene: string, surface: 'desktop' | 'mobile' | 'terminal' | 'vscode', owner = PLUGIN) =>
  ({ plugin: PLUGIN, surface, component: 'Backdrop', props: { scene, plugin: owner, glass: GLASS } }) as const

test('a new session sets the live rain by default', async ($, on) => {
  mock.store(on)
  const seen = engine(on)
  starting(on)
  await $.session.start(START)
  const set = seen.last()
  expect(set?.backdrop).toEqual({ scene: 'rain-shader-2', glass: GLASS })
  expect(set?.style).toBeDefined()
  expect(set !== undefined && 'sound' in set).toBe(false)
})

test('/rain svg is kept, and a new session takes it', async ($, on) => {
  const kept = new Map<string, unknown>()
  on('store.get', (_, e) => ({ value: kept.get(e.key) }))
  on('store.set', (_, e) => {
    kept.set(e.key, e.value)
    return { value: undefined }
  })
  const seen = engine(on)
  starting(on)
  const { text } = await $.command.run(RUN('svg'))
  expect(text).toContain('(svg)')
  expect(kept.get('mode')).toBe('svg')
  await $.session.start(START)
  expect(seen.last()?.backdrop).toEqual({ scene: 'rain-svg-2', glass: GLASS })
  await $.command.run(RUN('shader'))
  expect(seen.last()?.backdrop).toEqual({ scene: 'rain-shader-2', glass: GLASS })
  expect(kept.get('mode')).toBe('shader')
})

test('the desktop draws the shader over the city', async ($, on) => {
  const ui = await $.ui.mount(backdrop('rain-shader-2', 'desktop'))
  const shader = await ui.find({ type: 'Shader' })
  const svg = await ui.find({ type: 'Svg' })
  // the engine hands the app the shader's path from the plugin's root
  expect(shader?.props.module).toBe('hooks/rain.ts')
  expect(svg?.props.source).toBe(CITY)
  expect(svg?.props.isInteractive).toBe(true)
  await ui.unmount()
})

test('svg mode and mobile draw the still scene', async ($, on) => {
  for (const [scene, surface] of [
    ['rain-svg-2', 'desktop'],
    ['rain-shader-2', 'mobile'],
  ] as const) {
    const ui = await $.ui.mount(backdrop(scene, surface))
    expect(await ui.find({ type: 'Shader' })).toBeUndefined()
    const svg = await ui.find({ type: 'Svg' })
    expect(svg?.props.source).toBe(STILL)
    expect(svg?.props.isInteractive).toBe(true)
    await ui.unmount()
  }
})

test("another theme's backdrop, the terminal and VS Code are left alone", async ($, on) => {
  for (const [scene, surface, owner] of [
    ['cosmos-shader-stars-3', 'desktop', 'cosmos-nebula-theme'],
    // another plugin's backdrop that happens to share the name
    ['rain-shader-2', 'desktop', 'another-theme'],
    ['rain-shader-2', 'terminal', PLUGIN],
    ['rain-shader-2', 'vscode', PLUGIN],
  ] as const) {
    const ui = await $.ui.mount(backdrop(scene, surface, owner))
    expect(await ui.find({ type: 'Shader' })).toBeUndefined()
    expect(await ui.find({ type: 'Svg' })).toBeUndefined()
    await ui.unmount()
  }
})

test('a build that refuses style still gets the look', async ($, on) => {
  mock.store(on)
  const seen = engine(on, true)
  const { text } = await $.command.run(RUN('status'))
  expect(text).toContain('style refused')
  expect(seen.last()?.backdrop).toEqual({ scene: 'rain-shader-2', glass: GLASS })
  expect(seen.last()?.style).toBeUndefined()
})

test('an unknown word changes nothing', async ($, on) => {
  mock.store(on, { mode: 'svg' })
  const seen = engine(on)
  const { text } = await $.command.run(RUN('banana'))
  expect(text).toBe('rain: look set (svg), isDrawn true')
  expect(seen.last()?.backdrop).toEqual({ scene: 'rain-svg-2', glass: GLASS })
})

test('a stored mode that makes no sense reads as the live rain', async ($, on) => {
  mock.store(on, { mode: 42 })
  const seen = engine(on)
  starting(on)
  await $.session.start(START)
  expect(seen.last()?.backdrop).toEqual({ scene: 'rain-shader-2', glass: GLASS })
})

test('/rain off clears the theme, and new sessions keep it off until /rain on', async ($, on) => {
  mock.store(on)
  const seen = engine(on)
  starting(on)
  const { text } = await $.command.run(RUN('off'))
  expect(text).toBe('Rain on Glass is off, in new sessions too. /rain on brings it back.')
  expect(seen.clears()).toBe(1)
  await $.session.start(START)
  expect(seen.sets.length).toBe(0)
  const back = await $.command.run(RUN('on'))
  expect(back.text).toBe('rain: look set (shader), isDrawn true')
  await $.session.start(START)
  expect(seen.sets.length).toBe(2)
  expect(seen.last()?.backdrop).toEqual({ scene: 'rain-shader-2', glass: GLASS })
})

test("the scenes stay within the Svg's limits", async ($, on) => {
  for (const source of [CITY, STILL]) {
    expect(source.length).toBeLessThanOrEqual(131072)
    for (const word of ['@media', '<filter', 'shape-rendering']) expect(source.includes(word)).toBe(false)
  }
})

test('the still drops are not kept off the lines of a grid', async ($, on) => {
  // A drop one to a cell, kept inside it, never sits near a cell's edge: the grid shows.
  // the drops are drawn in the glass's repeating tiles, after the city's lights
  const glass = STILL.slice(STILL.indexOf('<pattern'))
  const centers = [...glass.matchAll(/<(?:circle|ellipse) cx="([\d.]+)" cy="([\d.]+)"/g)].map(m => [Number(m[1]), Number(m[2])])
  expect(centers.length).toBeGreaterThan(300)
  const nearLine = centers.filter(([x]) => Math.min(x % 10, 10 - (x % 10)) < 1).length
  expect(nearLine / centers.length).toBeGreaterThan(0.1)
})
