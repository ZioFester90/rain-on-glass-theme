import type { EngineInterface, Register, ThemeResult } from 'claude-code'

import { lookFor, problems, STYLE, type Mode } from './look'
import { CITY, STILL } from './scene'

const PLUGIN = 'rain-on-glass-theme'
const ALT_CITY = 'A night city far out of focus through a window: soft discs of warm and cool light'
const ALT_STILL = `${ALT_CITY}, with raindrops on the misted glass`

const readMode = async ($: EngineInterface): Promise<Mode> =>
  (await $.store.get('mode')) === 'svg' ? 'svg' : 'shader'

// `/rain off` holds in new sessions too, until another `/rain` sets the look again.
const isOff = async ($: EngineInterface): Promise<boolean> => (await $.store.get('off')) === true

// Sets the whole look and says, in a dim transcript line, what the app answered.
const apply = async ($: EngineInterface, mode: Mode): Promise<string> => {
  const unpainted = problems.find(line => line.startsWith("Desktop won't paint"))

  if (unpainted !== undefined) {
    $.ui.log(`rain: ${unpainted}`)
  }
  let set: ThemeResult
  let note = ''

  try {
    set = await $.theme.set({ ...lookFor(mode), style: STYLE })
  } catch (error) {
    note = ` (style refused: ${String(error)})`
    set = await $.theme.set(lookFor(mode))
  }
  const line = set.isDrawn
    ? `rain: look set (${mode}), isDrawn true${note}`
    : `rain: look set (${mode}), isDrawn false: ${set.reason}${note}`
  $.ui.log(line, { to: 'debug' })

  return line
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'rain',
      description: 'Rain on Glass look: /rain shader | svg | status | on | off',
    })
    if (!(await isOff($))) {
      await apply($, await readMode($))
    }

    return next(e)
  })

  on('command.run', { command: 'rain' }, async ($, e) => {
    const arg = e.args.trim().toLowerCase()

    if (arg === 'off') {
      await $.store.set('off', true)
      await $.theme.clear()

      return { text: 'Rain on Glass is off, in new sessions too. /rain on brings it back.' }
    }
    if (await isOff($)) {
      await $.store.set('off', false)
    }
    let mode = await readMode($)

    if (arg === 'shader' || arg === 'svg') {
      mode = arg
      await $.store.set('mode', arg)
    }

    return { text: await apply($, mode) }
  })

  on('ui.render', { component: 'Backdrop' }, ($, e, next) => {
    if (e.props.plugin !== PLUGIN || (e.surface !== 'desktop' && e.surface !== 'mobile')) {
      return next(e)
    }
    const match = /^rain-(shader|svg)-\d+$/.exec(e.props.scene)

    if (match === null) {
      return next(e)
    }
    const { Shader, Svg } = $.ui.resolve(e)

    // No shader plays on mobile, and `svg` mode asks for none: the still glass, drops and all.
    if (e.surface === 'mobile' || match[1] === 'svg') {
      return <Svg source={STILL} alt={ALT_STILL} isInteractive />
    }

    // The city alone under the shader: it reads the city, blurs it, and shows it in the drops.
    return (
      <Shader module="./rain.ts">
        <Svg source={CITY} alt={ALT_CITY} isInteractive />
      </Shader>
    )
  })
}
