import {
  Activity,
  ArrowDownRight,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Ear,
  Gift,
  Headphones,
  Infinity as InfinityIcon,
  List,
  Mic,
  Music,
  Pause,
  Piano,
  Play,
  RotateCcw,
  Settings2,
  Shuffle,
  Square,
  Volume2,
  X,
  type LucideIcon,
} from 'lucide-react';
import { go } from '../lib/router';

// One set of line icons for the whole app (no emoji: they look different on
// every phone). Icons are decoration; the button's text or aria-label names it.

const ICONS = {
  activity: Activity,
  up: ArrowUpRight,
  down: ArrowDownRight,
  back: ChevronLeft,
  next: ChevronRight,
  ear: Ear,
  gift: Gift,
  headphones: Headphones,
  drone: InfinityIcon,
  list: List,
  mic: Mic,
  note: Music,
  pause: Pause,
  piano: Piano,
  play: Play,
  replay: RotateCcw,
  settings: Settings2,
  shuffle: Shuffle,
  stop: Square,
  volume: Volume2,
  close: X,
} satisfies Record<string, LucideIcon>;

export type IconName = keyof typeof ICONS;
const SOLID = new Set<IconName>(['play', 'pause', 'stop']);

export function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  const C = ICONS[name];
  return <C className="icon-svg" size={size} strokeWidth={2} fill={SOLID.has(name) ? 'currentColor' : 'none'} aria-hidden="true" />;
}

/** The chevron at the top left of every screen. */
export function BackButton({ to = '/', label = 'Back to Home' }: { to?: string; label?: string }) {
  return (
    <button className="back-btn" onClick={() => go(to)} aria-label={label}>
      <Icon name="back" size={26} />
    </button>
  );
}
