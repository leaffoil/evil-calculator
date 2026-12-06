/**
 * DOM-free pupil motion helpers.
 *
 * Profiles are keyed by the existing aggression state. `tau` is the easing
 * time constant in ms (smaller = quicker), `reach` is the fraction of the
 * eye's free space used when tracking the cursor, and `idleReach` is the
 * smaller fraction used for idle drift.
 */

export const PUPIL_PROFILES = {
  calm: { tau: 320, reach: 0.30, idleReach: 0.18 },
  suspicious: { tau: 220, reach: 0.48, idleReach: 0.22 },
  alert: { tau: 150, reach: 0.68, idleReach: 0.26 },
  hostile: { tau: 90, reach: 0.85, idleReach: 0.30 },
  furious: { tau: 55, reach: 1.00, idleReach: 0.34 },
};

export const DEFAULT_PUPIL_PROFILE = PUPIL_PROFILES.calm;

/** Keep a pupil offset inside a circle. */
export function clampPupil(x, y, radius) {
  if (radius <= 0) return { x: 0, y: 0 };
  const length = Math.hypot(x, y);
  if (length <= radius) return { x, y };
  return { x: (x / length) * radius, y: (y / length) * radius };
}

/** Frame-rate independent easing toward a target. */
export function easePupil(current, target, tau, dt) {
  const alpha = 1 - Math.exp(-dt / tau);
  return {
    x: current.x + (target.x - current.x) * alpha,
    y: current.y + (target.y - current.y) * alpha,
  };
}

/** Randomized pause between idle drifts (1.2–3.0 s). */
export function idleDelay(random = Math.random) {
  return 1200 + random() * 1800;
}

/** Randomized idle target inside the allowed idle radius. */
export function idleTarget(random, radius) {
  const angle = random() * Math.PI * 2;
  const distance = (0.45 + random() * 0.55) * radius;
  return { x: Math.cos(angle) * distance, y: Math.sin(angle) * distance };
}
