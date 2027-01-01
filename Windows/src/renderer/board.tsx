// A picture of a screen where things are moved and resized with the mouse: used for slides, themes, stage displays
// and the copyright line.
import { command } from '../core/platform.ts';
import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { around, gridLines, level, scaled } from '../core/arrange.ts';
import * as M from '../core/model.ts';
import { covers, fromSeen, pulled, reach, seenPlace, wound } from '../core/sizes.ts';
import { useGrid } from './grid.tsx';
import { CHECKER, Field, Num } from './kit.tsx';

export interface Held { id: string; box: M.Box; turn?: number; locked?: boolean; /** Keeps its shape when a corner is pulled. */ keep?: boolean; /** Shown in an empty frame. */ hint?: string; /** Never picked together with others. */ alone?: boolean }
/** What is picked in an editor: one thing, or several with Ctrl (Command on a Mac) or Shift. The last one leads. */
export function usePicks(start?: string) {
  const [picks, setPicks] = useState<string[]>(start ? [start] : []);
  return { picks, pick: picks.at(-1), setPicks, setPick: (id?: string, more?: boolean) => setPicks(l => (!id ? [] : more ? (l.includes(id) ? l.filter(x => x !== id) : [...l, id]) : [id])) };
}
/** Whether a click adds to what is picked. */
export const adds = (e: { ctrlKey: boolean; metaKey: boolean; shiftKey: boolean }) => command(e) || e.shiftKey;

