import { foldCents, freqToMidi } from '../lib/notes';
import { notesInRange, type VoiceRange } from '../lib/range';
import type { PitchSample } from '../pitch/scoring';
import type { LeverDef } from './adaptive';

// Echo: hear a short tune, sing it back. This file makes the tunes and works
// out, after you've sung, which notes you hit. Scoring looks at the whole
// phrase at once instead of waiting for note 1 before listening for note 2, so
// one missed note doesn't spoil the ones after it.

export const ECHO_LEVERS: LeverDef<unknown>[] = [{ id: 'len', label: 'Notes', steps: [2, 3, 4] }];
/** One note longer after 8 of the last 10 tunes, one shorter at 4 of 10 or fewer. */
export const ECHO_ADAPTIVE = { window: 10, minAttempts: 10, raiseAbove: 0.79, lowerBelow: 0.41 };
/** The live needle goes away once the last 3 tunes of a length were all right. */
export const ECHO_RELIABLE = 3;
export const ECHO_TOL = 50;

const MAJOR = [0, 2, 4, 5, 7, 9, 11];
const MAX_SPAN = 7;

/** A tune of `len` notes from one major scale, at most a 5th wide, neighbours always different. */
export function echoPhrase(len: number, range: VoiceRange, stretch: boolean, rand: () => number, prev?: number[] | null): number[] {
  let pool = notesInRange(range, ['chest'], stretch);
  if (pool.length < 5) pool = notesInRange(range, ['chest', 'falsetto'], stretch);
  let out: number[] = [];
  for (let tries = 0; tries < 40; tries++) {
    const key = Math.floor(rand() * 12);
    const notes = pool.filter((m) => MAJOR.includes((((m - key) % 12) + 12) % 12));
    if (notes.length < 2) continue;
    out = [notes[Math.floor(rand() * notes.length)]];
    while (out.length < len) {
      const last = out[out.length - 1];
      const next = notes.filter((m) => m !== last && Math.max(m, ...out) - Math.min(m, ...out) <= MAX_SPAN);
      if (!next.length) break;
      out.push(next[Math.floor(rand() * next.length)]);
    }
    if (out.length === len && out.join() !== prev?.join()) return out;
  }
  return out;
}

export interface SungNote {
  /** fractional MIDI */
  midi: number;
  start: number;
  ms: number;
}

/** Shorter steady stretches than this are slides between notes, not notes. */
const MIN_NOTE_MS = 160;
/** Semitones: leaving the note's middle by more than this may be a new note… */
const LEAVE = 0.7;
/** …if it lasts this long (vibrato swings back sooner). */
const LEAVE_MS = 90;
const GAP_MS = 120;

/** Split a sung phrase into its steady notes. */
export function sungNotes(samples: PitchSample[], a4: number): SungNote[] {
  const pts = samples.filter((s) => s.freq != null && s.freq > 0).map((s) => ({ t: s.t, m: freqToMidi(s.freq!, a4) }));
  const notes: SungNote[] = [];
  let seg: { t: number; m: number }[] = [];
  let away: { t: number; m: number }[] = [];
  const mid = (xs: { m: number }[]) => xs.map((x) => x.m).sort((a, b) => a - b)[xs.length >> 1];
  const close = () => {
    if (seg.length > 2) {
      const ms = seg[seg.length - 1].t - seg[0].t;
      if (ms >= MIN_NOTE_MS) notes.push({ midi: mid(seg), start: seg[0].t, ms });
    }
    seg = [];
  };
  let lastT = -Infinity;
  for (const p of pts) {
    if (p.t - lastT > GAP_MS) {
      close();
      away = [];
    }
    lastT = p.t;
    // compare with the recent part of the note, so a slow slide doesn't count as one long note
    if (!seg.length || Math.abs(p.m - mid(seg.slice(-30))) <= LEAVE) {
      seg.push(p);
      away = [];
      continue;
    }
    away.push(p);
    if (p.t - away[0].t >= LEAVE_MS) {
      close();
      // keep only the end of the move: the start of it is the slide
      seg = away.filter((x) => Math.abs(x.m - p.m) <= LEAVE);
      away = [];
    }
  }
  close();
  return notes;
}

export type NoteMark = 'ok' | 'low' | 'high' | 'missed';

export interface EchoResult {
  marks: NoteMark[];
  /** signed cents per note, whole octaves removed; null if it wasn't sung */
  cents: (number | null)[];
  /** the whole tune was sung this many octaves away */
  octave: number;
  ok: boolean;
  /** every note missed the same way by about the same amount: right shape, wrong height */
  shifted: 'low' | 'high' | null;
}

