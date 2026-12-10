import type { ThemeSetArgs, ThemeStyle } from 'claude-code'

import { makeColors } from './make-colors.js'

// A rainy night: near-black surfaces with the faint violet-blue of the city's sky, cool
// off-white text, and the warm amber of the street lights as the accent.
const made = makeColors({
  label: 'Rain on Glass',
  only: 'dark',
  roles: { accent: '#ffb36b', danger: '#ff6b6b', success: '#5fd3a0', warning: '#f2c45c', pro: '#b49cff' },
  dark: {
    gray: {
      anchors: {
        'surface-0': '#05050c',
        'surface-1': '#0a0a16',
        'surface-2': '#100f1f',
        'surface-3': '#161428',
        'text-primary': '#f1eef8',
        'text-secondary': '#cbc6dc',
        'text-muted': '#a19bb8',
      },
    },
  },
})

export const problems: string[] = made.problems

// `shader` plays the live rain over the city; `svg` shows the still glass alone.
export type Mode = 'shader' | 'svg'

// The backdrop redraws only when the scene's name changes, so the name carries the mode.
// LOOK goes up whenever a drawing changes, so an update shows after /reload-plugins.
export const LOOK = 3
export const sceneName = (mode: Mode) => `rain-${mode}-${LOOK}`

// A small blur, a black tint: a wide blur is drawn from a scaled-down copy of the backdrop
// and shows blocks and bands, and a near-black tint fades into faint vertical stripes.
export const GLASS = { blur: 4, tint: '#000000', opacity: 0.6 }

export const lookFor = (mode: Mode): ThemeSetArgs => ({
  colors: made.theme,
  backdrop: { scene: sceneName(mode), glass: GLASS },
})

// Messages sit on nearly opaque glass so the words stay readable over the rain; yours
// with a faint warm edge, like a lit window.
export const STYLE: ThemeStyle = {
  UserMessage: {
    backgroundColor: '#16121ef2',
    radius: 16,
    borderColor: '#ffb36b40',
    borderWidth: 1,
    paddingX: 14,
    paddingY: 10,
    shadow: { x: 0, y: 0, blur: 16, color: '#ff9a4a1f' },
  },
  AssistantMessage: {
    backgroundColor: '#07070dee',
    radius: 14,
    borderColor: '#ffffff12',
    borderWidth: 1,
    paddingX: 14,
    paddingY: 10,
  },
  ToolUse: { backgroundColor: '#07070dee', radius: 10, paddingX: 8 },
}
