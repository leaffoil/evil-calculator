# Evil Calculator

A calculator that works. It also hides a secret mode where the buttons run away.

**Status:** Complete.

## Try it
**Live demo:** https://evil-calculator-omega.vercel.app/

It's just static files, so upload the folder to GitHub Pages or Vercel. No build step is needed.

## What it can do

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
