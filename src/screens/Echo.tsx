import { useEffect, useRef, useState } from 'react';
import { engine, live } from '../audio';
import { playNote } from '../audio/synth';
import { saveAttempt } from '../db/db';
import { initialState, leverValue, recordOutcome } from '../engine/adaptive';
import { ECHO_ADAPTIVE, ECHO_LEVERS, ECHO_RELIABLE, ECHO_TOL, EchoGuide, echoPhrase, scoreEcho, type EchoResult, type NoteMark } from '../engine/echo';
import { nextRun } from '../lib/bests';
import { useAutoStart, useEmbed } from '../lib/embed';
import { freqToMidi, midiToName, noteToFreq } from '../lib/notes';
import { DEFAULT_RANGE } from '../lib/range';
import { go } from '../lib/router';
import { getSettings, updateSettings, useSettings } from '../lib/settings';
import { useEngineStatus } from '../lib/useEngine';
import { sleep } from '../modules/listen';
import { useSingingMic } from '../modules/useSingingMic';
import { LiveAttempt, type AttemptLive } from '../pitch/attempt';
import type { PitchSample } from '../pitch/scoring';
import { CentsNeedle } from '../ui/CentsNeedle';
import { Dock } from '../ui/Dock';
import { MicGate } from '../ui/MicGate';
import { MISS_MS } from '../ui/ResultCard';

// Echo: a short tune plays, you keep it in your head for a moment, then sing
// the whole of it back on "la". Adults miss about twice as many notes in short
// patterns as on single notes (Demorest & Pfordresher 2015), and no other
// exercise asks for more than one note from memory.

const NOTE_S = 0.6;
const NOTE_GAP_S = 0.1;
const GAP_MS = 1000;
const LOCK_MS = 400;
/** Silence that ends the tune. */
const SILENCE_MS = 1300;
/** Enough of the last note, in tune or not. */
const LAST_NOTE_MS = 1000;
const HIT_MS = 2300;

type Phase = 'ready' | 'hear' | 'gap' | 'sing' | 'result' | 'paused';

interface Trial {
  notes: number[];
  help: boolean;
  /** same tune again after a result: logged, but doesn't move the level */
  retry: boolean;
}

// Same words as the needle: they say what to do, not what went wrong.
const MARK_TEXT: Record<NoteMark, string> = { ok: '✓', low: '↑ higher', high: '↓ lower', missed: 'not heard' };

function headline(r: EchoResult): string {
  if (r.ok) return 'Got the whole tune';
  if (r.marks.every((m) => m === 'missed')) return "Couldn't hear the tune. Try a bit louder.";
  if (r.octave !== 0 && r.marks.every((m) => m === 'ok')) return r.octave < 0 ? 'Right tune, sung an octave low' : 'Right tune, sung an octave high';
  if (r.shifted) return r.shifted === 'low' ? 'Right shape, but all of it a bit low' : 'Right shape, but all of it a bit high';
  return `${r.marks.filter((m) => m === 'ok').length} of ${r.marks.length} notes`;
}

