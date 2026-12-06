/**
 * Aggression is derived from the Evil Mode chaos counter, not stored again.
 * One dodge adds 5%, so the bar fills after 20 dodges.
 */

export const AGGRESSION_PER_DODGE = 5;

/** Ordered low → high. `min` is the first percent that belongs to the state. */
export const AGGRESSION_STATES = [
  { key: 'calm', label: 'CALM', min: 0 },
  { key: 'suspicious', label: 'SUSPICIOUS', min: 21 },
  { key: 'alert', label: 'ALERT', min: 41 },
  { key: 'hostile', label: 'HOSTILE', min: 71 },
  { key: 'furious', label: 'FURIOUS', min: 91 },
];

/** Convert the chaos counter into a 0–100 percentage. */
export function aggressionPercent(chaosTotal) {
  const n = Number.isFinite(chaosTotal) ? chaosTotal : 0;
  return Math.max(0, Math.min(100, Math.round(n)));
}

/** Pick the state for a percentage. */
export function aggressionState(percent) {
  let state = AGGRESSION_STATES[0];
  for (const candidate of AGGRESSION_STATES) {
    if (percent >= candidate.min) state = candidate;
  }
  return state;
}
