import type { Attempt } from '../db/db';
import { dateKey } from './dates';
import { checkError, medianOf } from './noteStats';

// One singing goal, measured only on the daily no-help check: "within X cents
// without help". No deadline, and nothing happens if you don't reach it.

export interface Goal {
  /** cents */
  target: number;
  /** where you were when you set it (cents) */
  from: number;
  setTs: number;
}

/** Check notes the "now" value is taken over (three days' worth). */
export const GOAL_WINDOW = 9;
const MIN_DAYS = 3;
/** Closer than this is as good as the mic can fairly judge. */
const FLOOR = 20;

export interface GoalStatus {
  /** check notes so far */
  n: number;
  /** median distance over the last GOAL_WINDOW check notes; null until there are enough */
  now: number | null;
  /** a goal worth suggesting, a bit better than now */
  offer: number | null;
  reached: boolean;
}

export function goalStatus(attempts: Attempt[], goal: Goal | null): GoalStatus {
  const checks = attempts
    .map((a) => ({ ts: a.ts, off: checkError(a) }))
    .filter((c): c is { ts: number; off: number } => c.off != null)
    .sort((a, b) => a.ts - b.ts);
  const n = checks.length;
  const days = new Set(checks.map((c) => dateKey(new Date(c.ts)))).size;
  const now = n >= GOAL_WINDOW && days >= MIN_DAYS ? medianOf(checks.slice(-GOAL_WINDOW).map((c) => c.off)) : null;
  let offer: number | null = null;
  if (now != null) {
    const t = Math.max(FLOOR, Math.round((now * 0.85) / 5) * 5);
    if (t < now) offer = t;
  }
  // Only notes sung since the goal was set count towards reaching it.
  const since = goal ? checks.filter((c) => c.ts > goal.setTs).slice(-GOAL_WINDOW) : [];
  const reached = !!goal && since.length >= GOAL_WINDOW && medianOf(since.map((c) => c.off)) <= goal.target;
  return { n, now, offer, reached };
}