export function Echo() {
  const s = useSettings();
  const mic = useSingingMic();
  const status = useEngineStatus();
  const embed = useEmbed();
  const [phase, setPhase] = useState<Phase>('ready');
  const [trial, setTrial] = useState<Trial | null>(null);
  const [at, setAt] = useState(0);
  const [liveState, setLiveState] = useState<AttemptLive | null>(null);
  const [result, setResult] = useState<EchoResult | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [auto, setAuto] = useState(true);
  const [tally, setTally] = useState({ n: 0, ok: 0 });
  const abort = useRef<AbortController | null>(null);
  const prev = useRef<number[] | null>(null);
  const run = useRef(0);

  const len = leverValue(ECHO_LEVERS, s.echo ?? initialState(ECHO_LEVERS), 'len') as number;

  // Pause on interruptions (call, Siri, lock screen).
  useEffect(() => {
    if (status !== 'running' && phase !== 'ready' && phase !== 'paused') {
      abort.current?.abort();
      setPhase('paused');
    }
  }, [status, phase]);
  useEffect(() => () => abort.current?.abort(), []);

  const next = useRef(() => {});
  next.current = () => void runTrial();
  const autoMs = result?.ok ? HIT_MS : MISS_MS + 500; // a few notes to read
  useEffect(() => {
    if (phase !== 'result' || !auto) return;
    const id = setTimeout(() => next.current(), autoMs);
    return () => clearTimeout(id);
  }, [phase, auto, autoMs]);

  /** Play the tune; returns ms until it has faded out. */
  function play(notes: number[]): number {
    const a4 = getSettings().a4;
    const t0 = engine.now + 0.05;
    let end = t0;
    notes.forEach((m, i) => {
      const v = playNote(engine, m, a4, { timbre: 'choir', steady: true, duration: NOTE_S, release: 0.15, when: t0 + i * (NOTE_S + NOTE_GAP_S) });
      end = v.endTime ?? end;
    });
    return Math.max(0, (end - engine.now) * 1000);
  }

  function makeTrial(): Trial {
    const st = getSettings();
    const n = leverValue(ECHO_LEVERS, st.echo ?? initialState(ECHO_LEVERS), 'len') as number;
    const notes = echoPhrase(n, st.range ?? DEFAULT_RANGE, st.stretch, Math.random, prev.current);
    const last = (st.echoHistory[n] ?? []).slice(-ECHO_RELIABLE);
    return { notes, help: !(last.length === ECHO_RELIABLE && last.every(Boolean)), retry: false };
  }

  async function runTrial(again?: Trial) {
    abort.current?.abort();
    const ac = new AbortController();
    abort.current = ac;
    const t = again ? { ...again, retry: true } : makeTrial();
    if (!t.notes.length) return;
    prev.current = t.notes;
    setTrial(t);
    setResult(null);
    setMsg(null);
    setLiveState(null);
    setAt(0);
    setAuto(true);
    try {
      setPhase('hear');
      await sleep(play(t.notes), ac.signal);
      setPhase('gap');
      await sleep(GAP_MS, ac.signal);
      setPhase('sing');
      const samples = await listenTune(t, ac.signal);
      finish(t, scoreEcho(t.notes, samples, getSettings().a4));
    } catch {
      /* aborted */
    }
  }

  /** Record until the tune has been sung: the last note is done, you stop, or time runs out. */
  function listenTune(t: Trial, signal: AbortSignal): Promise<PitchSample[]> {
    const a4 = getSettings().a4;
    const hz = t.notes.map((m) => noteToFreq(m, a4));
    const guide = new EchoGuide(t.notes);
    const samples: PitchSample[] = [];
    const attempt = (i: number) => new LiveAttempt(hz[i], { toleranceCents: ECHO_TOL, holdMs: LOCK_MS });
    let cur = attempt(0);
    const maxMs = 4000 + t.notes.length * 2500;
    live.target = Math.min(...hz);
    return new Promise((resolve, reject) => {
      const t0 = performance.now();
      let lastVoiced: number | null = null;
      const stop = () => {
        unsub();
        clearInterval(timer);
        signal.removeEventListener('abort', onAbort);
        live.target = null;
      };
      const onAbort = () => {
        stop();
        reject(new DOMException('aborted', 'AbortError'));
      };
      signal.addEventListener('abort', onAbort);
      const unsub = live.subscribe((f) => {
        if (f.ignored) return;
        const freq = f.out.freq;
        samples.push({ t: f.t, freq });
        if (freq != null) lastVoiced = f.t;
        const before = guide.idx;
        const i = guide.push(f.t, freq == null ? null : freqToMidi(freq, a4));
        if (i !== before) {
          cur = attempt(i);
          setAt(i);
        }
        setLiveState(cur.push(f.t, freq));
      });
      const timer = setInterval(() => {
        const now = performance.now();
        const lastNote = guide.idx === t.notes.length - 1;
        const done = lastNote && (cur.locked || guide.onNote >= LAST_NOTE_MS);
        if (done || (lastVoiced != null && now - lastVoiced > SILENCE_MS) || now - t0 > maxMs) {
          stop();
          resolve(samples);
        }
      }, 30);
    });
  }

  function finish(t: Trial, r: EchoResult) {
    const st = getSettings();
    const n = t.notes.length;
    let note: string | null = null;
    if (!t.retry) {
      const { state, change } = recordOutcome(st.echo ?? initialState(ECHO_LEVERS), ECHO_LEVERS, r.ok, ECHO_ADAPTIVE);
      updateSettings({ echo: state, echoHistory: { ...st.echoHistory, [n]: [...(st.echoHistory[n] ?? []), r.ok].slice(-10) } });
      if (change) note = `${change.dir > 0 ? 'Longer now: tunes of' : 'Shorter now: tunes of'} ${ECHO_LEVERS[0].steps[change.to]}`;
    }
    const ts = Date.now();
    t.notes.forEach((m, i) =>
      void saveAttempt({
        ts: ts + i,
        module: 'echo',
        target: midiToName(m),
        result: r.marks[i] === 'ok' && r.octave === 0 ? 'success' : r.marks[i] === 'ok' ? 'octave' : r.marks[i],
        centsError: r.cents[i],
        octaveError: r.octave,
        settleMs: null,
        stability: null,
        difficulty: { len: n, pos: i + 1, help: t.help ? 1 : 0, retry: t.retry ? 1 : 0 },
      }),
    );
    let best: string | null = null;
    if (!t.retry) {
      const b = nextRun(run.current, r.ok, 'run:echo');
      run.current = b.run;
      if (b.best) best = `New best: ${b.run} tunes in a row`;
      setTally((x) => ({ n: x.n + 1, ok: x.ok + (r.ok ? 1 : 0) }));
    }
    embed?.report({ ok: r.ok, best });
    setMsg(best ?? note);
    setResult(r);
    setPhase('result');
  }

  useAutoStart(mic.status === 'ready', () => void runTrial());
  useEffect(() => {
    if (embed && status === 'running' && phase === 'paused') void runTrial();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status]);

  const instruction =
    phase === 'hear' ? 'Listen…' : phase === 'gap' ? "Hear it in your head. Don't hum." : phase === 'sing' ? 'Now sing it on “la”' : 'Hear a short tune, then sing it back on “la”.';

  return (
    <main className="screen">
      {!embed && (
        <header className="bar">
          <button className="btn ghost" onClick={() => go('/')}>
            ‹ Home
          </button>
          <h2>Echo</h2>
          <span className="muted small push">{tally.n > 0 && `${tally.ok}/${tally.n}`}</span>
        </header>
      )}
      <MicGate status={mic.status} error={mic.error}>
        <div className="levels muted small">
          {trial && phase !== 'ready' ? trial.notes.length : len} notes · ±{ECHO_TOL}¢{!s.range && ' · default range (run the range finder)'}
        </div>
        <section className="card">
          {(phase === 'ready' || phase === 'paused') && !embed && (
            <>
              <p className="instruction">{instruction}</p>
              <button className="btn-huge" onClick={() => void runTrial()}>
                {phase === 'paused' ? 'Resume' : 'Start'}
              </button>
            </>
          )}
          {trial && (phase === 'hear' || phase === 'gap' || phase === 'sing') && (
            <>
              <p className="instruction center" aria-live="polite">
                {instruction}
              </p>
              <div className="echo-notes" aria-hidden="true">
                {trial.notes.map((_, i) => (
                  <span key={i} className={`echo-note ${phase === 'sing' && trial.help ? (i < at ? 'past' : i === at ? 'cur' : '') : ''}`}>
                    ♪
                  </span>
                ))}
              </div>
              <CentsNeedle state={phase === 'sing' ? liveState : null} toleranceCents={ECHO_TOL} holdMs={LOCK_MS} hidden={!trial.help} />
              <Dock>
                {!embed && (
                  <button className="btn" onClick={() => (abort.current?.abort(), setPhase('paused'))}>
                    ❚❚ Pause
                  </button>
                )}
                <button className="btn grow" onClick={() => void runTrial()}>
                  Skip tune
                </button>
              </Dock>
            </>
          )}
          {trial && phase === 'result' && result && (
            <div className={`result ${result.ok ? 'locked' : 'close'}`} onPointerDown={() => setAuto(false)} aria-live="polite">
              <div className="result-head">
                <strong>{headline(result)}</strong>
              </div>
              {msg && <div className="pb">★ {msg}</div>}
              <div className="echo-notes">
                {trial.notes.map((m, i) => (
                  <span key={i} className={`echo-note ${result.marks[i]}`}>
                    <b translate="no">{midiToName(m)}</b>
                    <small>{MARK_TEXT[result.marks[i]]}</small>
                  </span>
                ))}
              </div>
              <button className="btn" onClick={() => (setAuto(false), play(trial.notes))}>
                ▶ Hear it
              </button>
              <Dock>
                {!result.ok && (
                  <button className="btn" onClick={() => void runTrial(trial)}>
                    Try again
                  </button>
                )}
                <button className="btn primary grow" onClick={() => void runTrial()}>
                  Next
                  {auto && <span className="auto-bar" style={{ animationDuration: `${autoMs}ms` }} />}
                </button>
              </Dock>
            </div>
          )}
        </section>
      </MicGate>
    </main>
  );
}
