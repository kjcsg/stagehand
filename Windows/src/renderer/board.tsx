// A picture of a screen where things are moved and resized with the mouse: used for slides, themes, stage displays
// and the copyright line.
import { useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import * as M from '../core/model.ts';
import { CHECKER, Field, Num } from './kit.tsx';

export interface Held { id: string; box: M.Box; turn?: number; locked?: boolean; /** Keeps its shape when a corner is pulled. */ keep?: boolean; /** Shown in an empty frame. */ hint?: string }

/** `under` fills the whole screen; `children` sit on the 1920 by 1080 canvas. The dashed frame is that canvas; past it only this shape of screen shows. */
export function Board({ aspect = 16 / 9, items, pick, setPick, move, under, children, background = CHECKER }: { aspect?: number; items: Held[]; pick?: string; setPick: (id?: string) => void; move: (id: string, b: M.Box) => void; under?: ReactNode; children?: ReactNode; background?: string }) {
  const ref = useRef<HTMLDivElement>(null), [k, setK] = useState(0), [lines, setLines] = useState<{ x?: number; y?: number }>({});
  const W = aspect >= 16 / 9 ? 1080 * aspect : 1920, H = aspect >= 16 / 9 ? 1080 : 1920 / aspect, ox = (W - 1920) / 2, oy = (H - 1080) / 2;
  useLayoutEffect(() => { const e = ref.current!, f = () => setK(Math.max(0, Math.min((e.clientWidth - 16) / W, (e.clientHeight - 16) / H))); f(); const o = new ResizeObserver(f); o.observe(e); return () => o.disconnect(); }, [W, H]);
  const sel = items.find(e => e.id === pick);
  const grab = (e: PointerEvent, el: Held, hx = 0, hy = 0) => {
    if (e.button) return;
    e.stopPropagation(); setPick(el.id);
    if (el.locked) return;
    const b = el.box, from = { x: e.clientX, y: e.clientY }, t = e.currentTarget as HTMLElement;
    t.setPointerCapture(e.pointerId);
    let moved = false;
    const others = items.filter(x => x.id !== el.id).map(x => x.box);
    const xs = [-ox, 0, 120, 960, 1800, 1920, 1920 + ox, ...others.flatMap(o => [o.x, o.x + o.w])], ys = [-oy, 0, 90, 540, 990, 1080, 1080 + oy, ...others.flatMap(o => [o.y, o.y + o.h])];
    const drag = (m: globalThis.PointerEvent) => {
      const dx = (m.clientX - from.x) / k, dy = (m.clientY - from.y) / k;
      if (!moved && Math.hypot(dx, dy) * k < 3) return;
      moved = true;
      let n = { ...b };
      const guide: { x?: number; y?: number } = {}, snap = (v: number, to: number[]) => (m.altKey ? undefined : to.find(q => Math.abs(q - v) < 8 / k));
      if (!hx && !hy) {
        n.x += dx; n.y += dy;
        for (const f of [0.5, 0, 1]) { const g = snap(n.x + n.w * f, xs); if (g !== undefined) { n.x = g - n.w * f; guide.x = g; break; } }
        for (const f of [0.5, 0, 1]) { const g = snap(n.y + n.h * f, ys); if (g !== undefined) { n.y = g - n.h * f; guide.y = g; break; } }
      } else {
        let l = b.x, r = b.x + b.w, u = b.y, d = b.y + b.h;
        if (hx < 0) { l += dx; const g = snap(l, xs); if (g !== undefined) l = guide.x = g; } if (hx > 0) { r += dx; const g = snap(r, xs); if (g !== undefined) r = guide.x = g; }
        if (hy < 0) { u += dy; const g = snap(u, ys); if (g !== undefined) u = guide.y = g; } if (hy > 0) { d += dy; const g = snap(d, ys); if (g !== undefined) d = guide.y = g; }
        n = { x: Math.min(l, r - 20), y: Math.min(u, d - 20), w: Math.max(20, r - l), h: Math.max(20, d - u) };
        // A corner pulled with Shift, or on a picture, keeps its shape.
        if (hx && hy && (m.shiftKey || el.keep)) { const h = (n.w * b.h) / b.w; if (hy < 0) n.y += n.h - h; n.h = h; }
      }
      setLines(guide); move(el.id, { x: Math.round(n.x), y: Math.round(n.y), w: Math.round(n.w), h: Math.round(n.h) });
    };
    const up = () => { t.removeEventListener('pointermove', drag); t.removeEventListener('pointerup', up); setLines({}); };
    t.addEventListener('pointermove', drag); t.addEventListener('pointerup', up);
  };
  const at = (b: M.Box) => ({ left: b.x, top: b.y, width: b.w, height: b.h });
  return <div ref={ref} className="edit-area" onPointerDown={() => setPick(undefined)}><div className="edit-screen" data-testid="edit-screen" style={{ width: W * k, height: H * k, background }}>
    {k > 0 && <div style={{ position: 'absolute', width: W, height: H, transform: `scale(${k})`, transformOrigin: '0 0' }}>
      {under}<div className="canvas" style={{ left: ox, top: oy }}>{children}
        {items.map(e => <div key={e.id}>{e.hint && <div className="empty-box" style={at(e.box)}>{e.hint}</div>}<div className="hit" data-hit={e.id} style={{ ...at(e.box), transform: e.turn ? `rotate(${e.turn}deg)` : undefined }} onPointerDown={v => grab(v, e)} /></div>)}</div>
      <div className="canvas guides" style={{ left: ox, top: oy, outlineWidth: 1 / k }}>
        {lines.x !== undefined && <i style={{ left: lines.x, top: -oy, width: 2 / k, height: H }} />}{lines.y !== undefined && <i style={{ top: lines.y, left: -ox, height: 2 / k, width: W }} />}
        {sel && <div className="picked-box" style={{ ...at(sel.box), transform: sel.turn ? `rotate(${sel.turn}deg)` : undefined, outlineWidth: 2 / k }}>
          {!sel.locked && [-1, 0, 1].flatMap(hy => [-1, 0, 1].map(hx => (hx || hy) && <span key={`${hx}${hy}`} className="handle" style={{ width: 12 / k, height: 12 / k, left: `calc(${(hx + 1) * 50}% - ${6 / k}px)`, top: `calc(${(hy + 1) * 50}% - ${6 / k}px)`, cursor: hx && hy ? (hx === hy ? 'nwse-resize' : 'nesw-resize') : hx ? 'ew-resize' : 'ns-resize' }} onPointerDown={v => grab(v, sel, hx, hy)} />))}</div>}
      </div></div>}
  </div></div>;
}

export function Place({ b, set }: { b: M.Box; set: (b: M.Box) => void }) {
  return <div className="row four">{(['x', 'y', 'w', 'h'] as const).map((k, i) => <Field key={k} label={['Left', 'Top', 'Width', 'Height'][i]}><Num label={['Left', 'Top', 'Width', 'Height'][i]} value={Math.round(b[k])} min={i < 2 ? -4000 : 10} max={8000} set={v => set({ ...b, [k]: v })} /></Field>)}</div>;
}
