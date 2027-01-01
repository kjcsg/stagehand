// Corner pin and color for one output.
import { useRef, useState, type PointerEvent } from 'react';
import { pin, plain, type Corners, type Tint } from '../core/mix.ts';
import type { AppState, Surface } from '../core/api.ts';
import { call } from './bridge.ts';
import { Slider } from './kit.tsx';

const NAMES = ['Top left', 'Top right', 'Bottom right', 'Bottom left'], HOME = [[0, 0], [1, 0], [1, 1], [0, 1]], FLAT: Corners = [[0, 0], [0, 0], [0, 0], [0, 0]];
const COLORS: { id: keyof Tint; title: string; min: number; max: number; usual: number }[] = [
  { id: 'brightness', title: 'Brightness', min: -0.5, max: 0.5, usual: 0 }, { id: 'contrast', title: 'Contrast', min: 0.5, max: 1.5, usual: 1 }, { id: 'gamma', title: 'Gamma', min: 0.5, max: 2, usual: 1 }, { id: 'saturation', title: 'Saturation', min: 0, max: 2, usual: 1 },
  { id: 'red', title: 'Red', min: 0, max: 1.5, usual: 1 }, { id: 'green', title: 'Green', min: 0, max: 1.5, usual: 1 }, { id: 'blue', title: 'Blue', min: 0, max: 1.5, usual: 1 },
];

export function Adjust({ s, o, set, away }: { /** It is another computer's. */ away?: boolean; s: AppState; o: Surface; set: (x: Partial<Surface>) => void }) {
  const [open, setOpen] = useState(false), [held, hold] = useState<Corners>(), box = useRef<HTMLDivElement>(null), sent = useRef(0), c = held ?? o.corners ?? FLAT, on = (o.corners && !!pin(o.corners, 1, 1)) || !plain(o.tint);
  /** Kept only if the picture would still be the right way round. */
  const good = (n: Corners) => n.every(([x, y]) => !x && !y) || !!pin(n, 1, 1), move = (i: number, x: number, y: number) => c.map((p, k) => (k === i ? [x, y] : p)) as Corners, save = (n: Corners) => { if (good(n)) set({ corners: n.every(([x, y]) => !x && !y) ? undefined : n }); };
  const drag = (i: number) => (e: PointerEvent<HTMLElement>) => {
    e.preventDefault(); const el = e.currentTarget, r = box.current!.getBoundingClientRect(); let last = c; el.setPointerCapture(e.pointerId); el.focus();
    const at = (m: globalThis.PointerEvent) => { const n = move(i, Math.max(-0.5, Math.min(0.5, (m.clientX - r.left) / r.width - HOME[i][0])), Math.max(-0.5, Math.min(0.5, (m.clientY - r.top) / r.height - HOME[i][1]))); if (!good(n)) return; last = n; hold(n); if (Date.now() - sent.current > 60) { sent.current = Date.now(); save(n); } };
    const up = () => { el.removeEventListener('pointermove', at); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); save(last); hold(undefined); };
    el.addEventListener('pointermove', at); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  };
  const shape = c.map(([x, y], i) => `${(HOME[i][0] + x) * 100},${(HOME[i][1] + y) * 100}`).join(' '), t = o.tint ?? {}, grid = s.test.on && s.test.pattern === 'grid', first = o.regions[0]?.screenID;
  return <><button className="link" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? '▾' : '▸'} Corners and color{on ? ' (changed)' : ''}</button>
    {open && <div className="row top-row adjust"><div><div className="pin-room"><div className="pin" ref={box} style={{ aspectRatio: `${o.width} / ${o.height}` }}><svg viewBox="0 0 100 100" preserveAspectRatio="none"><polygon points={shape} /></svg>
      {c.map(([x, y], i) => <button key={i} aria-label={`${NAMES[i]} corner`} title="Drag, or use the arrow keys for one pixel at a time (Shift for ten)" style={{ left: `${(HOME[i][0] + x) * 100}%`, top: `${(HOME[i][1] + y) * 100}%` }} onPointerDown={drag(i)} onKeyDown={e => { const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key], n = e.shiftKey ? 10 : 1; if (d) { e.preventDefault(); e.stopPropagation(); save(move(i, x + (d[0] * n) / o.width, y + (d[1] * n) / o.height)); } }} />)}</div></div>
      <div className="row"><button disabled={!o.corners} onClick={() => set({ corners: undefined })}>Square again</button>{!away && <button aria-pressed={grid} title="A grid to line up with, over what is live" onClick={() => void call('setTest', { ...s.test, on: !grid, pattern: 'grid', screen: o.regions.length === 1 ? first : '' })}>{grid ? 'Take the grid off' : 'Show a grid on it'}</button>}</div></div>
      <div className="grow">{COLORS.map(k => <Slider key={k.id} label={k.title} min={k.min} max={k.max} reset={k.usual} unit="%" value={t[k.id] ?? k.usual} set={v => set({ tint: { ...t, [k.id]: v } })} />)}<button disabled={plain(o.tint)} onClick={() => set({ tint: undefined })}>Put the colors back</button></div></div>}</>;
}
