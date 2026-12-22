import { foldCents } from '../lib/notes';
import type { Attempt } from '../db/db';

// Reading saved Pitch Match attempts: how far off a note landed, and whether a
// note is usually low, usually high or just varies. A right note in the wrong
// octave is an octave problem, not a 1200¢ tuning error, so whole octaves are
// taken out here (at read time; stored rows stay as they were).

/** The daily no-help check always uses these, whatever your practice level, so weeks compare like for like. */
export const CHECK = { tol: 50, hold: 1000, gap: 1000, timbre: 'choir' } as const;

/** First sound of a practice note: signed cents from the note, octaves removed. */
export function firstNoteError(a: Attempt): number | null {
  if (a.module !== 'pitch-match' || a.probe != null || a.firstNoteCents == null) return null;
  return foldCents(a.firstNoteCents).pcCents;
}

/** No-help check note sung under the fixed settings: distance in cents, octaves removed. */
export function checkError(a: Attempt): number | null {
  if (a.probe !== 'cold' || a.difficulty.fixed !== 1) return null;
  if (a.octaveError !== 0 && a.centsError != null) return Math.abs(foldCents(a.centsError).pcCents);
  return a.absCents ?? null;
}

export function medianOf(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

export type Tendency = 'low' | 'high' | 'varies' | 'close';

export interface NoteTendency {
  note: string;
  kind: Tendency;
  /** typical distance from the note (cents); ranks the notes */
  off: number;
  /** how many of these tries landed in another octave */
  octaveMisses: number;
}

const LAST = 10;
const MIN_TRIES = 6;
/** Cents: below this, a steady lean isn't worth mentioning. */
const LEAN = 25;
/** Share of tries that must be on the same side to call it a lean. */
const SAME_SIDE = 0.7;
/** Cents: spread around your own middle that counts as "varies". */
const SCATTER = 35;

/** Low, high, varies or close, for every note with enough recent tries. Largest error first. */
export function noteTendencies(attempts: Attempt[]): NoteTendency[] {
  const by = new Map<string, Attempt[]>();
  for (const a of attempts) {
    // singing along with a quiet doubling note says little about where you land
    if (firstNoteError(a) == null || Number(a.difficulty.doubling ?? 0) > 0) continue;
    by.set(a.target, [...(by.get(a.target) ?? []), a]);
  }
  const out: NoteTendency[] = [];
  for (const [note, all] of by) {
    const last = all.sort((a, b) => a.ts - b.ts).slice(-LAST);
    if (last.length < MIN_TRIES) continue;
    const xs = last.map((a) => firstNoteError(a)!);
    const mid = medianOf(xs);
    const side = xs.filter((x) => Math.sign(x) === Math.sign(mid)).length / xs.length;
    // half the interquartile range: one stray try doesn't count, two camps (high and low) do
    const s = [...xs].sort((a, b) => a - b);
    const scatter = (s[Math.floor(0.75 * (s.length - 1))] - s[Math.ceil(0.25 * (s.length - 1))]) / 2;
    let kind: Tendency = 'close';
    if (Math.abs(mid) > LEAN && side >= SAME_SIDE) kind = mid < 0 ? 'low' : 'high';
    else if (scatter > SCATTER) kind = 'varies';
    out.push({ note, kind, off: medianOf(xs.map(Math.abs)), octaveMisses: last.filter((a) => a.octaveError !== 0).length });
  }
  return out.sort((a, b) => b.off - a.off);
}
