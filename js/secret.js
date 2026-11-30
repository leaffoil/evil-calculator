/**
 * Hidden sequence detector — completely DOM-free.
 *
 * Watches *registered* presses of one action (by default the digit 6). Six in a
 * row, each within SECRET_WINDOW_MS of the previous one, complete the sequence.
 * Any other registered action clears the streak. Dodged presses are ignored:
 * they neither advance nor reset the streak. Once complete, the detector resets
 * itself so the same sequence can toggle the mode back.
 *
 * The clock is injectable so this can be unit-tested deterministically.
 */

/** How close together the presses must be (milliseconds). */
export const SECRET_WINDOW_MS = 2000;

/**
 * @param {object} [opts]
 * @param {string} [opts.key='6']          the digit value to watch
 * @param {number} [opts.count=6]          how many presses complete the sequence
 * @param {number} [opts.windowMs=SECRET_WINDOW_MS]
 * @param {function} [opts.now=Date.now]   injectable clock
 */
export function createSequenceDetector({
  key = '6',
  count = 6,
  windowMs = SECRET_WINDOW_MS,
  now = Date.now,
} = {}) {
  let streak = 0;
  let lastAt = null;

  /** Forget everything observed so far. */
  function reset() {
    streak = 0;
    lastAt = null;
  }

  /**
   * Record a registered calculator action.
   * Call this only for presses that actually reached the calculator (a dodged
   * button press must not be passed in, so it neither counts nor resets).
   *
   * @param {{type: string, value?: string}} action
   * @returns {boolean} true exactly once when the sequence completes
   */
  function record(action) {
    const isKey = action && action.type === 'digit' && action.value === key;

    if (!isKey) {
      reset();
      return false;
    }

    const t = now();
    if (lastAt !== null && t - lastAt > windowMs) {
      // Gap too long: this press starts a fresh streak.
      streak = 0;
    }
    lastAt = t;
    streak += 1;

    if (streak >= count) {
      reset();
      return true;
    }
    return false;
  }

  return { record, reset, get streak() { return streak; } };
}
