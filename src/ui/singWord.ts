import type { AttemptLive } from '../pitch/attempt';

export type SingTone = 'idle' | 'in' | 'close' | 'off';

/** The one line under the pitch field: what to do next, and the cents while it's not in tune. */
export function singWord(state: AttemptLive | null, toleranceCents: number): { word: string; tone: SingTone; cents: number | null } {
  if (!state) return { word: 'Sing', tone: 'idle', cents: null };
  if (state.locked) return { word: 'Locked', tone: 'in', cents: null };
  const f = state.folded;
  if (f && f.octave !== 0 && Math.abs(f.pcCents) <= 2 * toleranceCents) {
    const n = Math.abs(f.octave);
    return { word: `Right note, ${n === 1 ? 'one octave' : `${n} octaves`} ${f.octave < 0 ? 'low' : 'high'}`, tone: 'close', cents: f.pcCents };
  }
  if (state.cents == null) return { word: 'Sing', tone: 'idle', cents: null };
  if (state.zone === 'in') return { word: 'In tune, hold it', tone: 'in', cents: state.cents };
  return { word: state.cents < 0 ? '↑ higher' : '↓ lower', tone: state.zone === 'close' ? 'close' : 'off', cents: state.cents };
}

export function fmtCents(x: number): string {
  const r = Math.round(x);
  return `${r > 0 ? '+' : r < 0 ? '−' : '±'}${Math.abs(r)}¢`;
}
