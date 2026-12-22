import Dexie, { type EntityTable } from 'dexie';
import { DEFAULT_A4 } from '../lib/notes';
import type { Timbre } from '../audio/synth';
import type { DroneMode } from '../audio/drone';
import type { VoiceRange } from '../lib/range';
import type { AdaptiveState } from '../engine/adaptive';
import type { SavedSession } from '../engine/session';
import type { Goal } from '../engine/goal';
import type { Staircase } from '../engine/staircase';

// All local data lives in IndexedDB. Nothing is uploaded anywhere.

export interface Settings {
  a4: number;
  noiseGate: number | null;
  timbre: Timbre;
  droneMode: DroneMode;
  droneVolume: number;
  headphones: boolean;
  inputDeviceId: string | null;
  lowNoteTipShown: boolean;
  /** Measured voice range; null until the range finder has run. */
  range: VoiceRange | null;
  /** Allow notes up to 2 semitones outside the measured range. */
  stretch: boolean;
  pitchMatch: AdaptiveState | null;
  /** Drone hold challenge level: 0 = 1 s, 1 = 3 s, 2 = 5 s */
  droneHoldLevel: number;
  /** Notes Pitch Match has seen, with recent outcomes (for doubling and ears-only trials). */
  noteHistory: Record<string, boolean[]>;
  octaveJump: AdaptiveState | null;
  echo: AdaptiveState | null;
  /** recent Echo tunes per length (all notes right or not), for hiding the needle */
  echoHistory: Record<string, boolean[]>;
  /** success per register pair, e.g. "chest→falsetto" */
  octaveStats: Record<string, { n: number; ok: number }>;
  ladder: AdaptiveState | null;
  ladderTimed: boolean;
  ladderKey: 'cadence' | 'drone';
  /** note labels in Scale Ladder */
  labelMode: 'names' | 'degrees' | 'solfege';
  /** last Higher-or-lower difference, so the staircase resumes where it left off */
  hlDelta: number | null;
  /** full Higher-or-lower staircase (reversals pooled across rounds) and when it was last used */
  hlStaircase: { state: Staircase; ts: number } | null;
  /** today's unaided Pitch Match check: how many of its trials are done */
  coldCheck: { date: string; done: number } | null;
  /** singing goal on the no-help check */
  goal: Goal | null;
  /** don't suggest a goal before this day (after "Not now") */
  goalSnooze: string | null;
  /** trials per ear-drill round; 0 = unlimited */
  earRoundLength: number;
  earDegree: AdaptiveState | null;
  earInterval: AdaptiveState | null;
  earOctave: AdaptiveState | null;
  noteOfDay: { date: string; midi: number; memorisedAt: number | null; result: { cents: number | null; octave: number; ts: number } | null } | null;
  /** per scale degree / interval success, all time (Progress grids) */
  degreeStats: Record<string, { n: number; ok: number }>;
  intervalStats: Record<string, { n: number; ok: number }>;
  /** the last 10 answers per scale degree / interval: these steer weak-spot targeting */
  degreeRecent: Record<string, boolean[]>;
  intervalRecent: Record<string, boolean[]>;
  /** personal bests by key */
  bests: Record<string, number>;
  /** Daily Mix */
  sessionMinutes: number;
  /** show the countdown during sessions (hidden by default to keep drills calm) */
  showTimer: boolean;
  silentMode: boolean;
  streakMode: 'daily' | 'weekly';
  weeklyGoal: number;
  /** an unfinished Daily Mix, to continue later today */
  activeSession: SavedSession | null;
  /** first-run flow done */
  onboarded: boolean;
  /** 60 s warm-up at the start of singing sessions */
  warmup: boolean;
  /** "Voice break?" after this many minutes of singing in a day; 0 = off */
  voiceBreakMin: number;
  /** today's voice-break state: prompt again after `snoozeAt` seconds of singing */
  voiceBreak: { date: string; snoozeAt: number } | null;
  healthTipShown: boolean;
  /** Scales menu */
  scaleKey: number;
  scaleType: 'major' | 'minor' | 'harmonic' | 'melodic';
  scaleOctave: number;
  scaleNoteSound: 'tone' | 'drone';
  scaleRootDrone: boolean;
  scaleSpeed: 'slow' | 'medium' | 'fast';
  /** UI language; auto follows the phone */
  lang: 'auto' | 'en' | 'ro';
}

