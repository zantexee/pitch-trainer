import { useEffect, useState } from 'react';
import { engine } from '../audio';
import { go } from '../lib/router';
import { openExercise } from '../lib/openExercise';
import { updateSettings, useSettings } from '../lib/settings';
import { streakNow, usePractice } from '../lib/practice';
import { weeklySummary, MODULE_LABEL, type WeeklySummary } from '../lib/weekly';
import { dateKey } from '../engine/dates';
import { repairText } from '../engine/streaks';
import { THEME_LABEL, themeFor, type Theme } from '../engine/session';
import { GoalLine } from '../ui/GoalCard';
import { Icon, type IconName } from '../ui/Icon';
import { StreakStrokes } from '../ui/StreakStrokes';
import { resumeSession, startSession } from './Session';

const MINUTES = [2, 5, 10];

// Three exercises on Home; everything else lives under "More exercises".
// `silent` ones aren't exercises themselves, so opening them doesn't turn sound on.
const open = (x: { path: string; silent?: boolean }) => (x.silent ? go(x.path) : void openExercise(x.path));
const MAIN: { path: string; icon: IconName; label: string; silent?: boolean }[] = [
  { path: '/match', icon: 'activity', label: 'Pitch Match' },
  { path: '/scales', icon: 'piano', label: 'Scales & Drone' },
  { path: '/ear', icon: 'ear', label: 'Ear training', silent: true },
];
const MORE: { path: string; label: string; sub: string; silent?: boolean }[] = [
  { path: '/echo', label: 'Echo', sub: 'Hear a short tune, sing it back' },
  { path: '/octave', label: 'Octave Jump', sub: 'Same note, another register' },
  { path: '/ladder', label: 'Scale Ladder', sub: 'Sing up and down the scale' },
  { path: '/drone', label: 'Drone', sub: 'Holds, intervals, slides' },
  { path: '/progress', label: 'Progress', sub: 'Streak, calendar, weak spots', silent: true },
  { path: '/range', label: 'Voice range', sub: 'Re-test monthly' },
];
const THEME_SUB: Record<Theme, string> = {
  octave: 'One note, two registers',
  drone: 'Long notes over a drone',
  ear: 'Short rounds, mostly listening',
  mystery: 'A bit of everything',
};

