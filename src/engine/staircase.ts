// Adaptive staircase for pitch discrimination (Higher or lower?).
// 2-down / 1-up with equal steps converges on ~70.7% correct. Our steps are
// unequal (x0.75 down, x1.5 up), which moves the balance point to where
// p² · ln(1/0.75) = (1 − p²) · ln(1.5), i.e. p ≈ 76.5% correct. Steps are
// multiplicative so the staircase moves quickly from 100¢ down to a few cents.

export interface Staircase {
  /** current difference in cents */
  delta: number;
  /** consecutive correct answers at this level */
  streak: number;
  /** last direction moved: -1 down (harder), +1 up (easier), 0 none */
  lastDir: -1 | 0 | 1;
  /** deltas at which the direction reversed */
  reversals: number[];
  trials: number;
}

export interface StaircaseConfig {
  start: number;
  min: number;
  max: number;
  down: number; // factor on success (harder)
  up: number; // factor on miss (easier)
  /** reversals averaged for the threshold estimate */
  reversalsForEstimate: number;
}

export const DEFAULT_STAIRCASE: StaircaseConfig = { start: 100, min: 1, max: 300, down: 0.75, up: 1.5, reversalsForEstimate: 6 };

export function newStaircase(cfg: StaircaseConfig = DEFAULT_STAIRCASE, start = cfg.start): Staircase {
  return { delta: start, streak: 0, lastDir: 0, reversals: [], trials: 0 };
}

export function stepStaircase(s: Staircase, correct: boolean, cfg: StaircaseConfig = DEFAULT_STAIRCASE): Staircase {
  let { delta, streak, lastDir } = s;
  const reversals = [...s.reversals];
  let dir: -1 | 0 | 1 = 0;
  if (correct) {
    streak++;
    // Before the first reversal, move down after every correct answer to get there fast.
    if (streak >= 2 || reversals.length === 0) {
      dir = -1;
      streak = 0;
    }
  } else {
    dir = 1;
    streak = 0;
  }
  if (dir !== 0) {
    if (lastDir !== 0 && dir !== lastDir) reversals.push(delta);
    delta = dir < 0 ? delta * cfg.down : delta * cfg.up;
    delta = Math.min(cfg.max, Math.max(cfg.min, delta));
    lastDir = dir;
  }
  return { delta, streak, lastDir, reversals, trials: s.trials + 1 };
}

/** Threshold estimate: geometric mean of the last few reversals (null until enough). */
export function thresholdEstimate(s: Staircase, cfg: StaircaseConfig = DEFAULT_STAIRCASE): number | null {
  const r = s.reversals.slice(-cfg.reversalsForEstimate);
  if (r.length < 4) return null;
  return Math.exp(r.reduce((a, b) => a + Math.log(b), 0) / r.length);
}

/** After this long away, start a fresh set of reversals (the old ones no longer describe you). */
export const STAIRCASE_STALE_MS = 3 * 86400e3;

/**
 * Resume a saved staircase so reversals pool across rounds and visits.
 * After 3 days away it starts fresh reversals, but from the last difference.
 */
export function resumeStaircase(
  saved: { state: Staircase; ts: number } | null,
  now: number,
  fallbackDelta: number | null,
  cfg: StaircaseConfig = DEFAULT_STAIRCASE,
): Staircase {
  if (saved && now - saved.ts < STAIRCASE_STALE_MS) return saved.state;
  return newStaircase(cfg, saved?.state.delta ?? fallbackDelta ?? cfg.start);
}

/** Add a threshold point, keeping one point per day (the latest estimate wins). */
export function upsertDailyPoint<P extends { ts: number }>(points: P[], point: P, dayOf: (ts: number) => string, max = 500): P[] {
  const last = points[points.length - 1];
  const base = last && dayOf(last.ts) === dayOf(point.ts) ? points.slice(0, -1) : points;
  return [...base, point].slice(-max);
}
