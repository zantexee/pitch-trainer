// Vertical window of the pitch trace, in MIDI semitones.

export interface View {
  lo: number;
  hi: number;
}

/** Semitones shown on each side of the target when the voice is near it. */
export const ZOOM = 2;
const MARGIN = 0.7;

/** Close in on the target, widening only as far as needed to keep the recent voice on screen. */
export function traceView(target: number, recent: number[]): View {
  let lo = target - ZOOM;
  let hi = target + ZOOM;
  for (const m of recent) {
    lo = Math.min(lo, m - MARGIN);
    hi = Math.max(hi, m + MARGIN);
  }
  return { lo, hi };
}

/** Glide from the current window to the wanted one, so the zoom never jumps. */
export function easeView(cur: View | null, want: View, k = 0.15): View {
  if (!cur) return want;
  return { lo: cur.lo + (want.lo - cur.lo) * k, hi: cur.hi + (want.hi - cur.hi) * k };
}