const MISS_COST = 5;
/** One long sound can stand for two neighbouring notes when it's this near (semitones), e.g. a wrong note a hair from the next one. */
const SHARE_WITHIN = 1.5;
const SHARE_MS = 400;
const SHARE_COST = 2.5;

/** Match the sung notes to the tune in order; extra sounds and missing notes are allowed. */
function align(target: number[], sung: SungNote[], shift: number): { cost: number; cents: (number | null)[] } {
  const n = target.length;
  const m = sung.length;
  const extra = (s: SungNote) => 0.4 + Math.min(2, s.ms / 500);
  const cost: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  const err = (i: number, j: number) => sung[j].midi - (target[i] + shift);
  const share = (i: number, j: number) => (i > 0 && sung[j].ms >= SHARE_MS && Math.abs(err(i, j)) <= SHARE_WITHIN ? Math.abs(err(i, j)) + SHARE_COST : Infinity);
  for (let i = 1; i <= n; i++) cost[i][0] = i * MISS_COST;
  for (let j = 1; j <= m; j++) cost[0][j] = cost[0][j - 1] + extra(sung[j - 1]);
  for (let i = 1; i <= n; i++)
    for (let j = 1; j <= m; j++)
      cost[i][j] = Math.min(cost[i - 1][j - 1] + Math.abs(err(i - 1, j - 1)), cost[i - 1][j] + Math.min(MISS_COST, share(i - 1, j - 1)), cost[i][j - 1] + extra(sung[j - 1]));
  const out: (number | null)[] = new Array<number | null>(n).fill(null);
  let i = n;
  let j = m;
  while (i > 0 && j > 0) {
    if (cost[i][j] === cost[i - 1][j - 1] + Math.abs(err(i - 1, j - 1))) {
      out[i - 1] = err(i - 1, j - 1) * 100;
      i--;
      j--;
    } else if (cost[i][j] === cost[i - 1][j] + share(i - 1, j - 1)) {
      out[i - 1] = err(i - 1, j - 1) * 100;
      i--;
    } else if (cost[i][j] === cost[i - 1][j] + MISS_COST) i--;
    else j--;
  }
  return { cost: cost[n][m], cents: out };
}

export function scoreEcho(target: number[], samples: PitchSample[], a4: number, tol = ECHO_TOL): EchoResult {
  const sung = sungNotes(samples, a4);
  let best = { octave: 0, ...align(target, sung, 0) };
  // Sung an octave up or down? Only believed when it fits clearly better.
  for (const octave of [-1, 1]) {
    const a = align(target, sung, 12 * octave);
    if (a.cost + 1 < best.cost) best = { octave, ...a };
  }
  const cents = best.cents;
  const marks = cents.map((c): NoteMark => (c == null ? 'missed' : Math.abs(c) <= tol ? 'ok' : c < 0 ? 'low' : 'high'));
  const got = cents.filter((c): c is number => c != null);
  let shifted: EchoResult['shifted'] = null;
  if (got.length === target.length && (marks.every((x) => x === 'low') || marks.every((x) => x === 'high'))) {
    if (Math.max(...got) - Math.min(...got) <= 2 * tol) shifted = marks[0] as 'low' | 'high';
  }
  return { marks, cents, octave: best.octave, ok: best.octave === 0 && marks.every((x) => x === 'ok'), shifted };
}

const SUNG_MS = 250;
const MOVED_MS = 150;

/**
 * Which note of the tune you're on while singing, for the live needle and the
 * dots. It moves on once the current note has been sung for a moment and the
 * voice has settled nearer the next one, whether or not the note was in tune.
 */
export class EchoGuide {
  idx = 0;
  private sungMs = 0;
  private movedMs = 0;
  private last: number | null = null;
  constructor(private readonly target: number[]) {}

  push(t: number, midi: number | null): number {
    const dt = this.last == null ? 0 : Math.min(50, t - this.last);
    this.last = t;
    if (midi == null) return this.idx;
    const off = (m: number) => Math.abs(foldCents((midi - m) * 100).pcCents);
    const next = this.target[this.idx + 1];
    if (next != null && off(next) < off(this.target[this.idx])) this.movedMs += dt;
    else {
      this.sungMs += dt;
      this.movedMs = 0;
    }
    if (this.sungMs >= SUNG_MS && this.movedMs >= MOVED_MS) {
      this.idx++;
      this.sungMs = this.movedMs;
      this.movedMs = 0;
    }
    return this.idx;
  }

  /** ms sung on the current note */
  get onNote(): number {
    return this.sungMs;
  }
}
