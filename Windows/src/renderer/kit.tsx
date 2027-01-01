// Small pieces the operator window is made of.
import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import * as M from '../core/model.ts';
import { az, ordered } from '../core/sort.ts';
import { useFind } from './find.tsx';
import { folderOrder, useSort } from './sort.tsx';
import { clock12, onFrame, readClock, readTime, timecode } from '../core/timecode.ts';
import { formatTime, readLength } from '../core/live.ts';
import type { AppState, Patch } from '../core/api.ts';
import { call } from './bridge.ts';
import { Canvas, Slide } from './slide.tsx';

export const perform = (a: M.Action) => void call('perform', a);
export const editShow = (p: Partial<M.ShowConfig>) => void call('editShow', p);
export const message = (e: unknown) => String((e as Error).message ?? e).replace(/^Error invoking remote method '\w+': (Error: )?/, '');

/** The library and live state with one change taken in. */
export function apply(s: AppState, p: Patch): AppState {
  const { presentation, deleted, menu: _, say: _s, ...rest } = p;
  let list = rest.presentations ?? s.presentations;
  if (presentation) list = [...list.filter(x => x.id !== presentation.id), presentation].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base', numeric: true }));
  if (deleted) list = list.filter(x => x.id !== deleted);
  return { ...s, ...rest, presentations: list };
}

