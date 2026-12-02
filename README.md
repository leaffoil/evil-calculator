# Evil Calculator

A calculator that works. It also hides a secret mode where the buttons run away.

**Status:** Complete.

**Live demo:** https://evil-calculator-omega.vercel.app/


## What it can do

>>>>>>> HEAD
- Normal maths rules: `2 + 3 × 4` gives `14`.
- No rounding glitches: `0.1 + 0.2` gives `0.3`.
- Percent: `50 + 10%` gives `55`, and `50 × 10%` gives `5`.
- Press `=` again to repeat the last step: `2 + 3 = =` gives `8`.
- Dividing by zero shows a clear message, and any key clears it.
- Delete removes the last digit, or the last operator if you just typed one.
- Keyboard works: `0-9`, `.`, `+ - * /`, `Enter`, `Backspace`, `Esc`, `%`.
- Light and dark themes with a sun/moon button. Your choice is remembered, and the first visit follows your system setting.
- Works on desktop and mobile.
- Sounds are made in the browser with no audio files. There's a soft tick on key presses, and a mute button appears in the secret mode.
- The secret mode adds dodging buttons, a chaos counter, a reset button and the occasional taunt. Finding it is part of the fun, so it's not documented here.

## More features when I get drunk
=======
Browsers block ES modules on `file://`, so use a local server for the source version.
To get one file you can double-click, run `npm run build:single` and open `dist/evil-calculator.html`.

## Test it

```sh
npm test                        # unit tests (Node 20+, no packages needed)
node tests/e2e.cjs              # optional browser checks, needs Playwright and a running server
```

## Deploy

Static files only. Upload the folder to GitHub Pages, or import it into Vercel as a
static site (no framework, no build command, output directory `.`).

## How it behaves

- Standard precedence: `2 + 3 × 4 = 14`.
- Results are rounded to 15 significant digits, so `0.1 + 0.2 = 0.3`.
- `%` after `+` or `−` is a percentage of the left side (`50 + 10% = 55`);
  after `×` or `÷` or on its own it divides by 100 (`50 × 10% = 5`).
- Pressing `=` again repeats the last operation (`2 + 3 = =` gives 8).
- Dividing by zero shows "Can't divide by zero"; any key recovers.
- Delete removes the last digit, or the last operator if you just typed one.
- Keyboard: `0-9 . + - * x / = Enter Backspace Escape c %`. Enter always means equals,
  even if a button has focus. Space activates a focused button.
- There is a hidden easter-egg mode; the app otherwise behaves exactly like a normal calculator.
  (Its trigger is deliberately not documented.)
- Sound is generated with the Web Audio API (no files, no dependencies). Presses play a
  soft tick; the hidden mode adds character sounds. A speaker button toggles mute while
  that mode is active, and the choice is remembered. All sound settings — master volume,
  per-sound gains, base frequencies, pitch ranges/scales and durations — are in the
  `RECIPES` table and constants at the top of `js/sound.js`.
- The hidden mode also talks back. Short taunts react to dodges, fake-outs and the pity
  rule, and special lines mark a few chaos milestones. Messages fade on their own and
  never repeat back-to-back.

## Layout

```
index.html            page shell
css/themes.css        colour and font tokens (themes override these)
css/base.css          reset and page layout
css/calculator.css    display and keys
js/engine.js          arithmetic with precedence, no DOM
js/format.js          number formatting
js/calculator.js      input state machine, no DOM
js/buttons.js         button definitions
js/layout.js          grid constants and default layout
js/secret.js          hidden-mode sequence detector (no DOM)
js/evil.js            dodge behaviour and layout moves (no DOM)
js/sound.js           Web Audio sound effects (no audio files, no DOM)
js/taunts.js          Evil Mode taunt messages (no DOM)
js/keyboard.js        key to action mapping
js/ui.js              DOM building and rendering
js/main.js            wires it together
tests/                unit tests and browser checks (tests/e2e.cjs)
scripts/bundle.mjs    builds the single-file version
```
>>>>>>> 4e621e1 (Added taunt)
