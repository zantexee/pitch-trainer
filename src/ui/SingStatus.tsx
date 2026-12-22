import type { AttemptLive } from '../pitch/attempt';
import { fmtCents, singWord } from './singWord';
import { useSteady, useTuneScreen } from './tune';

// Under the pitch field: one big word (higher / lower / in tune) and a bar
// that fills while you hold the note. In tune, the whole screen goes green.
// The word and the line's position say the same thing without colour.

interface Props {
  state: AttemptLive | null;
  toleranceCents: number;
  holdMs: number;
  /** ears-only and no-help notes: no feedback until the result */
  hidden?: boolean;
}

export function SingStatus({ state, toleranceCents, holdMs, hidden }: Props) {
  const { word, tone, cents } = singWord(state, toleranceCents);
  const steady = useSteady(!hidden && tone === 'in');
  useTuneScreen(!hidden && (steady || !!state?.locked));
  if (hidden) {
    return (
      <div className="sing-status">
        <div className="sing-word quiet">Ears only. The result comes after.</div>
      </div>
    );
  }
  const progress = !state ? 0 : state.locked ? 1 : Math.min(1, state.inTolMs / holdMs);
  return (
    <div className={`sing-status ${tone}`}>
      <div className="sing-word" aria-live="polite">
        <span>{word}</span>
        {cents != null && tone !== 'in' && (
          <span className="sing-cents" aria-hidden="true">
            {fmtCents(cents)}
          </span>
        )}
      </div>
      <div className="hold-bar" role="progressbar" aria-label="Hold progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)}>
        <div style={{ width: `${progress * 100}%` }} />
      </div>
    </div>
  );
}
