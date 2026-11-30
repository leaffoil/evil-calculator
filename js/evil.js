/**
 * Evil Mode module — button dodging, layout moves, and the pity rule.
 *
 * DOM-free. Receives an injectable random function so it can be unit tested
 * with a seeded RNG.
 *
 * Layout conventions (5 rows x 4 cols = 20 cells, 19 buttons):
 *   - Every button occupies exactly one cell (digit-0 loses its double width).
 *   - Exactly one cell is empty. Buttons may only move INTO the empty cell
 *     (teleport) or swap with another button — they never overlap or leave
 *     the grid.
 */
import { DEFAULT_LAYOUT } from './layout.js';

const DEFAULT_WEIGHTS = {
  teleport: 0.60, // move to the empty cell
  swap: 0.20,     // swap with another random button
  dodgeSeq: 0.10, // move 2-3 times in a row
  fake: 0.10,     // wiggle in place; the press registers normally
};

const PITY_THRESHOLD = 4; // after N consecutive dodges the next attempt goes through

/** Build a fresh Map of the default single-width 19-button layout. */
function defaultEvilLayout() {
  const layout = {};
  for (const [id, cell] of Object.entries(DEFAULT_LAYOUT)) {
    // Drop any span: in Evil Mode every key is a single cell.
    layout[id] = { row: cell.row, col: cell.col };
  }
  // DEFAULT_LAYOUT has digit-0 at (5,1) span 2, decimal at (5,3), equals at (5,4).
  // Without the span, cell (5,2) is free — exactly one empty cell.
  return new Map(Object.entries(layout));
}

/** Find the empty cell of a Map layout. */
function emptyCellOf(layout) {
  const occupied = new Set();
  for (const cell of layout.values()) {
    occupied.add(`${cell.row}:${cell.col}`);
  }
  for (let row = 1; row <= 5; row++) {
    for (let col = 1; col <= 4; col++) {
      if (!occupied.has(`${row}:${col}`)) return { row, col };
    }
  }
  throw new Error('No empty cell found — layout has more than 19 buttons');
}

/**
 * Create the Evil Mode controller.
 *
 * @param {object} [weights] override any of the DEFAULT_WEIGHTS
 * @param {function} [randomFn] Math.random by default; inject a seeded RNG in tests
 */
export function createEvilModule(weights = {}, randomFn = Math.random) {
  const merged = { ...DEFAULT_WEIGHTS, ...weights };

  // Cumulative buckets over [0,1) in insertion order.
  const buckets = [];
  let acc = 0;
  for (const [kind, w] of Object.entries(merged)) {
    acc += w;
    buckets.push([kind, acc]);
  }

  function rollKind(r) {
    for (const [kind, upTo] of buckets) if (r < upTo) return kind;
    return 'fake';
  }

  let consecutiveDodges = 0;

  /**
   * Handle one press attempt on `buttonId` in the given layout.
   *
   * @param {Map<string, {row, col}>} layout
   * @param {string} buttonId
   * @returns {{
   *   moved: boolean,          // did the button physically dodge?
   *   registers: boolean,      // should the press count?
   *   move: string,            // 'teleport' | 'swap' | 'dodgeSeq' | 'fake' | 'goThrough'
   *   layout: Map,             // the (possibly new) layout
   *   emptyCell: {row, col},   // where the empty cell is now
   *   pityTriggered: boolean,  // the press went through because of the pity rule
   *   moves: Array<{from, to}> // per-step moves, for animation
   * }}
   */
  function roll(layout, buttonId) {
    if (!layout.has(buttonId)) {
      throw new Error(`roll: unknown button "${buttonId}"`);
    }

    // Pity rule: after PITY_THRESHOLD consecutive dodges the next attempt goes through.
    if (consecutiveDodges >= PITY_THRESHOLD) {
      consecutiveDodges = 0;
      return {
        moved: false,
        registers: true,
        move: 'goThrough',
        layout,
        emptyCell: emptyCellOf(layout),
        pityTriggered: true,
        moves: [],
      };
    }

    const kind = rollKind(randomFn());
    const empty = emptyCellOf(layout);
    const newLayout = new Map(layout);
    const moves = [];

    if (kind === 'teleport') {
      const from = { ...layout.get(buttonId) };
      newLayout.set(buttonId, { ...empty });
      moves.push({ from, to: { ...empty } });
    } else if (kind === 'swap') {
      const others = [...layout.keys()].filter((id) => id !== buttonId);
      const otherId = others[Math.floor(randomFn() * others.length)];
      const from = { ...layout.get(buttonId) };
      const otherFrom = { ...layout.get(otherId) };
      newLayout.set(buttonId, { ...otherFrom });
      newLayout.set(otherId, { ...from });
      moves.push({ from, to: { ...otherFrom }, with: otherId });
    } else if (kind === 'dodgeSeq') {
      const steps = 2 + Math.floor(randomFn() * 2); // 2 or 3
      for (let i = 0; i < steps; i++) {
        const e = emptyCellOf(newLayout);
        const from = { ...newLayout.get(buttonId) };
        newLayout.set(buttonId, { ...e });
        moves.push({ from, to: { ...e } });
      }
    } else {
      // fake: no movement, the press registers normally
    }

    // Teleport / swap / dodgeSeq are physical dodges (press does not register).
    // fake and goThrough are not.
    const dodged = kind === 'teleport' || kind === 'swap' || kind === 'dodgeSeq';
    consecutiveDodges = dodged ? consecutiveDodges + 1 : 0;

    return {
      moved: dodged,
      registers: !dodged,
      move: kind,
      layout: newLayout,
      emptyCell: emptyCellOf(newLayout),
      pityTriggered: false,
      moves,
    };
  }

  function resetLayout() {
    consecutiveDodges = 0;
    return defaultEvilLayout();
  }

  return {
    roll,
    resetLayout,
    findEmptyCell: emptyCellOf,
    get pityCounter() {
      return consecutiveDodges;
    },
    get pityThreshold() {
      return PITY_THRESHOLD;
    },
    get weights() {
      return { ...merged };
    },
    _debug: {
      get pityCounter() { return consecutiveDodges; },
      get PITY_THRESHOLD() { return PITY_THRESHOLD; },
      get weightsMerged() { return merged; },
    },
  };
}