let front = 20;
/** A window inside the app, moved by its title bar. The service can still be run while a `loose` one is open. */
export function Dialog({ title, onClose, children, footer, size = '', loose = false }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; size?: '' | 'wide' | 'full'; loose?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null), [at, setAt] = useState({ x: 0, y: 0 }), [z, setZ] = useState(() => ++front);
  useEffect(() => { if (loose) ref.current!.show(); else ref.current!.showModal();
    // A window that isn't shown yet can't be typed in, so what autoFocus picked is asked for again. Otherwise its ✕ would be.
    ref.current!.querySelector<HTMLInputElement>('[data-first]')?.focus(); }, []);
  const drag = (e: PointerEvent<HTMLElement>) => {
    if (e.button || (e.target as HTMLElement).closest('button')) return;
    const bar = e.currentTarget, r = ref.current!.getBoundingClientRect(), from = { x: e.clientX - at.x, y: e.clientY - at.y }, home = { x: r.left - at.x, y: r.top - at.y };
    bar.setPointerCapture(e.pointerId);
    // The title bar always stays where it can be taken hold of again.
    const move = (m: globalThis.PointerEvent) => setAt({ x: Math.min(innerWidth - 90 - home.x, Math.max(90 - r.width - home.x, m.clientX - from.x)), y: Math.min(innerHeight - 44 - home.y, Math.max(-home.y, m.clientY - from.y)) });
    const up = () => { bar.removeEventListener('pointermove', move); bar.removeEventListener('pointerup', up); };
    bar.addEventListener('pointermove', move); bar.addEventListener('pointerup', up);
  };
  return <dialog ref={ref} className={`${size} ${loose ? 'loose' : ''}`} style={{ left: at.x, right: -at.x, top: at.y, bottom: -at.y, zIndex: loose ? z : undefined }} aria-label={title}
    onPointerDown={() => { if (loose && z !== front) setZ(++front); }} onCancel={e => { if (e.target !== ref.current) return; e.preventDefault(); onClose(); }} onKeyDown={e => { if (loose && e.key === 'Escape') { e.stopPropagation(); onClose(); } }}>
    <header onPointerDown={drag}><h2>{title}</h2><button className="quiet" onClick={onClose} aria-label="Close">✕</button></header>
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
/** The arrows, clicked or held, change things as they go. Typed digits wait for Enter or leaving the box, so 120 isn't 1 and 12 on the way. `late` waits until the arrows stop. */
export function Num({ value, set, min = 0, max = 9999, step = 1, label, late, disabled }: { disabled?: boolean; value: number; set: (v: number) => void; min?: number; max?: number; step?: number; label?: string; late?: boolean }) {
  const [t, setT] = useState(String(value)), wait = useRef<ReturnType<typeof setTimeout>>(undefined), latest = useRef({ value, set, t }), show = () => setT(String(Math.round(latest.current.value * 100) / 100));
  latest.current = { value, set, t };
  // While the arrows are held, what comes back is a step or two behind and would pull the number back.
  useEffect(() => { if (!wait.current) show(); }, [value]);
  const step1 = (v: string) => {
    setT(v); const n = parseFloat(v); if (!Number.isFinite(n)) return;
    if (!late) set(n);
    clearTimeout(wait.current); wait.current = setTimeout(() => { wait.current = undefined; if (late) latest.current.set(n); else show(); }, 600);
  };
  useEffect(() => () => { if (!wait.current) return; clearTimeout(wait.current); if (late) latest.current.set(parseFloat(latest.current.t)); }, []);
  const done = () => { clearTimeout(wait.current); wait.current = undefined; const n = parseFloat(t); if (Number.isFinite(n)) { const c = Math.min(max, Math.max(min, n)); setT(String(c)); if (c !== value) set(c); } else setT(String(value)); };
  return <input type="number" disabled={disabled} aria-label={label} value={t} min={min} max={max} step={step} onChange={e => ((e.nativeEvent as InputEvent).inputType ? setT(e.target.value) : step1(e.target.value))} onBlur={done} onKeyDown={e => { if (e.key === 'Enter') done(); }} />;
}
/** So many minutes and seconds, like 2:00. The arrow keys go a second at a time, or ten with Shift. */
export function Length({ value, set, label, below }: { value: number; set: (v: number) => void; label: string; /** Less than nothing is allowed. */ below?: boolean }) {
  const shown = formatTime(value), [t, setT] = useState(shown), put = (v: number) => { const n = below ? v : Math.max(0, v); setT(formatTime(n)); if (n !== value) set(n); };
  useEffect(() => setT(shown), [shown]);
  const done = () => { if (t === shown) return; const v = readLength(t); if (v === undefined) setT(shown); else put(v); };
  return <input className="time short" aria-label={label} title="Minutes and seconds, like 2:00" value={t} onFocus={e => e.target.select()} onChange={e => setT(e.target.value)} onBlur={done}
    onKeyDown={e => { if (e.key === 'Enter') done(); if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); put((readLength(t) ?? value) + (e.key === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 10 : 1)); } }} />;
}
/** A time to the frame. The arrow keys go a frame at a time, or ten with Shift. */
export function Time({ value, set, fps, label, max = Infinity, disabled }: { value: number; set: (v: number) => void; fps: number; label: string; max?: number; disabled?: boolean }) {
  const shown = timecode(value, fps), [t, setT] = useState(shown);
  useEffect(() => setT(shown), [shown]);
  const put = (v: number) => { const n = Math.min(max, Math.max(0, v)); setT(timecode(n, fps)); if (Math.abs(n - value) > 0.0005) set(n); };
  const done = () => { if (t === shown) return; const v = readTime(t, fps); if (v === undefined) setT(shown); else put(v); };
  return <input className="time" aria-label={label} title="Hours, minutes, seconds and frames. You can also type seconds, like 5.5" disabled={disabled} value={t} onFocus={e => e.target.select()} onChange={e => setT(e.target.value)} onBlur={done}
    onKeyDown={e => { if (e.key === 'Enter') done(); if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); put(onFrame((readTime(t, fps) ?? value) + ((e.key === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 10 : 1)) / fps, fps)); } }} />;
}
/** A time of day, typed any way people write one. */
export function ClockTime({ hour, minute, set, label }: { hour: number; minute: number; set: (hour: number, minute: number) => void; label: string }) {
  const shown = clock12(hour, minute), [t, setT] = useState(shown);
  useEffect(() => setT(shown), [shown]);
  const done = () => { const v = t === shown ? undefined : readClock(t, { hour, minute }); setT(v ? clock12(v.hour, v.minute) : shown); if (v && (v.hour !== hour || v.minute !== minute)) set(v.hour, v.minute); };
  const by = (n: number) => { const v = readClock(t, { hour, minute }) ?? { hour, minute }, all = (v.hour * 60 + v.minute + n + 1440) % 1440; set(Math.floor(all / 60), all % 60); };
  return <input className="clock-time" aria-label={label} title="Type it like 9:30 am, 6 pm or 18:30. The arrow keys go 5 minutes at a time." value={t} onFocus={e => e.target.select()} onChange={e => setT(e.target.value)} onBlur={done} onKeyDown={e => { if (e.key === 'Enter') done(); if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); by(e.key === 'ArrowUp' ? 5 : -5); } }} />;
}
/** A text box that saves when it is left or Enter is pressed. An empty name goes back to what it was. */
export function Name({ value, set, label, className }: { value: string; set: (v: string) => void; label: string; className?: string }) {
  return <input key={value} className={className} aria-label={label} defaultValue={value} onBlur={e => { const v = e.target.value.trim(); if (v && v !== value) set(v); else e.target.value = value; }} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { e.currentTarget.value = value; e.currentTarget.blur(); e.stopPropagation(); } }} />;
}
/** A slider with its number beside it, which can be typed. `limits` is how far typing can go when that is past the slider. */
export function Slider({ label, value, set, min, max, step = 0.01, unit = '', reset, limits = [min, max] }: { label: string; value: number; set: (v: number) => void; min: number; max: number; step?: number; unit?: '%' | '°' | ''; reset?: number; limits?: [number, number] }) {
  const k = unit === '%' ? 100 : 1;
  return <div className="slider"><span>{label}</span><input type="range" aria-label={label} min={min} max={max} step={step} value={value} onChange={e => set(Number(e.target.value))} />
    <Num label={`${label} value`} value={value * k} min={limits[0] * k} max={limits[1] * k} step={Math.max(step * k, 0.01)} set={v => set(v / k)} /><small>{unit}</small>
    {reset !== undefined && <button className="quiet" title="Put back" aria-label={`Put ${label} back`} disabled={Math.abs(reset - value) < 1e-6} onClick={() => set(reset)}>↺</button>}</div>;
}
export function ColorBox({ value, set, label, alpha = true }: { value: M.RGBA; set: (c: M.RGBA) => void; label: string; alpha?: boolean }) {
  return <span className="color"><input type="color" aria-label={label} value={M.toHex(value).toLowerCase()} onChange={e => set({ ...M.hex(e.target.value)!, a: value.a === 0 ? 1 : value.a })} />
    {alpha && <input type="range" aria-label={`${label} strength`} min={0} max={1} step={0.05} value={value.a} onChange={e => set({ ...value, a: Number(e.target.value) })} />}</span>;
}
/** A choice from a list. A long one opens with a box to find things in. */
export function Pick<T extends string>({ value, set, options, label, disabled }: { value: T; set: (v: T) => void; options: { id: T; title: string }[]; label: string; disabled?: boolean }) {
  if (options.length > 14 && !disabled) return <Popover className="picker" name={label} label={<><span className="grow">{options.find(o => o.id === value)?.title}</span>▾</>}>{close => <LongList value={value} options={options} label={label} set={v => { set(v); close(); }} />}</Popover>;
  return <select aria-label={label} disabled={disabled} value={value} onChange={e => set(e.target.value as T)}>{options.map(o => <option key={o.id} value={o.id}>{o.title}</option>)}</select>;
}
function LongList<T extends string>({ value, set, options, label }: { value: T; set: (v: T) => void; options: { id: T; title: string }[]; label: string }) {
  const f = useFind(`Find: ${label}`, { focus: true, enter: () => shown[0] && set(shown[0].id) }), shown = options.filter(o => f.has(o.title)), now = useRef<HTMLButtonElement>(null);
  useEffect(() => { now.current?.scrollIntoView({ block: 'center' }); }, []);
  // It can stand inside a label, where a click beside a choice would count as one on its button.
  return <div className="long-list" onClick={e => e.preventDefault()}>{f.box}<div role="listbox" aria-label={label}>{shown.map(o => <button type="button" key={o.id} ref={o.id === value ? now : undefined} role="option" aria-selected={o.id === value} className="row-button" aria-pressed={o.id === value} onClick={() => set(o.id)}>{o.title}</button>)}{!shown.length && f.none}</div></div>;
}
export function Tabs<T extends string>({ value, set, options }: { value: T; set: (v: T) => void; options: readonly T[] }) {
  return <div className="tabs" role="tablist">{options.map(t => <button key={t} role="tab" aria-selected={t === value} onClick={() => set(t)}>{t}</button>)}</div>;
}