export function Home() {
  const s = useSettings();
  const practice = usePractice();
  const [week, setWeek] = useState<WeeklySummary | null>(null);
  const needsRange = !s.range;
  const today = dateKey();
  const streak = streakNow(practice);
  const theme = themeFor(today);
  const saved = s.activeSession?.date === today ? s.activeSession : null;
  const left = saved ? saved.plan.rounds.length - saved.index : 0;
  const resumable = !!saved && left > 0;
  const [more, setMore] = useState(false);

  useEffect(() => {
    void weeklySummary(practice.log).then(setWeek);
    // only on visit; the log ticks every few seconds while training
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!more) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setMore(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [more]);

  const start = async (resume: boolean) => {
    await engine.start(); // inside the tap: iOS needs this
    if (resume) resumeSession();
    else startSession(s.sessionMinutes, s.silentMode);
  };

  const unit = streak.mode === 'daily' ? 'day' : 'week';

  return (
    <main className="screen home">
      <header className="home-head">
        <h1>Pitch Trainer</h1>
        <button className="btn ghost icon push" onClick={() => go('/settings')} aria-label="Settings">
          <Icon name="settings" size={26} />
        </button>
      </header>

      <section className="today-panel">
        <div>
          <h2>{THEME_LABEL[theme]}</h2>
          <p>{THEME_SUB[theme]}</p>
        </div>
        <button className="today-streak" onClick={() => go('/progress')}>
          <StreakStrokes log={practice.log} />
          <span>{streak.current > 0 ? `${streak.current} ${unit}${streak.current === 1 ? '' : 's'} in a row` : 'No streak yet. Two minutes counts.'}</span>
        </button>
        <div className="today-length" role="group" aria-label="Session length">
          {MINUTES.map((m) => (
            <button key={m} className={s.sessionMinutes === m ? 'on' : ''} aria-pressed={s.sessionMinutes === m} onClick={() => updateSettings({ sessionMinutes: m })}>
              {m} min
            </button>
          ))}
        </div>
        <button className="today-start" onClick={() => void start(resumable)}>
          {resumable ? (
            <>
              <span>Continue</span>
              <span className="today-sub">
                {left} round{left === 1 ? '' : 's'} left
              </span>
            </>
          ) : (
            'Start'
          )}
        </button>
        {resumable && (
          <button className="today-new" onClick={() => void start(false)}>
            Start a new {s.sessionMinutes} min session instead
          </button>
        )}
      </section>

      {streak.repair && <p className="repair">{repairText(streak.repair, Date.now())}</p>}
      {streak.mode === 'daily' && !streak.todayDone && streak.current > 0 && !streak.repair && <p className="muted small">2 minutes today keeps your {streak.current}-day streak.</p>}

      <button className="switch-row" role="switch" aria-checked={s.silentMode} onClick={() => updateSettings({ silentMode: !s.silentMode })}>
        <span>
          <strong>Silent</strong>
          <span className="muted small">Ear drills only, no singing</span>
        </span>
        <span className="switch" aria-hidden="true" />
      </button>

      <nav className="rows" aria-label="Practice">
        {needsRange && (
          <button className="list-row" onClick={() => void openExercise('/range')}>
            <Icon name="mic" size={24} />
            <span>Find my range · 1 min</span>
            <Icon name="next" />
          </button>
        )}
        {MAIN.map((t) => (
          <button key={t.path} className="list-row" onClick={() => open(t)}>
            <Icon name={t.icon} size={24} />
            <span>{t.label}</span>
            <Icon name="next" />
          </button>
        ))}
        <button className="list-row" onClick={() => setMore(true)} aria-haspopup="dialog">
          <Icon name="list" size={24} />
          <span>More exercises</span>
          <Icon name="next" />
        </button>
      </nav>

      {week && (week.thisWeek.minutes > 0 || week.lastWeek.minutes > 0) && (
        <button className="week-card" onClick={() => go('/progress')}>
          <div className="week-row">
            <span>
              <strong>This week so far</strong>
            </span>
            <Icon name="next" />
          </div>
          <div className="week-stats">
            <span>
              <strong>{week.thisWeek.days}</strong> day
              {week.thisWeek.days === 1 ? '' : 's'}
            </span>
            <span>
              <strong>{week.thisWeek.minutes}</strong> min
            </span>
            {week.thisWeek.pct != null && (
              <span>
                <strong>{week.thisWeek.pct}%</strong> right
                {week.sameDays.pct != null && week.thisWeek.pct > week.sameDays.pct && <span className="up"> ↑{week.thisWeek.pct - week.sameDays.pct}</span>}
              </span>
            )}
          </div>
          {week.improved && (
            <div className="muted small">
              Most improved: {MODULE_LABEL[week.improved.module] ?? week.improved.module} {week.improved.from}% → {week.improved.to}%
            </div>
          )}
        </button>
      )}
      <GoalLine />
      {more && (
        <div className="sheet-backdrop" onClick={() => setMore(false)}>
          <div className="sheet" role="dialog" aria-modal="true" aria-label="More exercises" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-head">
              <strong>More</strong>
              <button className="btn ghost icon" onClick={() => setMore(false)} aria-label="Close">
                <Icon name="close" />
              </button>
            </div>
            <nav className="sheet-list">
              {MORE.map((m) => (
                <button key={m.path} className="mode row-mode" onClick={() => open(m)}>
                  <strong>{m.label}</strong>
                  <span className="muted small">{m.path === '/range' && needsRange ? 'Not measured yet' : m.sub}</span>
                </button>
              ))}
            </nav>
          </div>
        </div>
      )}
    </main>
  );
}
