---
name: rain-theme
description: Help with the Rain on Glass theme for the Claude desktop app. Use when the user asks how to update it, how to turn its auto-update on, what the /rain commands do, why the rain (drops, misted glass, city lights) doesn't show or doesn't move, why it looks soft on a big screen, why it stops when Claude isn't in front, or why wiping the glass with the pointer doesn't work.
---

# Rain on Glass theme

The `rain-on-glass-theme` plugin, from the marketplace of the same name
(github.com/ZioFester90/rain-on-glass-theme), draws a rainy night in the Claude desktop
app's Code tab: a city far out of focus behind a misted window, raindrops that slide down
and clear the glass, and still droplets that show the city lights upside down.

## Updating

Claude Code leaves auto-update off for marketplaces outside Anthropic's own, so a new
version of the theme doesn't arrive by itself. Tell the user how to turn it on, once:
`/plugin`, then the **Marketplaces** tab, select `rain-on-glass-theme` and turn on
auto-update. From then on, Claude Code checks within about ten minutes of the first
message in a session and says when it installed one.

To update right away, either:

- `/plugin`, **Marketplaces**, `rain-on-glass-theme`, **Update marketplace**; or
- in a terminal: `claude plugin marketplace update rain-on-glass-theme`, then
  `claude plugin update rain-on-glass-theme@rain-on-glass-theme`.

Then `/reload-plugins` in an open session, or a new session, shows it. Reinstalling is
never needed.

If the user asks you to turn auto-update on for them, it changes their Claude Code
configuration: say what you will change and wait for their yes. The `/plugin` toggle
stores it as `"autoUpdate": true` on the `rain-on-glass-theme` entry of
`~/.claude/plugins/known_marketplaces.json`. Add only that key and keep the rest of the
file as it is.

## Commands

| Command | What it does |
| --- | --- |
| `/rain status` | Sets the theme again and reports whether the app draws it |
| `/rain svg` | A still picture: the city behind misted glass with drops, no moving rain |
| `/rain shader` | The live rain again (the default) |
| `/rain off` | Clears the theme, in new sessions too |
| `/rain on` | The theme again after `/rain off` |

The choice between `svg` and `shader`, and `off`, is remembered across sessions.

## When the rain doesn't show

- Only the desktop app's Code tab draws a backdrop: not the terminal or VS Code. The
  mobile app never plays the moving rain; where it draws a backdrop, it gets the still
  picture.
- `/rain off` holds in new sessions too: `/rain on` brings the theme back.
- Only one theme is active at a time: another theme plugin can take its place.
  `/rain status` sets this one again.
- Windows: *Settings > Personalization > Colors > Transparency effects* must be on.
- In the Claude app, *Settings > Appearance > Animations* should be **System**. With
  reduced motion, or on a slow GPU, the app shows the city alone, without drops or mist.
  `/rain svg` shows the still picture with drops instead.
- `/rain status` reports `isDrawn true`, or the reason the app gives.

## When it looks soft

On a very big window (a maximized ultrawide or 4K screen) the desktop app draws the
moving backdrop at a capped resolution and scales it up, so drops and lights look a
little soft. The theme can't change that. Smaller windows stay sharp.

## When it stops

The app pauses the moving backdrop a little while after Claude stops being the active
window, to save power, and plays it again when Claude is in front. The glass picks up
where it was; nothing is wrong. The theme can't change that either.

## Wiping the glass

Pressing and dragging on the bare backdrop, outside the app's panels, wipes the mist
like a finger on a window; it fogs up again over about fifteen seconds. Presses on the
app itself (the chat, the sidebar, the prompt) never wipe anything.
