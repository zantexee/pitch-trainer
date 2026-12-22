import { describe, expect, it } from 'vitest';
import type { Attempt } from '../src/db/db';
import { goalStatus } from '../src/engine/goal';
import { checkError, firstNoteError, noteTendencies } from '../src/engine/noteStats';
import { buildSession, isEar, MIN_SING_ROUNDS } from '../src/engine/session';
import { addDays } from '../src/engine/dates';
import { pushRecent, recentWeakness } from '../src/engine/weights';
import { compile, makeTranslate } from '../src/i18n/translator';
import { RO } from '../src/i18n/ro';
import { rng } from './signals';

const DAY = 86400e3;
const T0 = new Date(2026, 11, 1, 12).getTime();
const at = (o: Partial<Attempt>): Attempt => ({
  ts: T0,
  module: 'pitch-match',
  target: 'C4',
  result: 'close',
  centsError: 0,
  octaveError: 0,
  settleMs: null,
  stability: null,
  difficulty: {},
  ...o,
});
const check = (day: number, off: number, i = 0) => at({ ts: T0 + day * DAY + i, probe: 'cold', absCents: off, difficulty: { fixed: 1 } });

describe('reading saved attempts', () => {
  it('takes whole octaves out', () => {
    expect(firstNoteError(at({ firstNoteCents: -1180 }))).toBeCloseTo(20);
    expect(checkError(at({ probe: 'cold', absCents: 1190, centsError: -1190, octaveError: -1, difficulty: { fixed: 1 } }))).toBeCloseTo(10);
  });
  it('compares only checks sung at the fixed settings', () => {
    expect(checkError(at({ probe: 'cold', absCents: 30 }))).toBeNull();
    expect(checkError(check(0, 30))).toBe(30);
    expect(firstNoteError(at({ probe: 'cold', firstNoteCents: 30 }))).toBeNull();
  });
});

describe('per-note tendency', () => {
  const tries = (xs: number[], o: Partial<Attempt> = {}) => xs.map((c, i) => at({ ts: T0 + i, firstNoteCents: c, ...o }));
  const kind = (xs: number[]) => noteTendencies(tries(xs))[0]?.kind;
  it('low, high, varies, close', () => {
    expect(kind([-40, -35, -50, -30, 5, -45])).toBe('low');
    expect(kind([40, 35, 50, 30, -5, 45])).toBe('high');
    expect(kind([-80, 70, -60, 90, -75, 60])).toBe('varies');
    expect(kind([70, -65, 70, -65, 70, -65, 70, -65, -65])).toBe('varies');
    expect(kind([5, -5, 3, 2, 0, 150])).toBe('close');
    expect(kind([-10, 12, 5, -8, 3, 0])).toBe('close');
  });
  it('needs 6 tries, uses the last 10, skips doubled notes', () => {
    expect(kind([-40, -40, -40, -40, -40])).toBeUndefined();
    expect(kind([...Array(10).fill(-90), ...Array(10).fill(5)])).toBe('close');
    expect(noteTendencies(tries(Array(8).fill(-40), { difficulty: { doubling: 0.35 } }))).toEqual([]);
  });
  it('an octave miss is not a tuning error', () => {
    const t = noteTendencies(tries([5, -5, 3, 2, 0, 4]).map((a, i) => (i < 2 ? { ...a, firstNoteCents: -1200, octaveError: -1 } : a)))[0];
    expect(t.kind).toBe('close');
    expect(t.octaveMisses).toBe(2);
  });
});

describe('singing goal', () => {
  const nine = (off: number, from = 0) => [0, 1, 2].flatMap((d) => [0, 1, 2].map((i) => check(from + d, off, i)));
  it('is offered after 9 check notes on 3 days, a bit better than now', () => {
    expect(goalStatus(nine(48).slice(0, 8), null)).toMatchObject({ n: 8, now: null, offer: null });
    expect(goalStatus(nine(48), null)).toMatchObject({ now: 48, offer: 40 });
    expect(goalStatus(nine(20), null).offer).toBeNull();
  });
  it('is reached only on notes sung after it was set', () => {
    const goal = { target: 40, from: 48, setTs: T0 + 2 * DAY + 100 };
    const old = nine(30);
    expect(goalStatus(old, goal).reached).toBe(false);
    expect(goalStatus([...old, ...nine(35, 3)], goal).reached).toBe(true);
    expect(goalStatus([...old, ...nine(45, 3)], goal).reached).toBe(false);
  });
});

describe('daily check in the mix', () => {
  it('every 5+ minute singing mix has a Pitch Match round while the check is pending', () => {
    const r = rng(21);
    for (let i = 0; i < 1500; i++)
      for (const minutes of [5, 10]) {
        const p = buildSession({ minutes, dateKey: addDays('2026-11-17', i % 40), rand: r, checkPending: true, warmup: i % 2 === 0, bonusChance: 0.5 });
        expect(p.rounds.some((x) => x.type === 'match' && !x.bonus)).toBe(true);
        expect(p.rounds.filter((x) => x.type !== 'warmup' && !isEar(x.type)).length).toBeGreaterThanOrEqual(MIN_SING_ROUNDS);
        for (let k = 1; k < p.rounds.length; k++) if (!p.rounds[k].bonus && !p.rounds[k - 1].bonus) expect(p.rounds[k].type).not.toBe(p.rounds[k - 1].type);
      }
  });
  it('leaves silent mixes alone', () => {
    const p = buildSession({ minutes: 10, dateKey: '2026-11-17', rand: rng(22), silent: true, checkPending: true });
    expect(p.rounds.every((x) => isEar(x.type))).toBe(true);
  });
});

describe('weak spots follow recent answers', () => {
  it('forgets old mistakes', () => {
    let recent: Record<string, boolean[]> = {};
    const allTime = { n: 100, ok: 40 };
    expect(recentWeakness(recent.P4, allTime)).toBeCloseTo(2.2);
    for (let i = 0; i < 12; i++) recent = pushRecent(recent, 'P4', true);
    expect(recent.P4).toHaveLength(10);
    expect(recentWeakness(recent.P4, allTime)).toBe(1);
  });
});

describe('new Romanian strings', () => {
  const tr = makeTranslate(compile(RO));
  it('translate in full', () => {
    expect(tr('E4: usually a bit low. Aim a touch higher.')).toBe('E4: de obicei puțin prea jos. Țintește un pic mai sus.');
    expect(tr('G3: varies, sometimes high, sometimes low. Settle on it and hold.')).toBe('G3: variază, uneori prea sus, alteori prea jos. Așază-te pe notă și ține-o.');
    expect(tr('Goal: within 40¢ without help. Now: 48¢')).toBe('Obiectiv: sub 40¢ fără ajutor. Acum: 48¢');
    expect(tr('3 notes · ±50¢')).toBe('3 note · ±50¢');
    expect(tr('2 of 3 notes')).toBe('2 din 3 note');
    expect(tr('★ Longer now: tunes of 3')).toBe('★ Mai lungi acum: melodii de 3');
    expect(tr('★ New best: 4 tunes in a row')).toBe('★ Record nou: 4 melodii la rând');
    for (const s of ["Hear it in your head. Don't hum.", 'Now sing it on “la”', 'Got the whole tune', 'Skip tune']) expect(tr(s)).not.toBe(s);
  });
});