export interface MenuItem { title: string; run?: () => void; danger?: boolean; off?: boolean; on?: boolean; color?: M.RGBA; items?: MenuItem[] }
/** A right-click menu; an entry with `items` opens more beside it. */
export function Menu({ at, items: all, close, inside }: { at: { x: number; y: number; w?: number }; items: MenuItem[]; close: () => void; inside?: boolean }) {
  const ref = useRef<HTMLDivElement>(null), [pos, setPos] = useState({ x: at.x, y: at.y }), [open, setOpen] = useState<{ i: number; x: number; y: number; w: number }>();
  const f = useFind('Find in this menu', { many: all.length > 12 ? all.length : 0, enter: () => ref.current!.querySelector<HTMLButtonElement>('button:not(:disabled)')?.click() }), items = all.filter(m => f.has(m.title));
  useEffect(() => setOpen(undefined), [items.length]);
  useLayoutEffect(() => {
    const r = ref.current!.getBoundingClientRect(), right = at.x + (at.w ?? 0);
    setPos({ x: Math.max(4, right + r.width > innerWidth - 6 ? (at.w ? at.x - r.width : innerWidth - r.width - 6) : right), y: Math.max(4, Math.min(at.y, innerHeight - r.height - 6)) });
    // On a phone the box to find in would bring up the keyboard over the menu.
    if (!inside) ref.current!.querySelector<HTMLElement>(matchMedia('(pointer: coarse)').matches ? 'button' : 'input, button')?.focus();
  }, [at.x, at.y]);
  useEffect(() => {
    if (inside) return;
    const away = (e: Event) => { if (!(e.target as HTMLElement).closest?.('.menu')) close(); };
    addEventListener('mousedown', away, true); addEventListener('blur', close); addEventListener('close-menus', close);
    return () => { removeEventListener('mousedown', away, true); removeEventListener('blur', close); removeEventListener('close-menus', close); };
  }, []);
  const more = (i: number, el: HTMLElement) => { const r = el.getBoundingClientRect(); setOpen(items[i].items ? { i, x: r.left, y: r.top - 5, w: r.width } : undefined); };
  return <>
    <div ref={ref} className="menu" role="menu" style={{ left: pos.x, top: pos.y }} onKeyDown={e => {
      e.stopPropagation();
      const all = [...ref.current!.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')], i = all.indexOf(document.activeElement as HTMLButtonElement);
      if (e.key === 'Escape') { e.preventDefault(); close(); }
      if (e.key === 'ArrowDown') all[(i + 1) % all.length]?.focus();
      if (e.key === 'ArrowUp') all[(i - 1 + all.length) % all.length]?.focus();
    }}>{f.box}{f.on && !items.length && f.none}{items.map((m, i) => <button key={i + m.title} role="menuitem" disabled={m.off || (m.items && !m.items.length)} className={`${m.danger ? 'danger' : ''} ${open?.i === i ? 'open' : ''}`} onMouseEnter={e => more(i, e.currentTarget)}
      onClick={e => { if (m.items) return more(i, e.currentTarget); close(); m.run?.(); }}>
      {m.color && <i className="swatch" style={{ background: M.css(m.color) }} />}<span className="grow">{m.title}</span>{m.on ? '✓' : ''}{m.items ? '›' : ''}</button>)}</div>
    {open && items[open.i]?.items && <Menu key={open.i} at={open} items={items[open.i].items!} close={close} inside />}
  </>;
}
/** A button that opens a menu under itself. */
export function MenuButton({ label, items, className, title }: { label: ReactNode; items: () => MenuItem[]; className?: string; title?: string }) {
  const [at, set] = useState<{ x: number; y: number }>();
  return <><button className={className} title={title} onClick={e => { const r = e.currentTarget.getBoundingClientRect(); set({ x: r.left, y: r.bottom + 3 }); }}>{label}</button>{at && <Menu at={at} items={items()} close={() => set(undefined)} />}</>;
}

/** Something that opens under a button and closes when anything outside it is clicked. */
export function Popover({ label, children, className, title, right, name }: { /** What it is for, when its label is only what was chosen. */ name?: string; label: ReactNode; children: (close: () => void) => ReactNode; className?: string; title?: string; right?: boolean }) {
  const [at, set] = useState<DOMRect>(), ref = useRef<HTMLDivElement>(null), close = () => set(undefined), [pos, setPos] = useState({ left: 0, top: 0 });
  useLayoutEffect(() => {
    if (!at) return;
    const place = () => { const r = ref.current?.getBoundingClientRect(); if (r) setPos({ left: Math.max(6, Math.min(right ? at.right - r.width : at.left, innerWidth - r.width - 6)), top: Math.max(6, Math.min(at.bottom + 4, innerHeight - r.height - 6)) }); };
    place();
    // What is inside can grow after it opens.
    const o = new ResizeObserver(place); o.observe(ref.current!);
    return () => o.disconnect();
  }, [at]);
  useEffect(() => {
    if (!at) return;
    const away = (e: Event) => { if (!ref.current?.contains(e.target as Node)) close(); }, key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); } };
    addEventListener('mousedown', away, true); addEventListener('keydown', key, true); addEventListener('close-menus', close);
    return () => { removeEventListener('mousedown', away, true); removeEventListener('keydown', key, true); removeEventListener('close-menus', close); };
  }, [at]);
  return <><button type="button" className={className} title={title} aria-label={name} aria-expanded={!!at} onClick={e => set(at ? undefined : e.currentTarget.getBoundingClientRect())}>{label}</button>
    {at && <div ref={ref} className="popover" style={pos}>{children(close)}</div>}</>;
}

