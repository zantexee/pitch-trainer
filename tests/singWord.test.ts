import { describe, expect, it } from 'vitest';
import type { AttemptLive } from '../src/pitch/attempt';
import { fmtCents, singWord } from '../src/ui/singWord';
import { compile, makeTranslate } from '../src/i18n/translator';
import { RO } from '../src/i18n/ro';

const live = (x: Partial<AttemptLive>): AttemptLive => ({ cents: null, folded: null, zone: null, inTolMs: 0, locked: false, justLocked: false, voiced: true, ...x }) as AttemptLive;

describe('the word on the singing screen', () => {
  it('waits for a voice', () => {
    expect(singWord(null, 50)).toEqual({ word: 'Sing', tone: 'idle', cents: null });
    expect(singWord(live({}), 50).tone).toBe('idle');
  });
  it('is only "in" (green) inside the tolerance or once locked', () => {
    expect(singWord(live({ cents: 10, zone: 'in' }), 50).tone).toBe('in');
    expect(singWord(live({ cents: 80, zone: 'close' }), 50)).toMatchObject({ word: '↓ lower', tone: 'close' });
    expect(singWord(live({ cents: -300, zone: 'off' }), 50)).toMatchObject({ word: '↑ higher', tone: 'off' });
    expect(singWord(live({ locked: true }), 50)).toMatchObject({ word: 'Locked', tone: 'in' });
  });
  it('names a wrong octave and never calls it in tune', () => {
    const w = singWord(live({ cents: -1195, zone: 'off', folded: { octave: -1, pcCents: 5 } as AttemptLive['folded'] }), 50);
    expect(w).toMatchObject({ word: 'Right note, one octave low', tone: 'close' });
  });
  it('formats cents with a real minus', () => {
    expect([fmtCents(12.4), fmtCents(-7.6), fmtCents(0.2)]).toEqual(['+12¢', '−8¢', '±0¢']);
  });
  it('is translated', () => {
    const tr = makeTranslate(compile(RO));
    for (const w of ['Sing', 'Locked', 'In tune, hold it', '↑ higher', '↓ lower']) expect(tr(w), w).not.toBe(w);
    expect(tr('40 days in a row')).toBe('40 zile la rând');
    expect(tr('1 week in a row')).toBe('1 săptămână la rând');
    expect(tr('New best: 5 tunes in a row')).toBe('Record nou: 5 melodii la rând');
  });
});
