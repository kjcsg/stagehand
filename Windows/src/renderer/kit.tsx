// Small pieces the operator window is made of.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import * as M from '../core/model.ts';
import type { AppState, Patch } from '../core/api.ts';
import { call } from './bridge.ts';

export const perform = (a: M.Action) => void call('perform', a);

/** The library and live state with one change taken in. */
export function apply(s: AppState, p: Patch): AppState {
  const { presentation, deleted, menu: _, ...rest } = p;
  let list = rest.presentations ?? s.presentations;
  if (presentation) list = [...list.filter(x => x.id !== presentation.id), presentation].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base', numeric: true }));
  if (deleted) list = list.filter(x => x.id !== deleted);
  return { ...s, ...rest, presentations: list };
}

export function Dialog({ title, onClose, children, footer, wide }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current!.showModal(); }, []);
  return <dialog ref={ref} className={wide ? 'wide' : ''} onCancel={e => { e.preventDefault(); onClose(); }} aria-label={title}>
    <header><h2>{title}</h2><button className="quiet" onClick={onClose} aria-label="Close">✕</button></header>
    <div className="dialog-body">{children}</div>
    {footer && <footer>{footer}</footer>}
  </dialog>;
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return <label className="field"><span>{label}</span>{children}{hint && <small>{hint}</small>}</label>;
}
export function Check({ label, on, set, disabled }: { label: string; on: boolean; set: (v: boolean) => void; disabled?: boolean }) {
  return <label className="check"><input type="checkbox" checked={on} disabled={disabled} onChange={e => set(e.target.checked)} /><span>{label}</span></label>;
}
/** A number box that takes what is typed when it is left or Enter is pressed, within its limits. */
export function Num({ value, set, min = 0, max = 9999, step = 1, label }: { value: number; set: (v: number) => void; min?: number; max?: number; step?: number; label?: string }) {
  const [t, setT] = useState(String(value));
  useEffect(() => setT(String(Math.round(value * 100) / 100)), [value]);
  const done = () => { const n = parseFloat(t); if (Number.isFinite(n)) { const c = Math.min(max, Math.max(min, n)); setT(String(c)); if (c !== value) set(c); } else setT(String(value)); };
  return <input type="number" aria-label={label} value={t} min={min} max={max} step={step} onChange={e => setT(e.target.value)} onBlur={done} onKeyDown={e => { if (e.key === 'Enter') done(); }} />;
}
export function ColorBox({ value, set, label, alpha = true }: { value: M.RGBA; set: (c: M.RGBA) => void; label: string; alpha?: boolean }) {
  return <span className="color"><input type="color" aria-label={label} value={M.toHex(value).toLowerCase()} onChange={e => set({ ...M.hex(e.target.value)!, a: value.a === 0 ? 1 : value.a })} />
    {alpha && <input type="range" aria-label={`${label} strength`} min={0} max={1} step={0.05} value={value.a} onChange={e => set({ ...value, a: Number(e.target.value) })} />}</span>;
}
export function Pick<T extends string>({ value, set, options, label }: { value: T; set: (v: T) => void; options: { id: T; title: string }[]; label: string }) {
  return <select aria-label={label} value={value} onChange={e => set(e.target.value as T)}>{options.map(o => <option key={o.id} value={o.id}>{o.title}</option>)}</select>;
}

export interface MenuItem { title: string; run: () => void; danger?: boolean; off?: boolean }
export function Menu({ at, items, close }: { at: { x: number; y: number }; items: MenuItem[]; close: () => void }) {
  const ref = useRef<HTMLDivElement>(null), [pos, setPos] = useState(at);
  useEffect(() => {
    const r = ref.current!.getBoundingClientRect();
    setPos({ x: Math.min(at.x, innerWidth - r.width - 6), y: Math.min(at.y, innerHeight - r.height - 6) });
    ref.current!.querySelector('button')?.focus();
    const away = (e: Event) => { if (!ref.current?.contains(e.target as Node)) close(); };
    addEventListener('mousedown', away, true); addEventListener('blur', close);
    return () => { removeEventListener('mousedown', away, true); removeEventListener('blur', close); };
  }, []);
  return <div ref={ref} className="menu" role="menu" style={{ left: pos.x, top: pos.y }} onKeyDown={e => {
    e.stopPropagation();
    if (e.key === 'Escape') close();
    const all = [...ref.current!.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')], i = all.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === 'ArrowDown') all[(i + 1) % all.length]?.focus();
    if (e.key === 'ArrowUp') all[(i - 1 + all.length) % all.length]?.focus();
  }}>{items.map(i => <button key={i.title} role="menuitem" disabled={i.off} className={i.danger ? 'danger' : ''} onClick={() => { close(); i.run(); }}>{i.title}</button>)}</div>;
}
