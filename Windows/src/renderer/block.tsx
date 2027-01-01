// One presentation in the middle of the window: its header and its slides. A service shows one after another.
import { command, copies } from '../core/platform.ts';
import { memo, useEffect, useLayoutEffect, useRef, useState, type DragEvent, type MouseEvent, type ReactNode } from 'react';
import * as M from '../core/model.ts';
import type { SlideRef } from '../core/slides.ts';
import { dark } from '../core/sizes.ts';
import { themeFor } from '../core/view.ts';
import type { Turn } from '../core/live.ts';
import { ArrangeButton, SlideshowButton } from './arrange.tsx';
import { describe } from './actions.tsx';
import { CHECKER } from './kit.tsx';
import { Plays } from './plays.tsx';
import { TurnBar } from './playing.tsx';
import { lostIn, useLost } from './ready.ts';
import { Canvas, Slide } from './slide.tsx';
import { OwnTransition } from './transitions.tsx';

/** Whether dark letters read better on a color. */
export { dark };

/** Which side of the slide under the pointer dropped slides go. */
export const sideOf = (e: { clientX: number; currentTarget: EventTarget }) => { const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); return e.clientX > r.left + r.width / 2; };
const clean = (e: Element) => e.classList.remove('takes', 'before', 'after');
/** Over a slide that uses a file that can't be found: too big to overlook while going through a service. */
function Lost({ x, theme }: { x: M.Slide; theme?: M.MediaRef }) {
  const r = useLost(), a = lostIn(x, r), b = theme ? lostIn(theme, r) : undefined, missing = [...a.missing, ...(b?.missing ?? [])], bad = [...a.bad, ...(b?.bad ?? [])], l = [...missing, ...bad];
  return l.length ? <span className="lost" role="img" aria-label={`${missing.length ? 'Media missing' : "Media can't be shown"}: ${l.join(', ')}`}><b>!</b><strong>{missing.length ? 'Media missing' : "Media can't be shown"}</strong><small>{l[0].split(/[\\/]/).pop()}{l.length > 1 && ` and ${l.length - 1} more`}</small></span> : null;
}
/** The same beside a name in a list. */
export function LostMark({ x }: { x: M.Presentation }) { const r = useLost(), { missing, bad } = lostIn(x, r), n = missing.length + bad.length; return n ? <span className="lost-mark" title={`${n} media file${n === 1 ? '' : 's'} missing or can't be shown`} aria-label="Media missing">!</span> : null; }
const Thumb = memo(function Thumb({ x, pid, picked, pick, drag, tag, theme, live, turn, fire, menu, drop, actions }: { pid: string; picked: boolean; pick: (range: boolean) => void; drag: () => SlideRef[]; x: M.PlaySlide; tag?: M.RGBA; theme: M.Theme; live: boolean; turn?: Turn; fire: (i: number) => void; menu: (e: MouseEvent) => void; drop: (e: DragEvent) => void; actions: { text: string; color?: M.RGBA }[] }) {
  // Macros are shown in their own colors; past three, and for everything else, a count.
  const colored = actions.filter(a => a.color), rest = [...colored.slice(3), ...actions.filter(a => !a.color)];
  const ref = useRef<HTMLButtonElement>(null), s = x.slide;
  useEffect(() => { if (live) ref.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, [live]);
  return <button ref={ref} draggable data-slide={`${pid} ${s.id}`} aria-selected={picked} onDragStart={e => { e.dataTransfer.setData('text/slide', JSON.stringify(drag())); e.dataTransfer.effectAllowed = 'copyMove'; }} onDragOver={e => { const c = e.currentTarget, t = e.dataTransfer.types; if (t.includes('text/slide')) { e.preventDefault(); e.stopPropagation(); e.dataTransfer.dropEffect = copies(e) ? 'copy' : 'move'; const after = sideOf(e); c.classList.toggle('after', after); c.classList.toggle('before', !after); } else if (['text/media', 'text/macro', 'text/overlay'].some(x => t.includes(x))) { e.preventDefault(); c.classList.add('takes'); } }} onDragLeave={e => clean(e.currentTarget)} onDrop={e => { clean(e.currentTarget); drop(e); }} className={`slide ${live ? 'live' : ''} ${picked ? 'chosen' : ''}`} aria-label={`${x.group.name}, slide ${x.index + 1}`} onClick={e => { if (command(e) || e.shiftKey) pick(e.shiftKey); else fire(x.index); }} onContextMenu={menu}>
    <span className="thumb"><Canvas small background={CHECKER}><Slide slide={s} theme={theme} slideMedia /></Canvas><Lost x={s} theme={s.media ? undefined : theme.media} />{!s.enabled && <span className="skip">Skipped</span>}{actions.length > 0 && <span className="acts" title={actions.map(a => a.text).join('\n')}>{actions.filter(a => a.color).slice(0, 3).map((a, i) => <span key={i} style={{ background: M.css(a.color!), color: dark(a.color!) ? '#14171a' : '#fff' }}>{a.text}</span>)}{rest.length > 0 && <span>{rest.length === 1 ? rest[0].text : rest.length === actions.length ? `${rest.length} actions` : `+${rest.length}`}</span>}</span>}<Plays s={s} />{live && turn && <TurnBar t={turn} />}</span>
    <span className="slide-foot" style={{ background: M.css(x.group.color), color: dark(x.group.color) ? '#14171a' : '#fff' }}><b>{x.index + 1}</b>{x.slideIndex === 0 && <span>{x.group.name}</span>}<span className="grow" /><span className="slide-label" style={tag && { background: M.css(tag), color: dark(tag) ? '#14171a' : '#fff', padding: '0 6px', borderRadius: 3 }}>{s.label}</span>{s.chords ? <span title="Has chords">♯</span> : null}{M.waitsFor(s) ? <span title={`Goes to the next slide when its ${M.waitsFor(s)} ends`}>after {M.waitsFor(s)}</span> : s.autoAdvance !== undefined && <span title="Goes to the next slide by itself">{s.autoAdvance}s</span>}</span></button>;
});

export interface BlockActions { chosen: SlideRef[]; pick: (p: M.Presentation, id: string, range: boolean) => void; drag: (p: M.Presentation, id: string) => SlideRef[]; dropEnd: (e: DragEvent, p: M.Presentation) => void; update: (p: M.Presentation) => void; details: () => void; edit: (slideID: string) => void; menu: (e: MouseEvent, p: M.Presentation, x: M.PlaySlide) => void; drop: (e: DragEvent, p: M.Presentation, x: M.PlaySlide) => void }
/** Its slides are only drawn when it's near the part of the list on show, so a long service stays quick. */
export function Block({ p, title, show, picked, liveAt, more = 0, turn, size, fire, act, tools, lone }: { p: M.Presentation; title?: string; show: M.ShowConfig; picked: boolean; liveAt?: number; /** Words of the live slide that still wait for Next. */ more?: number; turn?: Turn; size: number; fire: (i: number) => void; act: BlockActions; tools?: ReactNode; lone: boolean }) {
  const ref = useRef<HTMLElement>(null), grid = useRef<HTMLDivElement>(null), [near, setNear] = useState(lone), [wide, setWide] = useState(900), slides = M.ordered(p), skipped = slides.filter(x => !x.slide.enabled).length;
  useEffect(() => { if (lone) return setNear(true); const o = new IntersectionObserver(l => setNear(l[0].isIntersecting), { root: ref.current!.closest('.flow-list'), rootMargin: '900px 0px' }); o.observe(ref.current!); return () => o.disconnect(); }, [lone]);
  useLayoutEffect(() => { const e = grid.current!, o = new ResizeObserver(() => setWide(e.clientWidth)); o.observe(e); return () => o.disconnect(); }, []);
  const across = Math.max(1, Math.floor((wide - 24 + 12) / (size + 12))), one = (wide - 24 - (across - 1) * 12) / across, tall = Math.ceil(slides.length / across) * ((one - 4) * 9 / 16 + 25 + 12) + 12;
  return <section ref={ref} className={`block ${picked && !lone ? 'picked' : ''} ${liveAt !== undefined ? 'live' : ''}`} aria-label={title ?? p.name}>
    <div className="row bar block-head"><h1>{title ?? p.name}</h1>{liveAt !== undefined && <span className="live-tag">LIVE</span>}{liveAt !== undefined && more > 0 && <span className="muted" role="status">{more} more on this slide with Next</span>}{tools}<span className="grow" />
      <ArrangeButton p={p} set={x => act.update({ ...p, ...x })} /><SlideshowButton p={p} set={x => act.update({ ...p, ...x })} /><OwnTransition show={show} p={p} /><button onClick={act.details}>Details</button><button disabled={!slides.length} onClick={() => act.edit(slides[liveAt ?? 0]?.slide.id ?? slides[0].slide.id)}>Edit slides</button></div>
    {skipped > 0 && <div className="row bar notice"><span>{skipped} of {slides.length} slides are marked to be skipped, so Next passes over them. Clicking them still works.</span><button onClick={() => act.update({ ...p, groups: p.groups.map(g => ({ ...g, slides: g.slides.map(x => ({ ...x, enabled: true })) })) })}>Use them all</button></div>}
    <div ref={grid} className="grid" onDragOver={e => { if (e.dataTransfer.types.includes('text/slide')) { e.preventDefault(); e.dataTransfer.dropEffect = copies(e) ? 'copy' : 'move'; } }} onDrop={e => act.dropEnd(e, p)} data-testid={picked ? 'slides' : undefined} style={near ? { gridTemplateColumns: `repeat(auto-fill, minmax(${size}px, 1fr))` } : { height: tall }}>{near && slides.map(x => <Thumb key={`${x.index}-${x.slide.id}`} pid={p.id} picked={act.chosen.some(c => c.pid === p.id && c.id === x.slide.id)} pick={range => act.pick(p, x.slide.id, range)} drag={() => act.drag(p, x.slide.id)} x={x} tag={show.labels?.find(l => l.name === x.slide.label)?.color} theme={themeFor(show, p, x.slide)} live={liveAt === x.index} turn={liveAt === x.index ? turn : undefined} fire={fire} menu={e => act.menu(e, p, x)} drop={e => act.drop(e, p, x)} actions={x.slide.actions.map(a => { const m = a.macro && show.macros.find(y => y.id === a.macro._0); return m ? { text: m.name, color: m.color } : { text: describe(a, show) }; })} />)}{!slides.length && <p className="muted">No slides in this arrangement.</p>}</div>
  </section>;
}
