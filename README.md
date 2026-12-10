# Rain on Glass Theme

A lo-fi rainy-night theme for the **Claude desktop app** (Code tab).

![Rain on Glass Theme](assets/preview.png)

A city at night, far out of focus, behind a misted window. Big raindrops slide down the
glass in little spurts, leaving a trail of tiny droplets and a clear path where the
lights show sharper, until the glass slowly mists up again. Still droplets land, stay a
while and dry, each a small lens that shows the city upside down, and a faint rain falls
outside. Panels sit on lightly frosted dark glass and messages on near-opaque bubbles
with a warm border, so text stays easy to read.

Press and drag on the bare backdrop to wipe the glass with your finger.

## Install

In the Claude desktop app, type this in a Code tab session:

```
/plugin install rain-on-glass-theme --marketplace ZioFester90/rain-on-glass-theme
```

Answer `y` to add the marketplace, then pick the **user** scope so the theme applies
to every session. Or, from a terminal:

```
claude plugin install rain-on-glass-theme --marketplace ZioFester90/rain-on-glass-theme
```

Open a new session (or send a message in an open one) to see it. Only one theme can be
active at a time, so turn off any other theme plugin first.

Then turn on auto-update, as [Updating](#updating) shows: without it, new versions of
the theme never reach you.

## Updating

New versions don't reach you on their own: Claude Code leaves auto-update off for
marketplaces outside Anthropic's own. To turn it on, once:

1. In a Code tab session, run `/plugin` and open the **Marketplaces** tab.
2. Select `rain-on-glass-theme` and turn on auto-update.

From then on, Claude Code checks for a new version within about ten minutes of your first
message in a session and tells you when it installs one. Run `/reload-plugins`, or open a
new session, to see it.

To update by hand instead, pick **Update marketplace** in the same menu, or run these in
a terminal:

```
claude plugin marketplace update rain-on-glass-theme
claude plugin update rain-on-glass-theme@rain-on-glass-theme
```

You never need to reinstall. You can also just ask Claude: the plugin comes with a short
help skill on updating and troubleshooting the theme.

## Commands

| Command | What it does |
| --- | --- |
| `/rain status` | Sets the theme again and reports whether the app draws it |
| `/rain svg` | A still picture: the city behind misted glass with drops, no moving rain |
| `/rain shader` | The live rain again (the default) |
| `/rain off` | Clears the theme, back to the app's own look, in new sessions too |
| `/rain on` | The theme again after `/rain off` |

Your choice between `svg` and `shader`, and `off`, is remembered across sessions.

## Requirements

- The Claude desktop app, Code tab. The terminal and VS Code draw no backdrop, and the
  mobile app never plays the moving rain (where it draws a backdrop, it gets the still
  picture).
- A recent Claude Code, with Shader backdrops and message styles. Built and tested on
  v2.1.341; check yours with `/status`.
- A GPU for the moving rain. The shader is light enough for most; on a GPU the app finds
  too slow, or with reduced motion turned on, the app shows the city alone, out of focus,
  without drops. `/rain svg` shows the still picture with drops instead.

### If you don't see it

- **Windows:** turn on *Settings > Personalization > Colors > Transparency effects*.
  With it off, the app's panels cover the backdrop completely.
- In the Claude app, *Settings > Appearance > Animations* should be **System** (not reduced).
- Run `/rain status`: it reports `isDrawn true`, or the reason the app gives for not drawing.

### On a very big window

The drops keep the same size in every window: a wider window shows more glass, not bigger
drops. The city behind fills the window, so its lights grow with it. The desktop app caps
how many pixels the moving backdrop may use. On a very big window, such as a maximized
ultrawide or 4K screen, it draws the rain at a lower resolution and scales it up, so it
looks a little soft. Smaller windows stay sharp.

### When Claude isn't in front

The app pauses the moving backdrop a little while after Claude stops being the active
window, and plays it again when you come back. The rain picks up where it was.

## What it runs

Everything is local. The plugin sends nothing and fetches nothing: no network calls,
no data collection, no files read or written. It only:

- sets the app's theme (colors, backdrop and message style) when a session starts;
- registers the `/rain` command and remembers your one choice (shader or SVG) in the
  plugin's own store;
- draws the backdrop: a vector scene (`hooks/scene.ts`) under a GPU shader
  (`hooks/rain.ts`) that the app compiles and plays itself. The shader reads where you
  press on the bare backdrop, only to wipe the glass there;
- adds a help skill (`skills/rain-theme/SKILL.md`): plain text Claude reads when you ask
  about the theme. It tells Claude to ask you before changing any setting.

## Files

| Path | What it is |
| --- | --- |
| `hooks/register.tsx` | The theme: `/rain`, the backdrop for each surface |
| `hooks/look.ts` | Colors, glass and message style |
| `hooks/rain.ts` | The shader: mist, sliding drops and trails, still droplets, rain outside |
| `hooks/scene.ts` | The vector city, and the still picture with drops, generated |
| `hooks/make-colors.js` | Claude Code's own palette helper from its mod kit, copied unchanged |
| `skills/rain-theme/SKILL.md` | The help skill: updating, `/rain`, troubleshooting |
| `tests/rain.test.tsx` | Tests for the command and the backdrop: `claude plugin test .` |
| `tools/gen-scene.js` | Regenerates `hooks/scene.ts`: `node tools/gen-scene.js hooks/scene.ts` |

## License

MIT, see [LICENSE](LICENSE). `hooks/make-colors.js` and `hooks/make-colors.d.ts` come
from Claude Code's mod kit and are not covered by this license.