/** `under` fills the whole screen; `children` sit on the 1920 by 1080 canvas. The dashed frame is that canvas; past it only this shape of screen shows. */
export function Board({ aspect = 16 / 9, items, picks, setPick, setPicks, move, turn, under, children, background = CHECKER }: { aspect?: number; items: Held[]; picks: string[]; setPick: (id?: string, more?: boolean) => void; setPicks: (ids: string[]) => void; move: (id: string, b: M.Box) => void; /** Gives what is picked a handle to turn it by. */ turn?: (id: string, degrees: number) => void; under?: ReactNode; children?: ReactNode; background?: string }) {
  const ref = useRef<HTMLDivElement>(null), [k, setK] = useState(0), [busy, setBusy] = useState(false), [fresh, setFresh] = useState(false), [frame, setFrame] = useState<M.Box>(), grid = useGrid();
  const { w: W, h: H, x: ox, y: oy } = reach(aspect);
  useLayoutEffect(() => { const e = ref.current!, f = () => setK(Math.max(0, Math.min((e.clientWidth - 16) / W, (e.clientHeight - 16) / H))); f(); const o = new ResizeObserver(f); o.observe(e); return () => o.disconnect(); }, [W, H]);
  const chosen = items.filter(e => picks.includes(e.id) && !(e.alone && picks.length > 1)), sel = chosen.length === 1 ? chosen[0] : undefined, group = chosen.length > 1 ? chosen : [], all = chosen.length ? around(chosen) : undefined, drawn = gridLines(grid, aspect), snaps = grid.on && grid.snap ? drawn : { x: [], y: [] };
  // What it is level with shows while something moves, and for a moment after a nudge or a typed number.
  const which = chosen.map(e => e.id).join(), place = JSON.stringify(all), was = useRef({ which, place });
  useEffect(() => { const moved = was.current.which === which && was.current.place !== place; was.current = { which, place }; if (!moved) { setFresh(false); return; } setFresh(true); const t = setTimeout(() => setFresh(false), 1200); return () => clearTimeout(t); }, [which, place]);
  const lines = all && (busy || fresh) ? level(all, items.filter(e => !picks.includes(e.id) && !e.alone).map(e => covers(e.box, e.turn)), aspect) : undefined;
  const grab = (e: PointerEvent, el: Held, hx = 0, hy = 0) => {
    if (e.button) return;
    e.stopPropagation();
    if (!hx && !hy && adds(e) && !el.alone) return setPick(el.id, true);
    const together = group.some(x => x.id === el.id); if (!together) setPick(el.id);
    if (el.locked) return;
    const b = el.box, from = { x: e.clientX, y: e.clientY }, t = e.currentTarget as HTMLElement, going = together ? group.filter(x => !x.locked) : [el], start = around(going);
    t.setPointerCapture(e.pointerId);
    let moved = false;
    const others = items.filter(x => !going.includes(x) && !x.alone).map(x => covers(x.box, x.turn));
    // Middles go to middles and edges to edges. The grid comes last.
    const xs = [-ox, 0, 120, 960, 1800, 1920, 1920 + ox, ...others.flatMap(o => [o.x, o.x + o.w]), ...snaps.x], ys = [-oy, 0, 90, 540, 990, 1080, 1080 + oy, ...others.flatMap(o => [o.y, o.y + o.h]), ...snaps.y], mx = [960, ...others.map(o => o.x + o.w / 2), ...snaps.x], my = [540, ...others.map(o => o.y + o.h / 2), ...snaps.y];
    const drag = (m: globalThis.PointerEvent) => {
      const dx = (m.clientX - from.x) / k, dy = (m.clientY - from.y) / k;
      if (!moved && Math.hypot(dx, dy) * k < 3) return;
      if (!moved) setBusy(true); moved = true;
      let n = { ...b };
      const snap = (v: number, to: number[]) => (m.altKey ? undefined : to.filter(q => Math.abs(q - v) < 8 / k).sort((p, q) => Math.abs(p - v) - Math.abs(q - v))[0]);
      if (!hx && !hy) {
        // A turned thing snaps by the edges people see, and several by the box around them.
        let sx = dx, sy = dy;
        for (const f of [0.5, 0, 1]) { const g = snap(start.x + dx + start.w * f, f === 0.5 ? mx : xs); if (g !== undefined) { sx = g - start.w * f - start.x; break; } }
        for (const f of [0.5, 0, 1]) { const g = snap(start.y + dy + start.h * f, f === 0.5 ? my : ys); if (g !== undefined) { sy = g - start.h * f - start.y; break; } }
        for (const q of going) move(q.id, { ...q.box, x: Math.round(q.box.x + sx), y: Math.round(q.box.y + sy) });
        return;
      } else if (el.turn) {
        const c = Math.cos((el.turn * Math.PI) / 180), s = Math.sin((el.turn * Math.PI) / 180), ax = dx * c + dy * s, ay = dy * c - dx * s;
        const by = { l: hx < 0 ? Math.min(ax, b.w - 20) : 0, r: hx > 0 ? Math.max(ax, 20 - b.w) : 0, t: hy < 0 ? Math.min(ay, b.h - 20) : 0, b: hy > 0 ? Math.max(ay, 20 - b.h) : 0 };
        if (hx && hy && (m.shiftKey || el.keep)) { const h = ((b.w - by.l + by.r) * b.h) / b.w; if (hy < 0) by.t = b.h - h; else by.b = h - b.h; }
        n = pulled(b, el.turn, by);
      } else {
        let l = b.x, r = b.x + b.w, u = b.y, d = b.y + b.h;
        if (hx < 0) { l += dx; const g = snap(l, xs); if (g !== undefined) l = g; } if (hx > 0) { r += dx; const g = snap(r, xs); if (g !== undefined) r = g; }
        if (hy < 0) { u += dy; const g = snap(u, ys); if (g !== undefined) u = g; } if (hy > 0) { d += dy; const g = snap(d, ys); if (g !== undefined) d = g; }
        n = { x: Math.min(l, r - 20), y: Math.min(u, d - 20), w: Math.max(20, r - l), h: Math.max(20, d - u) };
        // A corner pulled with Shift, or on a picture, keeps its shape.
        if (hx && hy && (m.shiftKey || el.keep)) { const h = (n.w * b.h) / b.w; if (hy < 0) n.y += n.h - h; n.h = h; }
      }
      move(el.id, { x: Math.round(n.x), y: Math.round(n.y), w: Math.round(n.w), h: Math.round(n.h) });
    };
    const up = () => { t.removeEventListener('pointermove', drag); t.removeEventListener('pointerup', up); t.removeEventListener('pointercancel', up); setBusy(false); if (together && !moved) setPick(el.id); };
    t.addEventListener('pointermove', drag); t.addEventListener('pointerup', up); t.addEventListener('pointercancel', up);
  };
  /** Follows the pointer until it is let go. */
  const follow = (e: PointerEvent, on: (m: globalThis.PointerEvent) => void, end = () => {}) => {
    const t = e.currentTarget as HTMLElement; t.setPointerCapture(e.pointerId);
    const up = () => { t.removeEventListener('pointermove', on); t.removeEventListener('pointerup', up); t.removeEventListener('pointercancel', up); end(); };
    t.addEventListener('pointermove', on); t.addEventListener('pointerup', up); t.addEventListener('pointercancel', up);
  };
  /** Pulls a corner of the box around several: all of them grow or shrink together. */
  const stretch = (e: PointerEvent, hx: number, hy: number) => {
    if (e.button) return; e.stopPropagation();
    const l = group.filter(x => !x.locked), b = around(l), from = { x: e.clientX, y: e.clientY }, least = Math.max(...l.map(x => 20 / Math.min(x.box.w, x.box.h))); setBusy(true);
    follow(e, m => { const f = Math.max(Math.min(1, least), (b.w + (hx * (m.clientX - from.x)) / k) / b.w, (b.h + (hy * (m.clientY - from.y)) / k) / b.h); for (const q of scaled(l, hx < 0 ? b.x + b.w : b.x, hy < 0 ? b.y + b.h : b.y, f)) move(q.id, q.box); }, () => setBusy(false));
  };
  /** Dragging over an empty place picks everything whose middle is inside. */
  const sweep = (e: PointerEvent) => {
    if (e.button) return;
    const more = adds(e), before = more ? picks : [], r = ref.current!.querySelector('.guides')?.getBoundingClientRect(); if (!more) setPick(undefined); if (!r) return;
    const x = (e.clientX - r.left) / k, y = (e.clientY - r.top) / k;
    follow(e, m => {
      const n = (m.clientX - r.left) / k, v = (m.clientY - r.top) / k, f = { x: Math.min(x, n), y: Math.min(y, v), w: Math.abs(n - x), h: Math.abs(v - y) }; if (f.w * k < 4 && f.h * k < 4) return;
      setFrame(f); const inside = items.filter(i => { const cx = i.box.x + i.box.w / 2, cy = i.box.y + i.box.h / 2; return !i.alone && !i.locked && cx >= f.x && cx <= f.x + f.w && cy >= f.y && cy <= f.y + f.h; }).map(i => i.id); setPicks([...new Set([...before, ...inside])]);
    }, () => setFrame(undefined));
  };
  const spin = (e: PointerEvent, el: Held, below = false) => {
    if (e.button || !turn) return;
    e.stopPropagation();
    const t = e.currentTarget as HTMLElement, r = (t.closest('.guides') as HTMLElement).getBoundingClientRect(), cx = r.left + (el.box.x + el.box.w / 2) * k, cy = r.top + (el.box.y + el.box.h / 2) * k;
    t.setPointerCapture(e.pointerId);
    const drag = (m: globalThis.PointerEvent) => { let d = (Math.atan2(m.clientY - cy, m.clientX - cx) * 180) / Math.PI + 90; if (below) d += 180; const near = Math.round(d / 45) * 45; if (m.shiftKey) d = Math.round(d / 15) * 15; else if (!m.altKey && Math.abs(d - near) < 4) d = near; turn(el.id, wound(d)); };
    const up = () => { t.removeEventListener('pointermove', drag); t.removeEventListener('pointerup', up); };
    t.addEventListener('pointermove', drag); t.addEventListener('pointerup', up);
  };
  // The arrows of a handle point the way its side moves, however the box is turned.
  const cursor = (hx: number, hy: number, d = 0) => ['ew-resize', 'nwse-resize', 'ns-resize', 'nesw-resize'][((Math.round(((Math.atan2(hy, hx) * 180) / Math.PI + d) / 45) % 4) + 4) % 4];
  const at = (b: M.Box) => ({ left: b.x, top: b.y, width: b.w, height: b.h });
  return <div ref={ref} className="edit-area" onPointerDown={sweep}><div className="edit-screen" data-testid="edit-screen" style={{ width: W * k, height: H * k, background }}>
    {k > 0 && <div style={{ position: 'absolute', width: W, height: H, transform: `scale(${k})`, transformOrigin: '0 0' }}>
      {under}<div className="canvas" style={{ left: ox, top: oy }}>{children}
        {items.map(e => <div key={e.id}>{e.hint && <div className="empty-box" style={{ ...at(e.box), transform: e.turn ? `rotate(${e.turn}deg)` : undefined }}>{e.hint}</div>}<div className="hit" data-hit={e.id} style={{ ...at(e.box), transform: e.turn ? `rotate(${e.turn}deg)` : undefined }} onPointerDown={v => grab(v, e)} /></div>)}</div>
      <div className="canvas guides" style={{ left: ox, top: oy, outlineWidth: 1 / k }}>
        {grid.on && <svg className="design-grid" data-testid="grid" style={{ left: -ox, top: -oy, width: W, height: H, opacity: grid.strength }} viewBox={`${-ox} ${-oy} ${W} ${H}`}>{drawn.x.map(x => <line key={'x' + x} x1={x} x2={x} y1={-oy} y2={H - oy} strokeWidth={(Math.abs(x - 960) < 0.5 ? 2 : 1) / k} />)}{drawn.y.map(y => <line key={'y' + y} y1={y} y2={y} x1={-ox} x2={W - ox} strokeWidth={(Math.abs(y - 540) < 0.5 ? 2 : 1) / k} />)}</svg>}
        {lines?.x.map(l => <i key={'x' + l.at} className={l.center ? 'mid' : ''} style={{ left: l.at - 1 / k, top: -oy, width: 2 / k, height: H }} />)}{lines?.y.map(l => <i key={'y' + l.at} className={l.center ? 'mid' : ''} style={{ top: l.at - 1 / k, left: -ox, height: 2 / k, width: W }} />)}{lines?.dots.map((d, i) => <i key={i} className="mid dot" style={{ left: d.x - 5 / k, top: d.y - 5 / k, width: 10 / k, height: 10 / k }} />)}
        {group.map(e => <div key={e.id} className="picked-box" style={{ ...at(e.box), transform: e.turn ? `rotate(${e.turn}deg)` : undefined, outlineWidth: 2 / k }} />)}
        {group.length > 0 && all && <div className="picked-box several" style={{ ...at(all), outlineWidth: 1 / k }}>{group.some(e => !e.locked) && [-1, 1].flatMap(hy => [-1, 1].map(hx => <span key={`${hx}${hy}`} className="handle" style={{ width: 12 / k, height: 12 / k, left: `calc(${(hx + 1) * 50}% - ${6 / k}px)`, top: `calc(${(hy + 1) * 50}% - ${6 / k}px)`, cursor: cursor(hx, hy) }} onPointerDown={v => stretch(v, hx, hy)} />))}</div>}
        {frame && <div className="sweep" style={{ ...at(frame), outlineWidth: 1 / k }} />}
        {sel && <div className="picked-box" style={{ ...at(sel.box), transform: sel.turn ? `rotate(${sel.turn}deg)` : undefined, outlineWidth: 2 / k }}>
          {!sel.locked && [-1, 0, 1].flatMap(hy => [-1, 0, 1].map(hx => (hx || hy) !== 0 && <span key={`${hx}${hy}`} className="handle" style={{ width: 12 / k, height: 12 / k, left: `calc(${(hx + 1) * 50}% - ${6 / k}px)`, top: `calc(${(hy + 1) * 50}% - ${6 / k}px)`, cursor: cursor(hx, hy, sel.turn) }} onPointerDown={v => grab(v, sel, hx, hy)} />))}
          {turn && !sel.locked && sel.turn !== undefined && (() => { const c = covers(sel.box, sel.turn), up = Math.abs(sel.turn) < 60, out = up && c.y + oy < 46 / k, below = out && c.y + c.h + 46 / k < H - oy; return <span className="handle spin" title="Drag to turn. Shift turns in steps." style={{ width: 16 / k, height: 16 / k, left: `calc(50% - ${8 / k}px)`, top: below ? sel.box.h + 18 / k : out ? 14 / k : -34 / k }} onPointerDown={v => spin(v, sel, below)} />; })()}</div>}
      </div></div>}
  </div></div>;
}

