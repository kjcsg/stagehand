// Choosing transitions while running a service: a bar under the slides for the global ones, and a pop-up for one song's own.
import { useEffect, useRef, useState } from 'react';
import * as M from '../core/model.ts';
import { call } from './bridge.ts';
import { editShow, KINDS, Num, Popover, Tabs } from './kit.tsx';
import { LayerOf } from './screen.tsx';

type T = M.Transition;
const MOVES: T['kind'][] = ['push', 'cover', 'wipe'], WAYS = [['left', '←'], ['right', '→'], ['up', '↑'], ['down', '↓']] as const;
const A = 'linear-gradient(135deg,#234a68,#5e93a8)', B = 'linear-gradient(135deg,#8a4a3a,#d9a066)';
const same = (a: T, b: T) => a.kind === b.kind && (a.kind === 'cut' || (Math.abs(a.duration - b.duration) < 0.01 && (!MOVES.includes(a.kind) || a.direction === b.direction)));
const nameOf = (t: T) => (KINDS.find(k => k.id === t.kind)?.title ?? t.kind) + (t.kind === 'cut' ? '' : ` ${Math.round(t.duration * 10) / 10}s`) + (MOVES.includes(t.kind) ? ` ${WAYS.find(w => w[0] === t.direction)?.[1] ?? ''}` : '');

/** Two pictures changing back and forth with a transition while it runs. */
function Sample({ t, run }: { t: T; run: boolean }) {
  const [n, set] = useState(0), gap = Math.max(900, t.duration * 1000 + 600);
  useEffect(() => { if (!run) return; set(x => x + 1); const h = setInterval(() => set(x => x + 1), gap); return () => clearInterval(h); }, [run, gap]);
  return <span className="thumb sample"><LayerOf id={String(n)} item={n} transition={t} opaque>{x => <span className="fill" style={{ background: x % 2 ? B : A }}><b>{x % 2 ? 'B' : 'A'}</b></span>}</LayerOf></span>;
}
function Card({ t, on, pick, name }: { t: T; on: boolean; pick: () => void; name: string }) {
  const [over, set] = useState(false);
  return <button className="card" aria-pressed={on} onMouseEnter={() => set(true)} onMouseLeave={() => set(false)} onFocus={() => set(true)} onBlur={() => set(false)} onClick={pick}><Sample t={t} run={over} /><b>{name}</b></button>;
}

/** Seconds on a slider. It saves once it is let go, so one drag is one undo. */
function Length({ t, set, label }: { t: T; set: (t: T) => void; label: string }) {
  const [v, setV] = useState(t.duration), now = useRef(v); now.current = v;
  useEffect(() => setV(t.duration), [t.duration]);
  const done = () => { if (now.current !== t.duration) set({ ...t, duration: now.current }); };
  return <span className="length"><input type="range" aria-label={label} min={0.1} max={Math.max(3, t.duration)} step={0.1} disabled={t.kind === 'cut'} value={v} onChange={e => { now.current = Number(e.target.value); setV(now.current); }} onPointerUp={done} onKeyUp={done} onBlur={done} />{t.kind !== 'cut' && <><Num label={`${label}, typed`} value={v} min={0.1} max={30} step={0.1} set={duration => set({ ...t, duration })} /><small>s</small></>}</span>;
}

export function Gallery({ show, value, usual, follow, set }: { show: M.ShowConfig; value?: T; /** What applies when none is chosen, and what choosing that is called. */ usual?: T; follow?: string; set: (t: T | undefined) => void }) {
  const t = value ?? usual!, favorites = show.favoriteTransitions ?? [], starred = favorites.some(f => same(f, t)), base = { duration: t.kind === 'cut' ? 0.5 : t.duration, direction: t.direction };
  return <div className="gallery"><div className="gallery-list">
    {usual && <button className="row-button" aria-pressed={!value} onClick={() => set(undefined)}>{follow}: {nameOf(usual)}</button>}
    {favorites.length > 0 && <><h3>Favorites</h3><div className="cards">{favorites.map((f, i) => <Card key={i + nameOf(f)} t={f} on={!!value && same(f, value)} pick={() => set({ ...f })} name={nameOf(f)} />)}</div></>}
    <h3>All</h3><div className="cards">{KINDS.map(k => <Card key={k.id} t={{ ...base, kind: k.id }} on={value?.kind === k.id} pick={() => set({ ...base, kind: k.id })} name={k.title} />)}</div></div>
    <div className="gallery-side"><Sample key={nameOf(t)} t={t} run /><b>{nameOf(t)}</b>
      {value && <><Length t={value} set={set} label="Transition seconds" />{MOVES.includes(value.kind) && <div className="row">{WAYS.map(([d, s]) => <button key={d} aria-label={d} aria-pressed={value.direction === d} onClick={() => set({ ...value, direction: d })}>{s}</button>)}</div>}</>}
      <button aria-pressed={starred} onClick={() => editShow({ favoriteTransitions: starred ? favorites.filter(f => !same(f, t)) : [...favorites, { ...t }] })}>{starred ? '★ Favorite' : '☆ Add to favorites'}</button></div></div>;
}

/** The global transitions, always in reach. */
export function TransitionBar({ show, p }: { show: M.ShowConfig; p?: M.Presentation }) {
  const one = (label: string, t: T, set: (t: T) => void, own: boolean) => { const quick = (kind: T['kind']) => set({ ...t, kind, duration: t.duration || 0.5 }); return <div className="quick" role="group" aria-label={`${label} transition`}><span className="muted">{label}</span>
    <button aria-pressed={t.kind === 'cut'} onClick={() => quick('cut')}>Cut</button><button aria-pressed={t.kind === 'dissolve'} onClick={() => quick('dissolve')}>Dissolve</button>
    <Popover className={t.kind !== 'cut' && t.kind !== 'dissolve' ? 'lit' : ''} title={`More ${label.toLowerCase()} transitions`} label={`${t.kind !== 'cut' && t.kind !== 'dissolve' ? KINDS.find(k => k.id === t.kind)?.title : 'More'} ▾`}>{() => <Gallery show={show} value={t} set={x => { if (x) set(x); }} />}</Popover>
    <Length t={t} set={set} label={`${label} transition seconds`} />{own && <small className="own" title="The presentation picked has a transition of its own, so this one doesn't apply to it">Overridden here</small>}</div>; };
  return <>{one('Words', show.slideTransition, slideTransition => editShow({ slideTransition }), !!p?.slideTransition)}{one('Media', show.mediaTransition, mediaTransition => editShow({ mediaTransition }), !!p?.mediaTransition)}</>;
}

/** One presentation's own transitions, used in place of the global ones. */
export function OwnTransition({ show, p }: { show: M.ShowConfig; p: M.Presentation }) {
  const [tab, setTab] = useState<'Words' | 'Media'>('Words'), key = tab === 'Words' ? 'slideTransition' : 'mediaTransition', own = [p.slideTransition, p.mediaTransition].filter((x): x is T => !!x);
  return <Popover right className={own.length ? 'lit' : ''} title={own.length ? 'This presentation has its own transitions' : 'Follows the global transitions'} label={`Transition${own.length ? `: ${own.map(nameOf).join(', ')}` : ''} ▾`}>{() => <><Tabs value={tab} set={setTab} options={['Words', 'Media'] as const} /><Gallery key={tab} show={show} value={p[key]} usual={show[key]} follow={`Follow Global ${tab === 'Words' ? 'Word' : 'Media'} Transition`} set={t => void call('update', { ...p, [key]: t })} /></>}</Popover>;
}
