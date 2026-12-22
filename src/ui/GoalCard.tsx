import { useEffect, useState } from 'react';
import { db, type Attempt } from '../db/db';
import { addDays, dateKey } from '../engine/dates';
import { GOAL_WINDOW, goalStatus, type Goal } from '../engine/goal';
import { go } from '../lib/router';
import { updateSettings, useSettings } from '../lib/settings';

// The singing goal: offered on Progress once there are enough no-help check
// notes, then shown there and as one line on Home. Never red, never "behind".

const SNOOZE_DAYS = 14;

export function GoalCard({ attempts }: { attempts: Attempt[] }) {
  const s = useSettings();
  const today = dateKey();
  const st = goalStatus(attempts, s.goal);
  const set = (target: number) => updateSettings({ goal: { target, from: Math.round(st.now ?? target), setTs: Date.now() }, goalSnooze: null });
  const later = () => updateSettings({ goal: null, goalSnooze: addDays(today, SNOOZE_DAYS) });

  if (s.goal)
    return (
      <section className="card">
        <h3>Singing goal</h3>
        <p>{goalText(s.goal, st.now, st.reached)}</p>
        {st.reached ? (
          <div className="row">
            {st.offer != null && st.offer < s.goal.target && (
              <button className="btn primary grow" onClick={() => set(st.offer!)}>
                Next goal: within {st.offer}¢
              </button>
            )}
            <button className="btn" onClick={later}>
              Done
            </button>
          </div>
        ) : (
          <>
            <p className="muted small">You started at {s.goal.from}¢. "Now" is your last {GOAL_WINDOW} no-help check notes.</p>
            <button className="btn ghost small" onClick={later}>
              Remove goal
            </button>
          </>
        )}
      </section>
    );

  if (s.goalSnooze && today < s.goalSnooze) return null;
  if (st.now == null) {
    if (!st.n) return null;
    return (
      <section className="card">
        <h3>Singing goal</h3>
        <p className="muted small">
          Three no-help check notes come with your first 5 or 10 minute mix each day. After {GOAL_WINDOW} of them you can set a goal ({Math.min(st.n, GOAL_WINDOW)} so far).
        </p>
      </section>
    );
  }
  if (st.offer == null) return null;
  return (
    <section className="card">
      <h3>Singing goal</h3>
      <p>Without help, you land within about {Math.round(st.now)}¢. Want a goal?</p>
      <div className="row">
        <button className="btn primary grow" onClick={() => set(st.offer!)}>
          Aim for within {st.offer}¢
        </button>
        <button className="btn" onClick={later}>
          Not now
        </button>
      </div>
    </section>
  );
}

function goalText(goal: Goal, now: number | null, reached: boolean): string {
  if (reached) return `Goal reached: within ${goal.target}¢ without help`;
  return `Goal: within ${goal.target}¢ without help${now == null ? '' : `. Now: ${Math.round(now)}¢`}`;
}

/** One line on Home while a goal is set. */
export function GoalLine() {
  const { goal } = useSettings();
  const [checks, setChecks] = useState<Attempt[] | null>(null);
  useEffect(() => {
    if (!goal) return;
    void db.attempts
      .where('module')
      .equals('pitch-match')
      .filter((a) => a.probe === 'cold')
      .toArray()
      .then(setChecks)
      .catch(() => {});
  }, [goal]);
  if (!goal || !checks) return null;
  const st = goalStatus(checks, goal);
  return (
    <button className="btn ghost goal-line" onClick={() => go('/progress')}>
      {goalText(goal, st.now, st.reached)}
    </button>
  );
}