const SAMPLE = M.slide({ id: 'sample', elements: [M.element({ text: 'Amazing grace how\nsweet the sound' })] });
export const CHECKER = 'repeating-conic-gradient(#1a1a1a 0 25%, #272727 0 50%) 0 0 / 16px 16px';
export const ThemeThumb = ({ t, slide = SAMPLE }: { t: M.Theme; slide?: M.Slide }) => <span className="thumb"><Canvas small background={CHECKER}><Slide slide={slide} theme={t} /></Canvas></span>;
export const themeFolders = (s: M.ShowConfig) => [...new Set([...(s.themeFolders ?? []), ...s.themes.map(t => t.folder ?? '')])];

/** Themes by folder, each shown as it looks. `none` is offered first when given. */
export function ThemePicker({ show, value, set, none, slide, rename }: { /** Renames a folder, where that can be done. */ rename?: (folder: string) => void; show: M.ShowConfig; value?: string; set: (id: string | undefined) => void; none?: string; slide?: M.Slide }) {
  const now = show.themes.find(t => t.id === value);
  return <Popover className="picker" label={<><span className="grow">{now ? (now.folder ? `${now.folder} / ` : '') + now.name : none ?? 'Choose a theme'}</span>▾</>}>{close => <ThemeGrid show={show} value={value} none={none} slide={slide} rename={rename && (f => { close(); rename(f); })} set={id => { set(id); close(); }} />}</Popover>;
}
function ThemeGrid({ show, value, set, none, slide, rename }: { rename?: (folder: string) => void; show: M.ShowConfig; value?: string; set: (id: string | undefined) => void; none?: string; slide?: M.Slide }) {
  const folders = themeFolders(show).filter(f => show.themes.some(t => (t.folder ?? '') === f)), one = folders.length < 2, [folder, setFolder] = useState<string | undefined>(one ? folders[0] : undefined);
  const by = useSort('themes', { usual: 'az' }), inside = by.sort(show.themes.filter(t => (t.folder ?? '') === folder), t => t.name), shelves = ordered(folders.filter(Boolean), folderOrder(by.order), f => f).concat(folders.filter(f => !f));
  const f = useFind('Find a theme', { focus: true, enter: () => found[0] && set(found[0].id) }), found = f.on ? by.sort(show.themes.filter(t => f.has(t.name, t.folder)), t => t.name) : [];
  const card = (t: M.Theme) => <button key={t.id} className="card" aria-pressed={t.id === value} onClick={() => set(t.id)}><ThemeThumb t={t} slide={slide} /><b>{t.name}</b>{f.on && t.folder && <small>{t.folder}</small>}</button>;
  return <div className="theme-grid"><div className="row">{f.box}{by.button}</div>
    {f.on ? found.length ? <div className="cards">{found.map(card)}</div> : f.none : <>{none && folder === (one ? folders[0] : undefined) && <button className="row-button" aria-pressed={!value} onClick={() => set(undefined)}>{none}</button>}
    {folder === undefined ? <div className="cards">{shelves.map(f => { const all = show.themes.filter(t => (t.folder ?? '') === f); return <button key={f} className="card" title={rename && f ? 'Right-click to rename it' : undefined} onContextMenu={e => { if (rename && f) { e.preventDefault(); rename(f); } }} onClick={() => setFolder(f)}><span className="stack">{all.slice(0, 4).map(t => <ThemeThumb key={t.id} t={t} />)}</span><b>{f || 'No folder'}</b><small>{all.length} theme{all.length === 1 ? '' : 's'}</small></button>; })}</div>
      : <>{!one && <div className="row"><button className="quiet" onClick={() => setFolder(undefined)}>‹ All folders</button><b className="grow">{folder || 'No folder'}</b>{rename && folder && <button className="quiet" onClick={() => rename(folder)}>Rename folder…</button>}</div>}<div className="cards">{inside.map(card)}</div></>}</>}
  </div>;
}