export const DEFAULT_SETTINGS: Settings = {
  a4: DEFAULT_A4,
  noiseGate: null,
  timbre: 'pure',
  droneMode: 'root',
  droneVolume: 0.6,
  headphones: false,
  inputDeviceId: null,
  lowNoteTipShown: false,
  range: null,
  stretch: false,
  pitchMatch: null,
  droneHoldLevel: 0,
  noteHistory: {},
  octaveJump: null,
  echo: null,
  echoHistory: {},
  octaveStats: {},
  ladder: null,
  ladderTimed: false,
  ladderKey: 'cadence',
  labelMode: 'names',
  hlDelta: null,
  hlStaircase: null,
  coldCheck: null,
  goal: null,
  goalSnooze: null,
  earRoundLength: 20,
  earDegree: null,
  earInterval: null,
  earOctave: null,
  noteOfDay: null,
  degreeStats: {},
  intervalStats: {},
  degreeRecent: {},
  intervalRecent: {},
  bests: {},
  sessionMinutes: 5,
  showTimer: false,
  silentMode: false,
  streakMode: 'daily',
  weeklyGoal: 4,
  activeSession: null,
  onboarded: false,
  warmup: false,
  voiceBreakMin: 20,
  voiceBreak: null,
  healthTipShown: false,
  scaleKey: 0,
  scaleType: 'major',
  scaleOctave: 0,
  scaleNoteSound: 'tone',
  scaleRootDrone: false,
  scaleSpeed: 'medium',
  lang: 'auto',
};

interface KV {
  key: string;
  value: unknown;
}

/** One stored attempt (used from M1 on). */
export interface Attempt {
  id?: number;
  ts: number;
  module: string;
  target: string;
  result: string;
  centsError: number | null;
  octaveError: number;
  settleMs: number | null;
  stability: number | null;
  difficulty: Record<string, number | string>;
  /** Pitch Match: median signed cents over the first 300 ms after the scoop (from Dec 2026). */
  firstNoteCents?: number | null;
  /** Pitch Match: mean |cents| after the scoop (from Dec 2026). */
  absCents?: number | null;
  /** Set on unaided check trials ('cold'); those don't move levels or note history. */
  probe?: string;
}

export const db = new Dexie('pitch-trainer') as Dexie & {
  kv: EntityTable<KV, 'key'>;
  attempts: EntityTable<Attempt, 'id'>;
};

db.version(1).stores({
  kv: 'key',
  attempts: '++id, ts, module, target',
});

export async function loadSettings(): Promise<Settings> {
  const row = await db.kv.get('settings');
  return { ...DEFAULT_SETTINGS, ...((row?.value as Partial<Settings>) ?? {}) };
}

export async function saveSettings(s: Settings): Promise<void> {
  await db.kv.put({ key: 'settings', value: s });
}

export interface RangeRecord {
  ts: number;
  range: VoiceRange;
}

export async function loadRangeHistory(): Promise<RangeRecord[]> {
  const row = await db.kv.get('rangeHistory');
  return (row?.value as RangeRecord[]) ?? [];
}

export async function addRangeRecord(range: VoiceRange): Promise<RangeRecord[]> {
  const list = [...(await loadRangeHistory()), { ts: Date.now(), range }];
  await db.kv.put({ key: 'rangeHistory', value: list });
  return list;
}

/** Small append-only lists in the kv table (threshold history etc.). */
export async function loadList<T>(key: string): Promise<T[]> {
  const row = await db.kv.get(key);
  return (row?.value as T[]) ?? [];
}

export async function appendList<T>(key: string, item: T, max = 500): Promise<T[]> {
  const list = [...(await loadList<T>(key)), item].slice(-max);
  await db.kv.put({ key, value: list });
  return list;
}

export async function putList<T>(key: string, list: T[]): Promise<void> {
  await db.kv.put({ key, value: list });
}

export async function saveAttempt(a: Omit<Attempt, 'id'>): Promise<void> {
  try {
    await db.attempts.add(a);
  } catch {
    /* storage full or blocked: training still works */
  }
}

/** Ask the browser not to evict our data under storage pressure. */
export async function requestPersistence(): Promise<boolean | null> {
  try {
    if (!navigator.storage?.persist) return null;
    if (await navigator.storage.persisted()) return true;
    return await navigator.storage.persist();
  } catch {
    return null;
  }
}
