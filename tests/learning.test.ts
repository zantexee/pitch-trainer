import { describe, expect, it } from 'vitest';
import { buildSession, isEar, SING_TYPES, themeFor, themeWeights, EAR_TYPES, MIN_SING_ROUNDS } from '../src/engine/session';
import { newStaircase, resumeStaircase, stepStaircase, STAIRCASE_STALE_MS, upsertDailyPoint } from '../src/engine/staircase';
import { scoreAttempt, type PitchSample } from '../src/pitch/scoring';
import { addDays } from '../src/engine/dates';
import { rng } from './signals';

const hz = (target: number, c: number) => target * Math.pow(2, c / 1200);

describe('first-note accuracy', () => {
  it('measures the 300 ms right after the scoop, before the singer corrects', () => {
    const target = 261.63;
    const samples: PitchSample[] = [];
    // silence, then a scoop, then 300 ms at +40¢, then steering onto the note
    for (let t = 0; t < 100; t += 16) samples.push({ t, freq: null });
    for (let t = 100; t < 2000; t += 16) {
      const since = t - 100;
      const c = since < 150 ? -150 : since < 450 ? 40 : 0;
      samples.push({ t, freq: hz(target, c) });
    }
    const s = scoreAttempt(samples, target, { toleranceCents: 25, holdMs: 500 });
    expect(s.locked).toBe(true);
    expect(s.firstNoteCents).toBeCloseTo(40, 0);
  });
  it('is null when the sound is too short', () => {
    const samples: PitchSample[] = [0, 16, 32, 48, 160].map((t) => ({ t, freq: 220 }));
    expect(scoreAttempt(samples, 220).firstNoteCents).toBeNull();
  });
});

describe('staircase', () => {
  it('with x0.75 / x1.5 steps settles near 76.5% correct, not 70.7%', () => {
    const r = rng(7);
    // listener: chance at tiny differences, near-perfect at large ones
    const pCorrect = (d: number) => 0.5 + 0.5 * (1 - Math.exp(-Math.pow(d / 10, 1.5)));
    let s = newStaircase();
    let ok = 0;
    let n = 0;
    for (let i = 0; i < 40000; i++) {
      const correct = r() < pCorrect(s.delta);
      if (i > 2000) {
        n++;
        if (correct) ok++;
      }
      s = stepStaircase(s, correct);
    }
    expect(ok / n).toBeGreaterThan(0.74);
    expect(ok / n).toBeLessThan(0.79);
  });
  it('keeps reversals across visits, and starts fresh after 3 days away', () => {
    let s = newStaircase();
    for (const c of [true, true, false, true, true, true, true, false, false, true, true]) s = stepStaircase(s, c);
    expect(s.reversals.length).toBeGreaterThan(0);
    const now = 1_800_000_000_000;
    expect(resumeStaircase({ state: s, ts: now - 3600e3 }, now, null)).toEqual(s);
    const fresh = resumeStaircase({ state: s, ts: now - STAIRCASE_STALE_MS - 1 }, now, null);
    expect(fresh.reversals).toEqual([]);
    expect(fresh.delta).toBe(s.delta);
    expect(resumeStaircase(null, now, 42).delta).toBe(42);
  });
  it('keeps one chart point per day', () => {
    const day = (ts: number) => new Date(ts).toISOString().slice(0, 10);
    const d0 = Date.UTC(2026, 11, 21, 9);
    let pts: { ts: number; threshold: number }[] = [];
    pts = upsertDailyPoint(pts, { ts: d0, threshold: 20 }, day);
    pts = upsertDailyPoint(pts, { ts: d0 + 3600e3, threshold: 15 }, day);
    pts = upsertDailyPoint(pts, { ts: d0 + 86400e3, threshold: 12 }, day);
    expect(pts.map((p) => p.threshold)).toEqual([15, 12]);
  });
});

describe('Ear Day balance', () => {
  it('is about 45% singing by weight', () => {
    const w = themeWeights('ear', () => 0.5);
    const sing = SING_TYPES.reduce((a, t) => a + w[t], 0);
    const ear = EAR_TYPES.reduce((a, t) => a + w[t], 0);
    expect(sing / (sing + ear)).toBeGreaterThan(0.4);
    expect(sing / (sing + ear)).toBeLessThan(0.5);
  });
  it('has at least 2 singing rounds in any non-silent session of 5+ minutes, without back-to-back repeats', () => {
    const r = rng(11);
    let earDays = 0;
    for (let i = 0; i < 400; i++) {
      const key = addDays('2026-11-17', i);
      if (themeFor(key) === 'ear') earDays++;
      for (const minutes of [5, 10]) {
        const p = buildSession({ minutes, dateKey: key, rand: r, bonusChance: 0.5, warmup: i % 2 === 0 });
        const sing = p.rounds.filter((x) => (SING_TYPES as string[]).includes(x.type)).length;
        expect(sing).toBeGreaterThanOrEqual(MIN_SING_ROUNDS);
        // (a bonus round may sit next to its own type; that's older behaviour, not checked here)
        for (let k = 1; k < p.rounds.length; k++) if (!p.rounds[k].bonus && !p.rounds[k - 1].bonus) expect(p.rounds[k].type).not.toBe(p.rounds[k - 1].type);
      }
    }
    expect(earDays).toBeGreaterThan(50);
  });
  it('leaves silent sessions ear-only', () => {
    const r = rng(12);
    const p = buildSession({ minutes: 10, dateKey: '2026-11-17', rand: r, silent: true, bonusChance: 0 });
    expect(p.rounds.every((x) => isEar(x.type))).toBe(true);
  });
});
