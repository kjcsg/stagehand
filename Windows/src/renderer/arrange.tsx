// The order a presentation's sections are used in, changed by dragging them; and running its slides by themselves.
import { useState, type DragEvent } from 'react';
import * as M from '../core/model.ts';
import { az } from '../core/sort.ts';
import { nextName } from '../core/names.ts';
import { Ask, Check, Field, Num, Popover } from './kit.tsx';

type Change = (x: Partial<M.Presentation>) => void;

/** Drag a section along the row to move it, or from the list below to use it again. */
export function Arrange({ p, set }: { p: M.Presentation; set: Change }) {
  const arr = p.arrangements.find(a => a.id === p.arrangementID), order = arr?.groupIDs ?? p.groups.map(g => g.id), [over, setOver] = useState<number>(), [ask, setAsk] = useState(false);
  const put = (groupIDs: string[]) => {
    if (arr) return set({ arrangements: p.arrangements.map(a => (a.id === arr.id ? { ...a, groupIDs } : a)) });
    // The song as written is left alone, so changing it starts an arrangement.
    const a = { id: M.uuid(), name: nextName('Arrangement', p.arrangements.map(x => x.name)), groupIDs };
    set({ arrangements: [...p.arrangements, a], arrangementID: a.id });
  };
  const drop = (at: number) => (e: DragEvent) => {
    const from = e.dataTransfer.getData('text/place'), id = e.dataTransfer.getData('text/section'); setOver(undefined);
    if (!from && !id) return;
    e.preventDefault(); e.stopPropagation();
    const n = [...order];
    if (from) { const i = Number(from), [m] = n.splice(i, 1); n.splice(at > i ? at - 1 : at, 0, m); } else n.splice(at, 0, id);
    put(n);
  };
  const drags = (at: number) => ({ onDragOver: (e: DragEvent) => { if (['text/place', 'text/section'].some(t => e.dataTransfer.types.includes(t))) { e.preventDefault(); e.stopPropagation(); setOver(at); } }, onDrop: drop(at) });
  return <div className="arrange">
    <div className="row"><select aria-label="Arrangement" value={arr?.id ?? ''} onChange={e => set({ arrangementID: e.target.value || undefined })}><option value="">Groups as Written</option>{az(p.arrangements).map(a => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
      <button onClick={() => { const a = { id: M.uuid(), name: nextName('Arrangement', p.arrangements.map(x => x.name)), groupIDs: order }; set({ arrangements: [...p.arrangements, a], arrangementID: a.id }); }}>New</button>
      {arr && <><button onClick={() => setAsk(true)}>Rename…</button><button className="danger" onClick={() => set({ arrangements: p.arrangements.filter(a => a !== arr), arrangementID: undefined })}>Delete</button></>}</div>
    <p className="muted">Drag sections into the order you want.</p>
    <div className="order" data-testid="order" {...drags(order.length)} onDragLeave={() => setOver(undefined)}>{order.map((id, i) => { const g = p.groups.find(x => x.id === id); return g && <span key={i + id} draggable className={`section-chip ${over === i ? 'before' : ''}`} style={{ background: M.css({ ...g.color, a: 0.5 }), borderColor: M.css(g.color) }} onDragStart={e => { e.dataTransfer.setData('text/place', String(i)); e.dataTransfer.effectAllowed = 'move'; }} {...drags(i)}>{g.name}<button className="quiet" aria-label={`Take out ${g.name}`} onClick={() => put(order.filter((_, k) => k !== i))}>✕</button></span>; })}{!order.length && <span className="muted">Drag a section here</span>}</div>
    <h3>Sections, to drag in or click to add at the end</h3>
    <div className="order from">{p.groups.map(g => <button key={g.id} draggable className="section-chip" style={{ background: M.css({ ...g.color, a: 0.5 }), borderColor: M.css(g.color) }} onDragStart={e => { e.dataTransfer.setData('text/section', g.id); e.dataTransfer.effectAllowed = 'copyMove'; }} onClick={() => put([...order, g.id])}>{g.name}</button>)}</div>
    {ask && arr && <Ask title="Rename arrangement" start={arr.name} ok={name => set({ arrangements: p.arrangements.map(a => (a === arr ? { ...a, name } : a)) })} onClose={() => setAsk(false)} />}
  </div>;
}
export function ArrangeButton({ p, set }: { p: M.Presentation; set: Change }) {
  const arr = p.arrangements.find(a => a.id === p.arrangementID);
  return <Popover right className={arr ? 'lit' : ''} title="The order its groups are used in" label={`${arr ? `Arrangement: ${arr.name}` : 'Arrangement'} ▾`}>{() => <Arrange p={p} set={set} />}</Popover>;
}

/** Slides that move on by themselves. */
export function SlideshowButton({ p, set }: { p: M.Presentation; set: Change }) {
  const s = p.slideshow ?? { on: false, seconds: 8 }, put = (x: Partial<typeof s>) => set({ slideshow: { ...s, ...x } }), own = p.groups.flatMap(g => g.slides).filter(x => x.autoAdvance !== undefined || x.afterMedia).length;
  return <Popover right className={s.on ? 'lit' : ''} title="Move through the slides by themselves" label={`${s.on ? `Slideshow: ${s.seconds}s` : 'Slideshow'} ▾`}>{() => <div className="slideshow">
    <Check label="Slideshow mode" on={s.on} set={on => put({ on })} /><Field label="Seconds each slide stays on"><Num label="Seconds each slide stays on" value={s.seconds} min={0.5} max={3600} step={0.5} set={seconds => put({ seconds })} /></Field>
    <Check label="Loop back to the start after the last slide" on={p.loops} set={loops => set({ loops })} />
    {own > 0 && <p className="muted">{own} slide{own === 1 ? ' moves on in its own way and keeps' : 's move on in their own way and keep'} it. <button className="link" onClick={() => set({ groups: p.groups.map(g => ({ ...g, slides: g.slides.map(x => { const { autoAdvance: _, afterMedia: __, ...rest } = x; return rest; }) })) })}>Use this time for all</button></p>}</div>}</Popover>;
}