/** Where it is, as seen on the screen being looked at: `off` is that screen's corner on the canvas. */
export function Place({ b, set, turn, setTurn, off = { x: 0, y: 0 } }: { b: M.Box; set: (b: M.Box) => void; turn?: number; setTurn?: (d: number) => void; off?: { x: number; y: number } }) {
  const s = seenPlace(b, turn), p = { ...s, x: s.x + off.x, y: s.y + off.y };
  return <><div className="row four">{(['x', 'y', 'w', 'h'] as const).map((k, i) => <Field key={k} label={['Left', 'Top', 'Width', 'Height'][i]}><Num label={['Left', 'Top', 'Width', 'Height'][i]} value={Math.round(p[k])} min={i < 2 ? -4000 : 10} max={8000} set={v => { const n = { ...p, [k]: v }; set(fromSeen({ ...n, x: n.x - off.x, y: n.y - off.y }, turn)); }} /></Field>)}</div>
    {setTurn && <div className="row turner"><Field label="Turned"><Num label="Turned" value={turn ?? 0} min={-180} max={180} set={v => setTurn(wound(v))} /></Field><button onClick={() => setTurn(wound((turn ?? 0) - 90))}>↺ 90° left</button><button onClick={() => setTurn(wound((turn ?? 0) + 90))}>↻ 90° right</button></div>}</>;
}