export const KINDS: { id: M.Transition['kind']; title: string }[] = [{ id: 'cut', title: 'Cut' }, { id: 'dissolve', title: 'Dissolve' }, { id: 'dip', title: 'Dip to black' }, { id: 'push', title: 'Push' }, { id: 'cover', title: 'Cover' }, { id: 'wipe', title: 'Wipe' }, { id: 'zoom', title: 'Zoom' }];
export function TransitionBox({ label, value, set, usual }: { label: string; value?: M.Transition; set: (t: M.Transition | undefined) => void; /** What none is called, when that is a choice. */ usual?: string }) {
  const moves = value && ['push', 'cover', 'wipe'].includes(value.kind);
  return <Field label={label}><span className="row"><Pick label={label} value={value?.kind ?? ''} set={v => set(v ? { duration: 0.5, direction: 'left', ...value, kind: v as M.Transition['kind'] } : undefined)} options={[...(usual ? [{ id: '' as string, title: usual }] : []), ...KINDS]} />
    {value && value.kind !== 'cut' && <><Num label={`${label} seconds`} value={value.duration} min={0} max={10} step={0.1} set={duration => set({ ...value, duration })} /><span className="muted">s</span></>}
    {moves && <Pick label={`${label} direction`} value={value.direction} set={direction => set({ ...value, direction })} options={[{ id: 'left', title: 'Left' }, { id: 'right', title: 'Right' }, { id: 'up', title: 'Up' }, { id: 'down', title: 'Down' }]} />}</span></Field>;
}

/** Asks for a line of text: window.prompt isn't there in this kind of app. */
export function Ask({ title, start = '', ok, onClose, label = 'Name' }: { title: string; start?: string; ok: (v: string) => void; onClose: () => void; label?: string }) {
  const [v, set] = useState(start), go = () => { if (v.trim()) { onClose(); ok(v.trim()); } };
  return <Dialog title={title} onClose={onClose} footer={<><span className="grow" /><button onClick={onClose}>Cancel</button><button className="primary" disabled={!v.trim()} onClick={go}>OK</button></>}>
    <Field label={label}><input autoFocus data-first value={v} onFocus={e => e.target.select()} onChange={e => set(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') go(); }} /></Field></Dialog>;
}
