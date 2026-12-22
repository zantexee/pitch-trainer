import type { ReactNode } from 'react';
import type { AttemptLive } from '../pitch/attempt';
import { PitchTrace } from './PitchTrace';
import { SingStatus } from './SingStatus';

// The singing screen, shared by every exercise that shows your pitch live:
// the note in huge type, your voice against it, then one word on what to do.

interface Props {
  /** The note as big text. Leave out when the exercise names it another way. */
  note?: string;
  /** Badges or a short label next to the note. */
  aside?: ReactNode;
  a4: number;
  targetHz: number;
  state: AttemptLive | null;
  toleranceCents: number;
  holdMs: number;
  /** ears-only and no-help notes: no trace and no green until the result */
  hidden?: boolean;
}

export function SingView({ note, aside, a4, targetHz, state, toleranceCents, holdMs, hidden }: Props) {
  return (
    <div className="sing-view">
      {note && (
        <div className="sing-note">
          <span className="sing-note-name">{note}</span>
          {aside && <span className="sing-aside">{aside}</span>}
        </div>
      )}
      {hidden ? <div className="trace hidden-trace" /> : <PitchTrace a4={a4} targetHz={targetHz} toleranceCents={toleranceCents} />}
      <SingStatus state={state} toleranceCents={toleranceCents} holdMs={holdMs} hidden={hidden} />
    </div>
  );
}
