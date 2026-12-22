import { describe, expect, it } from 'vitest';
import { easeView, traceView, ZOOM } from '../src/ui/traceView';
import { weeklySummary } from '../src/lib/weekly';

describe('pitch trace zoom', () => {
  it('closes in on the target when the voice is near or silent', () => {
    expect(traceView(60, [])).toEqual({ lo: 60 - ZOOM, hi: 60 + ZOOM });
    expect(traceView(60, [59.4, 60.8])).toEqual({ lo: 60 - ZOOM, hi: 60 + ZOOM });
  });
  it('widens to keep an octave-off voice and the target on screen', () => {
    const low = traceView(60, [48]);
    expect(low.lo).toBeLessThan(48);
    expect(low.hi).toBe(60 + ZOOM);
    expect(traceView(60, [72]).hi).toBeGreaterThan(72);
  });
  it('glides towards the wanted window', () => {
    const v = easeView({ lo: 50, hi: 54 }, { lo: 60, hi: 64 });
    expect(v.lo).toBeGreaterThan(50);
    expect(v.lo).toBeLessThan(60);
    expect(easeView(null, { lo: 1, hi: 2 })).toEqual({ lo: 1, hi: 2 });
  });
});

describe('this week so far', () => {
  it('compares with the same days last week, not the whole week', async () => {
    // Tuesday 22 Dec 2026; last week was practised every day for 10 minutes
    const log = Object.fromEntries(['14', '15', '16', '17', '18', '19', '20', '21', '22'].map((d) => [`2026-12-${d}`, 600]));
    const w = await weeklySummary(log, '2026-12-22');
    expect(w.thisWeek).toMatchObject({ days: 2, minutes: 20 });
    expect(w.lastWeek).toMatchObject({ days: 7, minutes: 70 });
    expect(w.sameDays).toMatchObject({ days: 2, minutes: 20 });
  });
});
