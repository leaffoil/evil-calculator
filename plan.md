# Evil Calculator — Stage 2: Evil Mode with Randomized Button Movement

## Overview

This stage adds an "Evil Mode" where calculator buttons randomly move/rearrange when pressed, while keeping all existing functionality intact. The implementation consists of a new DOM-free module (`js/evil.js`) with layout helpers, minimal UI changes, and CSS overrides.

---

## Architecture

### New modules

| Module | Purpose |
|---|---|
| `js/evil.js` | Dodge logic, roll weights, pity rule, layout operations (teleport/swap/validity checks). Random function is injectable for testing. |
| `js/layout.js` | Default layout data, validity checks, swap/teleport operations, cell state tracking. |

### Existing modules (unchanged)

- `js/engine.js` — pure arithmetic, no DOM
- `js/calculator.js` — input state machine, no DOM
- `js/buttons.js` — button definitions + `DEFAULT_LAYOUT`
- `js/keyboard.js` — key→action mapping, unaffected by Evil Mode
- `js/ui.js` — DOM building/rendering; accepts updated layout
- `js/main.js` — wires everything together
- `css/themes.css` — colour tokens; Evil mode overrides via `[data-mode="evil"]`
- `css/calculator.css` — layout/styling; add `[data-mode="evil"]` overrides
- `css/base.css` — reset, prefers-reduced-motion

---

## Data Model

### Grid

- 5 rows × 4 columns = 20 cells
- 19 buttons (one cell always empty)
- Buttons are single-width in Evil Mode (even "0", which is double-width in Normal Mode)

### Layout state

A `Map<string, {row, col}>` mapping button id → grid cell coordinates. The empty cell is tracked separately.

### Default layout (from `buttons.js` `DEFAULT_LAYOUT`)

```js
{
  clear:  {row: 1, col: 1}, delete:  {row: 1, col: 2}, percent:  {row: 1, col: 3}, divide:  {row: 1, col: 4},
  'digit-7': {row: 2, col: 1}, 'digit-8': {row: 2, col: 2}, 'digit-9': {row: 2, col: 3}, multiply: {row: 2, col: 4},
  'digit-4': {row: 3, col: 1}, 'digit-5': {row: 3, col: 2}, 'digit-6': {row: 3, col: 3}, subtract: {row: 3, col: 4},
  'digit-1': {row: 4, col: 1}, 'digit-2': {row: 4, col: 2}, 'digit-3': {row: 4, col: 3}, add: {row: 4, col: 4},
  'digit-0': {row: 5, col: 1, span: 2}, decimal: {row: 5, col: 3}, equals: {row: 5, col: 4},
}
```

In Evil Mode, `digit-0` becomes single-width `{row: 5, col: 1}` (or similar), freeing up one cell.

---

## Module: `js/evil.js`

### Exports

| Function | Signature | Description |
|---|---|---|
| `createEvilModule` | `(config, randomFn) => evilApi` | Factory for testable evil instance |
| `evilApi.roll` | `(layout, buttonId) => { move, newLayout, dodgeCount }` | Main: apply one dodge step; returns move type + updated layout |
| `evilApi.setPityThreshold` | `(n) => void` | Set the pity counter (default 4) |
| `evilApi.getPityCount` | `() => number` | Current consecutive dodge count |

### Internal: roll weights (configurable but default)

```js
const DEFAULT_WEIGHTS = {
  teleport: 0.60,    // to empty cell
  swap:       0.20,  // with another random button
  dodgeSeq:   0.10,  // 2-3 moves in a row, press still registers
  fake:       0.10,  // brief wiggle, press registers normally
};
```

### Pity rule

- After `PITY_THRESHOLD` (default 4) consecutive dodges, the next attempt **always** goes through (button stays put, press registers).
- Reset to 0 when a successful non-dodge move happens.
- The pity counter applies per-button or globally? The spec says "after N consecutive dodges the next attempt on **any** button goes through" — so it's a global counter.

### Layout operations

- `teleport(layout, buttonId)` — move the button to the current empty cell; return new layout + new empty cell position.
- `swap(layout, buttonId, otherId)` — swap two buttons' positions; return new layout.
- `isValidCell({row, col})` — inside 5×4 grid.
- `noOverlaps(layout)` — no two buttons share a cell, no button overlaps display.
- `layoutHas19Buttons(layout)` — exactly 19 entries.

### Injectable random

- Factory accepts `randomFn` argument. Default: `Math.random`.
- Tests can pass a seeded function (e.g., `(() => 0.25)()` or a LCG).

---

## Module: `js/layout.js`

### Exports

- `DEFAULT_LAYOUT` — re-exported from `buttons.js` (or consolidated)
- `initialLayout()` — return a fresh copy of the default layout + empty cell position
- `isValidCell(row, col)` — row in [1,5], col in [1,4]
- `layoutToStyles(layout, isEvil)` — generate inline `gridRow/gridColumn` styles for UI
- `findEmptyCell(layout)` — locate the single empty cell
- `validateLayout(layout)` — assert 19 buttons, no overlaps, all in-bounds

---

## UI Changes (`ui.js`)

Keep changes minimal:

1. **Accept mode state** — `createUI(root, { onAction, mode, setMode })` where `mode` is `'normal'` or `'evil'`, and `setMode` toggles it.
2. **Render toggle in header** — the `bar` already exists; add a `Normal / Evil` button and a small indicator (e.g., 👿 emoji or "Evil" text).
3. **When mode changes to Evil** — compute new layout (19 buttons in 20 cells, `digit-0` single-width), pass to layout engine.
4. **When mode changes back to Normal** — restore `DEFAULT_LAYOUT`, re-apply grid positions.
5. **Re-apply styles** — after any layout change, call a function that sets `button.style.gridRow` / `button.style.gridColumn` based on the current layout map.
6. **Pass layout to evil module** — `ui` passes the current layout map to the evil module so it knows valid move targets.

---

## CSS Changes

### `css/calculator.css` — Evil mode overrides

```css
[data-mode="evil"] .key {
  --key-edge: rgba(255, 0, 0, 0.3);     /* subtle red edge */
  --transition-fast: 250ms ease;         /* slightly slower moves */
}

[data-mode="evil"] .key:hover { filter: brightness(0.94); }

[data-mode="evil"] .key:active,
[data-mode="evil"] .key.evil-dodged {
  /* brief shake/red flash handled via JS class */
}
```

Add a `[data-mode="evil"]` block that subtly changes colours via CSS variables — not a full theme flip, just red accents.

### `css/themes.css` — no changes needed (Evil mode overrides tokens).

---

## main.js Wiring

```js
import { createCalculator } from './calculator.js';
import { createUI } from './ui.js';
import { attachKeyboard } from './keyboard.js';
import { createEvilModule } from './evil.js';
import { initialLayout, validateLayout } from './layout.js';

const calculator = createCalculator();
let evil = null; // initialized after UI is built
let layout = initialLayout(); // always starts normal

const ui = createUI(document.getElementById('app'), {
  onAction: handleAction,
  mode: 'normal',
  setMode: toggleEvil,   // toggles layout + mode
});

function toggleEvil() {
  if (evil === null) {
    evil = createEvilModule({ /* config */ }, Math.random);
  }
  const isEvil = document.documentElement.dataset.mode === 'evil';
  document.documentElement.dataset.mode = isEvil ? 'normal' : 'evil';
  layout = isEvil ? evil.resetLayout() : initialLayout();
  ui.setLayout(layout);  // re-apply grid positions
  ui.render(calculator.getView());
  // update UI labels/indicators
}
```

---

## Animation & Accessibility

- **FLIP-style animation**: record start `transform`, set end `transform`, let the browser animate via `transition: transform 250ms ease`. On `prefers-reduced-motion`, set `transition: none` instantly.
- **Dodge visual feedback**: add/remove `evil-dodged` class for a brief red shake/flash (300ms, then removed).
- **prefers-reduced-motion**: when the media query is active, all button moves jump instantly to the new cell; no transform animation.
- **ARIA**: buttons remain real `<button>` elements with `aria-label`. The toggle button has appropriate `aria-pressed`/`aria-label`. Chaos counter has `role="status"`.
- **Keyboard fallback**: physical keyboard input completely bypasses evil mode; `attachKeyboard` always feeds actions into the calculator normally.

---

## Chaos Counter

- Small element in the header (next to the mode toggle).
- Increments each time a dodge actually happens (not when the pity rule triggers).
- "Reset Layout" button restores the default arrangement and resets the counter.
- Accessible: `aria-label="Chaos counter"` + `role="status"`.

---

## Touch Support

- Use **pointer events** (not `mousedown`/`mouseup`).
- On `pointerdown` on a button in Evil Mode:
  1. Call `evil.roll(layout, buttonId)`.
  2. If the result is a "dodge" (teleport/swap/dodgeSeq/fake), prevent the click from registering (`event.preventDefault()` on the pointer action).
  3. If the result is "goes through" (pity rule), let the normal click happen.
- Tap anywhere on the calculator should not cause double-tap zoom: `touch-action: manipulation` is already on `.key` in `base.css`.
- Pointer events bubble correctly; we stop propagation after handling.

---

## Verification Tests (to add after implementation)

### Unit tests (`tests/evil.test.mjs`)

| Test | Purpose |
|---|---|
| Layout always remains valid (19 buttons, 20 cells, no duplicates, no out-of-bounds) | `roll` always produces valid layout |
| Roll weights behave with seeded random | With `randomFn` that always returns 0.5, the teleport path is taken |
| Pity rule triggers after N dodges | After 4 dodges, next attempt goes through |
| Reset restores default layout | `resetLayout()` returns exact copy of `DEFAULT_LAYOUT` |
| Calculation entered through Evil layout still gives correct results | Keyboard input + clicking buttons until they register |

### Browser tests (`e2e.cjs` additions)

| Test | Purpose |
|---|---|
| Clicking in Evil Mode makes buttons move | Butons actually rearrange |
| After many random clicks all buttons stay inside the card, don't overlap each other, don't overlap the display | Validity invariant |
| Toggle switches modes and restores the layout | Normal↔Evil round-trip |
| Calculations still correct in Evil Mode (by keyboard, and by clicking until they register) | Functionality preserved |
| Chaos counter increments | Counter works |
| Mobile viewport 375×667 and 320×568 with touch | Touch dodge works, no double-tap zoom, all on-screen |

---

## Build Check

- Run `npm run build:single` → verify `dist/evil-calculator.html` builds without errors.
- Run `npm test` → all 46 existing tests still pass.
- The bundle mjs requires single-line imports, `export` only before declarations, unique top-level names.
