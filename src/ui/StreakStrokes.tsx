import { addDays, dateKey } from '../engine/dates';
import type { PracticeLog } from '../engine/streaks';

// One stroke per day, taller the longer you practised. Today is the last one.

const DAYS = 40;
const FULL_MIN = 12;

export function StreakStrokes({ log }: { log: PracticeLog }) {
  const today = dateKey();
  const days = Array.from({ length: DAYS }, (_, i) => (log[addDays(today, i - DAYS + 1)] ?? 0) / 60);
  return (
    <svg className="strokes" viewBox={`0 0 ${DAYS * 8 - 4} 44`} aria-hidden="true">
      {days.map((min, i) => {
        const h = min > 0 ? 8 + 32 * Math.min(1, min / FULL_MIN) : 0;
        return <line key={i} className={`${min > 0 ? '' : 'none'} ${i === DAYS - 1 ? 'today' : ''}`} x1={i * 8 + 2} x2={i * 8 + 2} y1={42} y2={42 - h} />;
      })}
    </svg>
  );
}
