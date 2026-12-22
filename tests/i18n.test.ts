import { describe, expect, it } from 'vitest';
import { compile, makeTranslate } from '../src/i18n/translator';
import { RO } from '../src/i18n/ro';
import { INTERVAL_INFO } from '../src/engine/intervalInfo';

const tr = makeTranslate(compile(RO));

describe('Romanian translation', () => {
  it('translates exact strings and keeps surrounding spaces', () => {
    expect(tr('Settings')).toBe('Setări');
    expect(tr(' Pause ')).toBe(' Pauză ');
    expect(tr('C4')).toBe('C4');
    expect(tr('Something not in the table')).toBe('Something not in the table');
  });
  it('fills patterns and translates their parts', () => {
    expect(tr('Round 2 of 5')).toBe('Runda 2 din 5');
    expect(tr('Right note, one octave low')).toBe('Nota corectă, o octavă mai jos');
    expect(tr('Right note, 2 octaves high')).toBe('Nota corectă, 2 octave mai sus');
    expect(tr('Sing it and hold 1.5 s')).toBe('Cânt-o și ține-o 1.5 s');
  });
  it('names every key the same way', () => {
    expect(tr('C major')).toBe('C major');
    expect(tr('Sing C major')).toBe('Cântă C major');
    expect(tr('G harmonic minor')).toBe('G minor armonic');
  });
  it('translates singing instructions in full', () => {
    expect(tr('Sing C4 in falsetto: one octave down')).toBe('Cântă C4 în falset: o octavă în jos');
    expect(tr('Start above F#3 and slide down onto it.')).toBe('Pornește deasupra lui F#3 și glisează în jos pe ea.');
    expect(tr('Start below F#3 and slide up onto it.')).toBe('Pornește sub F#3 și glisează în sus pe ea.');
    expect(tr('Start clearly below the note, then slide.')).toBe('Pornește clar sub notă, apoi glisează.');
    expect(tr('±50¢ · hold 0.5s · gap 0.3s · default range (run the range finder)')).toBe('±50¢ · ținere 0.5s · pauză 0.3s · ambitus implicit (fă testul de ambitus)');
  });
  it('handles plurals', () => {
    expect(tr('Keep going · 1 left')).toBe('Continuă · 1 rămasă');
    expect(tr('Keep going · 4 left')).toBe('Continuă · 4 rămase');
    expect(tr('1 round left')).toBe('1 rundă rămasă');
    expect(tr('3 rounds left')).toBe('3 runde rămase');
    expect(tr('2 minutes today keeps your 1-day streak.')).toBe('2 minute azi îți păstrează seria de 1 zi.');
    expect(tr('Life happens. Repair your 12-day streak with 2 more sessions (30 h left).')).toBe('Se mai întâmplă. Repară-ți seria de 12 zile cu încă 2 sesiuni (mai ai 30 h).');
  });
  it('every pattern has the same placeholders on both sides', () => {
    for (const [en, ro] of RO) {
      if (typeof ro !== 'string') continue;
      const a = (en.match(/\{\d\}/g) ?? []).sort().join();
      const b = (ro.match(/\{\d\}/g) ?? []).sort().join();
      expect(b, en).toBe(a);
    }
  });
});

describe('loose patterns', () => {
  it('never half-translate a sentence', () => {
    expect(tr('Tone: each note is short and fades out. Root drone hums the tonic underneath.')).toBe('Tone: each note is short and fades out. Root drone hums the tonic underneath.');
    expect(tr('Degrees: 1 · 5 · key of B')).toBe('Degrees: 1 · 5 · key of B');
    expect(tr('★ New best: 5 in a row')).toBe('★ Record nou: 5 la rând');
    expect(tr('Chest → Falsetto')).toBe('Piept → Falset');
    expect(tr(' · key of B')).toBe(' · tonalitatea B');
  });
  it('explains every interval in Romanian', () => {
    for (const i of Object.values(INTERVAL_INFO)) {
      expect(tr(i.full)).not.toBe(i.full);
      expect(tr(i.feel)).not.toBe(i.feel);
    }
    expect(tr('Play Minor 3rd')).toBe('Ascultă: Terță mică');
    expect(tr('1 semitone')).toBe('1 semiton');
    expect(tr('7 semitones')).toBe('7 semitonuri');
    expect(tr('3 intervals · ascending, descending')).toBe('3 intervale · ascendent, descendent');
  });
});
