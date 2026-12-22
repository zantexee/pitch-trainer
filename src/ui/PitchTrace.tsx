import { useEffect, useRef } from 'react';
import { live } from '../audio';
import { freqToMidi, midiToName } from '../lib/notes';
import { zoneFor } from '../pitch/scoring';
import { easeView, traceView, type View } from './traceView';

// Scrolling pitch trace over the last few seconds, drawn on a canvas.
// Target line + tolerance band when a target is given; note-name grid lines.

interface Props {
  a4: number;
  targetHz?: number | null;
  toleranceCents?: number;
  seconds?: number;
  /** fixed height in px; by default the CSS sizes it to the screen */
  height?: number;
}

interface Pt {
  t: number;
  midi: number | null;
}

// Canvas can't use CSS variables directly, so read the colour tokens (again
// whenever the screen turns green or back).
function readColors() {
  const cs = getComputedStyle(document.documentElement);
  const v = (name: string, fallback: string) => cs.getPropertyValue(name).trim() || fallback;
  return {
    grid: v('--grid', 'rgba(255,255,255,0.07)'),
    gridC: v('--grid-strong', 'rgba(255,255,255,0.16)'),
    label: v('--label', '#b9a5b3'),
    target: v('--target-line', 'rgba(255,255,255,0.7)'),
    band: v('--band-in', 'rgba(111,220,166,0.18)'),
    in: v('--trace-in', '#6fdca6'),
    close: v('--trace-close', '#d9b23a'),
    off: v('--trace-off', '#b9a5b3'),
    free: v('--trace', '#f6ebe4'),
  };
}

// Line style per zone, so the trace reads without colour: thick solid when
// in tune, medium solid when close, thin dashed when off.
const STYLE = {
  in: { w: 6, dash: [] as number[] },
  close: { w: 4, dash: [] as number[] },
  off: { w: 3, dash: [3, 7] },
  free: { w: 5, dash: [] as number[] },
};

