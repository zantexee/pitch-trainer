import { getSettings } from '../lib/settings';
import { resolveLang } from './lang';

// Dates follow the app's language, not the phone's.

function locale(): string {
  if (resolveLang(getSettings().lang) === 'ro') return 'ro-RO';
  return navigator.language?.toLowerCase().startsWith('en') ? navigator.language : 'en';
}

export const shortDate = (d: Date) => d.toLocaleDateString(locale(), { month: 'short', day: 'numeric' });

/** Every other weekday letter, Monday first, for the calendar's row labels. */
export const calendarDays = () => (resolveLang(getSettings().lang) === 'ro' ? ['L', '', 'M', '', 'V', '', 'D'] : ['M', '', 'W', '', 'F', '', 'S']);
