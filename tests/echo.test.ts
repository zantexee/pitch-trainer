import { describe, expect, it } from 'vitest';
import { EchoGuide, echoPhrase, scoreEcho, sungNotes } from '../src/engine/echo';
import { noteToFreq } from '../src/lib/notes';
import { DEFAULT_RANGE } from '../src/lib/range';
import type { PitchSample } from '../src/pitch/scoring';
import { rng } from './signals';

interface Bit {
  /** MIDI, or null for silence */
  m: number | null;
  ms: number;
  /** slide into this note from the previous one over this long */
  slide?: number;
  vibrato?: number;
}

/** ~60 pitch readings a second, like the live tracker. */
function sing(bits: Bit[]): PitchSample[] {
  const out: PitchSample[] = [];
  let t = 0;
  let last: number | null = null;
  for (const b of bits) {
    const start = t;
    for (; t < start + b.ms; t += 16) {
      if (b.m == null) out.push({ t, freq: null });
      else {
        const k = b.slide && last != null ? Math.min(1, (t - start) / b.slide) : 1;
        const m = (last ?? b.m) + (b.m - (last ?? b.m)) * k + (b.vibrato ?? 0) * Math.sin((2 * Math.PI * 5.5 * t) / 1000);
        out.push({ t, freq: noteToFreq(m) });
      }
    }
    if (b.m != null) last = b.m;
  }
  return out;
}

const T = [57, 59, 62];

describe('Echo tunes', () => {
  it('stay in the chest range, within a 5th, in one major scale, neighbours different', () => {
    const r = rng(3);
    let prev: number[] | null = null;
    for (let i = 0; i < 600; i++) {
      const len = 2 + (i % 3);
      const p = echoPhrase(len, DEFAULT_RANGE, false, r, prev);
      expect(p).toHaveLength(len);
      expect(Math.min(...p)).toBeGreaterThanOrEqual(DEFAULT_RANGE.chest.lo);
      expect(Math.max(...p)).toBeLessThanOrEqual(DEFAULT_RANGE.chest.hi);
      expect(Math.max(...p) - Math.min(...p)).toBeLessThanOrEqual(7);
      for (let k = 1; k < len; k++) expect(p[k]).not.toBe(p[k - 1]);
      const inOneKey = Array.from({ length: 12 }, (_, key) => key).some((key) => p.every((m) => [0, 2, 4, 5, 7, 9, 11].includes((m - key + 120) % 12)));
      expect(inOneKey).toBe(true);
      expect(p.join()).not.toBe(prev?.join());
      prev = p;
    }
  });
  it('still finds a tune in a very small range', () => {
    const tiny = { low: { lo: 1, hi: 0 }, chest: { lo: 50, hi: 52 }, falsetto: { lo: 1, hi: 0 } };
    expect(echoPhrase(2, tiny, false, rng(1))).toHaveLength(2);
  });
});

describe('Echo scoring', () => {
  it('finds notes sung apart, joined by slides, and with vibrato', () => {
    expect(scoreEcho(T, sing([{ m: 57, ms: 500 }, { m: null, ms: 200 }, { m: 59, ms: 500 }, { m: null, ms: 200 }, { m: 62, ms: 500 }]), 440).ok).toBe(true);
    expect(scoreEcho(T, sing([{ m: 57, ms: 500 }, { m: 59, ms: 500, slide: 120 }, { m: 62, ms: 500, slide: 150 }]), 440).ok).toBe(true);
    expect(scoreEcho(T, sing([{ m: 57, ms: 600, vibrato: 0.5 }, { m: 59, ms: 600, slide: 80, vibrato: 0.5 }, { m: 62, ms: 700, slide: 80, vibrato: 0.5 }]), 440).ok).toBe(true);
  });
  it('separates neighbouring semitones', () => {
    const s = sing([{ m: 59, ms: 500 }, { m: 60, ms: 500, slide: 60 }]);
    expect(sungNotes(s, 440)).toHaveLength(2);
    expect(scoreEcho([59, 60], s, 440).ok).toBe(true);
  });
  it('a wrong first note does not spoil the rest', () => {
    const r = scoreEcho(T, sing([{ m: 55.8, ms: 500 }, { m: null, ms: 150 }, { m: 59, ms: 500 }, { m: 62, ms: 500, slide: 100 }]), 440);
    expect(r.marks).toEqual(['low', 'ok', 'ok']);
    expect(r.cents[0]).toBeCloseTo(-120, -1);
  });
  it('marks a missing note as missed, not the ones after it', () => {
    const r = scoreEcho([57, 62, 59], sing([{ m: 57, ms: 500 }, { m: null, ms: 150 }, { m: 59, ms: 500 }]), 440);
    expect(r.marks).toEqual(['ok', 'missed', 'ok']);
  });
  it('calls a wrong note that lands beside the next one high, not missing', () => {
    const r = scoreEcho([55, 48, 50, 51], sing([{ m: 55, ms: 500 }, { m: 48, ms: 500 }, { m: 50.7, ms: 500 }, { m: 51, ms: 500 }]), 440);
    expect(r.marks).toEqual(['ok', 'ok', 'high', 'ok']);
  });
  it('ignores a short extra sound', () => {
    const r = scoreEcho(T, sing([{ m: 50, ms: 180 }, { m: null, ms: 150 }, { m: 57, ms: 500 }, { m: 59, ms: 500, slide: 80 }, { m: 62, ms: 500, slide: 80 }]), 440);
    expect(r.ok).toBe(true);
  });
  it('tells the right shape at the wrong height, and the right tune an octave down', () => {
    const low = scoreEcho(T, sing(T.map((m) => ({ m: m - 0.8, ms: 500 }))), 440);
    expect(low.ok).toBe(false);
    expect(low.shifted).toBe('low');
    const oct = scoreEcho(T, sing(T.map((m) => ({ m: m - 12, ms: 500 }))), 440);
    expect(oct.octave).toBe(-1);
    expect(oct.marks).toEqual(['ok', 'ok', 'ok']);
    expect(oct.ok).toBe(false);
  });
  it('silence is all missed', () => {
    expect(scoreEcho(T, sing([{ m: null, ms: 2000 }]), 440).marks).toEqual(['missed', 'missed', 'missed']);
  });
});

describe('Echo live guide', () => {
  const walk = (target: number[], bits: Bit[]) => {
    const g = new EchoGuide(target);
    const seen: number[] = [];
    for (const s of sing(bits)) seen.push(g.push(s.t, s.freq == null ? null : 69 + 12 * Math.log2(s.freq / 440)));
    return { g, seen };
  };
  it('follows the voice from note to note, in tune or not', () => {
    expect(walk(T, [{ m: 57, ms: 500 }, { m: 59, ms: 500 }, { m: 62, ms: 500 }]).g.idx).toBe(2);
    expect(walk(T, [{ m: 56.4, ms: 500 }, { m: 58.6, ms: 500 }, { m: 61.4, ms: 500 }]).g.idx).toBe(2);
  });
  it('waits on the first note when you start near the second', () => {
    expect(walk(T, [{ m: 59, ms: 800 }]).g.idx).toBe(0);
  });
});