export function PitchTrace({ a4, targetHz = null, toleranceCents = 50, seconds = 4, height }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pts = useRef<Pt[]>([]);
  const view = useRef<{ center: number | null; zoom: View | null }>({ center: null, zoom: null });
  const props = useRef({ a4, targetHz, toleranceCents, seconds });
  props.current = { a4, targetHz, toleranceCents, seconds };

  useEffect(() => {
    const unsub = live.subscribe((f) => {
      const p = props.current;
      pts.current.push({ t: f.t, midi: f.out.freq ? freqToMidi(f.out.freq, p.a4) : null });
      const cutoff = f.t - p.seconds * 1000 - 200;
      while (pts.current.length && pts.current[0].t < cutoff) pts.current.shift();
    });
    const root = document.documentElement;
    let tune = root.dataset.tune;
    let COLORS = readColors();
    let raf = 0;
    const draw = () => {
      raf = requestAnimationFrame(draw);
      const c = canvasRef.current;
      if (!c) return;
      if (tune !== root.dataset.tune) {
        tune = root.dataset.tune;
        COLORS = readColors();
      }
      const dpr = window.devicePixelRatio || 1;
      const w = c.clientWidth;
      const h = c.clientHeight;
      if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
        c.width = Math.round(w * dpr);
        c.height = Math.round(h * dpr);
      }
      const g = c.getContext('2d')!;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, w, h);
      const p = props.current;
      const now = performance.now();
      const targetMidi = p.targetHz ? freqToMidi(p.targetHz, p.a4) : null;

      // Vertical range: close in on the target (wider only while the voice is
      // further off), or ±6 semitones following the voice when there's no target.
      const recent = pts.current.filter((q) => q.midi != null && q.t > now - 1500).map((q) => q.midi!);
      let lo: number;
      let hi: number;
      if (targetMidi != null) {
        view.current.zoom = easeView(view.current.zoom, traceView(targetMidi, recent));
        ({ lo, hi } = view.current.zoom);
      } else {
        if (recent.length) {
          const m = recent[recent.length - 1];
          const v = view.current;
          v.center = v.center == null ? m : v.center + (m - v.center) * 0.08;
          if (Math.abs(m - v.center) > 5) v.center = m;
        }
        const center = view.current.center ?? 57;
        lo = center - 6;
        hi = center + 6;
      }
      const span = hi - lo;
      const y = (midi: number) => h - ((midi - lo) / (hi - lo)) * h;
      // room at the right edge for the dot at the end of the line
      const x = (t: number) => w - 28 - ((now - t) / (p.seconds * 1000)) * (w - 28);

      // grid
      g.font = "600 14px 'Nunito Variable', system-ui, sans-serif";
      g.textBaseline = 'middle';
      const step = span > 20 ? 2 : 1;
      let labelY = Infinity;
      const labels: [string, number][] = [];
      for (let m = Math.ceil(lo); m <= Math.floor(hi); m += step) {
        const isC = ((m % 12) + 12) % 12 === 0;
        const natural = [0, 2, 4, 5, 7, 9, 11].includes(((m % 12) + 12) % 12);
        g.strokeStyle = isC ? COLORS.gridC : COLORS.grid;
        g.lineWidth = 1;
        g.beginPath();
        g.moveTo(0, y(m) + 0.5);
        g.lineTo(w, y(m) + 0.5);
        g.stroke();
        // zoomed in there's room to name the sharps too
        // (but never on top of each other, or cut off at the top)
        const ly = y(m) - 10;
        if ((natural || span < 7) && labelY - ly > 18 && ly > 8) {
          labelY = ly;
          labels.push([midiToName(m), ly]);
        }
      }

      // target + tolerance band
      if (targetMidi != null) {
        const tol = p.toleranceCents / 100;
        g.fillStyle = COLORS.band;
        g.fillRect(0, y(targetMidi + tol), w, y(targetMidi - tol) - y(targetMidi + tol));
        g.strokeStyle = COLORS.target;
        g.lineWidth = 1.5;
        g.setLineDash([6, 4]);
        g.beginPath();
        g.moveTo(0, y(targetMidi));
        g.lineTo(w, y(targetMidi));
        g.stroke();
        g.setLineDash([]);
      }

      // names go over the band, which is solid when the screen is green
      g.fillStyle = COLORS.label;
      for (const [name, ly] of labels) g.fillText(name, 20, ly);

      // trace
      g.lineWidth = 3;
      g.lineCap = 'round';
      g.lineJoin = 'round';
      let prev: Pt | null = null;
      let tip: { pt: Pt; color: string } | null = null;
      for (const q of pts.current) {
        if (q.midi == null) {
          prev = null;
          continue;
        }
        if (prev && prev.midi != null && q.t - prev.t < 120) {
          const zone = targetMidi != null ? zoneFor((q.midi - targetMidi) * 100, p.toleranceCents) : 'free';
          g.strokeStyle = COLORS[zone];
          g.lineWidth = STYLE[zone].w;
          g.setLineDash(STYLE[zone].dash);
          g.beginPath();
          g.moveTo(x(prev.t), y(prev.midi));
          g.lineTo(x(q.t), y(q.midi));
          g.stroke();
          tip = { pt: q, color: COLORS[zone] };
        }
        prev = q;
      }
      g.setLineDash([]);
      if (tip && now - tip.pt.t < 250) {
        g.fillStyle = tip.color;
        g.beginPath();
        g.arc(x(tip.pt.t), y(tip.pt.midi!), 9, 0, Math.PI * 2);
        g.fill();
      }
    };
    raf = requestAnimationFrame(draw);
    return () => {
      unsub();
      cancelAnimationFrame(raf);
    };
  }, []);

  return <canvas ref={canvasRef} className="trace" style={height ? { height } : undefined} role="img" aria-label="Live pitch trace: your pitch over the last few seconds against the target line" />;
}
