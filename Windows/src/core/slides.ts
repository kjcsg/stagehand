// Slides taken from one place to another, within a presentation or between them.
import * as M from './model.ts';

/** A copy of a presentation keeps its slides' ids, so a slide is named by both. */
export interface SlideRef { pid: string; id: string }
/** Where slides land: beside a slide, or without one at the end. */
export interface Spot { pid: string; id?: string; after?: boolean }
export interface Moved { from: string; id: string; to: string; as: string }

const of = (p?: M.Presentation) => p?.groups.flatMap(g => g.slides) ?? [];
/** The slides that are picked, in the order they stand in their presentations, each once. */
export function taken(ps: M.Presentation[], refs: SlideRef[]): (SlideRef & { slide: M.Slide })[] {
  return [...new Set(refs.map(r => r.pid))].flatMap(pid => of(ps.find(p => p.id === pid)).filter(s => refs.some(r => r.pid === pid && r.id === s.id)).map(slide => ({ pid, id: slide.id, slide })));
}
function put(p: M.Presentation, slides: M.Slide[], to: Spot): M.Presentation {
  if (!p.groups.length) return { ...p, groups: [M.group({ name: 'Slides', slides })] };
  // The end is that of the order it is played in, which may leave groups out.
  const home = p.groups.find(g => g.slides.some(s => s.id === to.id)) ?? p.groups.find(g => g.id === M.ordered(p).at(-1)?.group.id) ?? p.groups.at(-1)!, i = home.slides.findIndex(s => s.id === to.id), at = i < 0 ? home.slides.length : i + (to.after ? 1 : 0);
  return { ...p, groups: p.groups.map(g => (g === home ? { ...g, slides: [...g.slides.slice(0, at), ...slides, ...g.slides.slice(at)] } : g)) };
}
/** Copies of slides put in a presentation. */
export function pasted(p: M.Presentation, slides: M.Slide[], to: Spot): { p: M.Presentation; ids: string[] } {
  const l = slides.map(s => ({ ...structuredClone(s), id: M.uuid() })); return { p: put(p, l, to), ids: l.map(s => s.id) };
}
/** Slides moved: what changed, the presentation they landed in first, so that they are never in neither. */
export function moved(ps: M.Presentation[], refs: SlideRef[], to: Spot): { changed: M.Presentation[]; moves: Moved[]; ids: string[] } {
  const target = ps.find(p => p.id === to.pid), l = taken(ps, refs), none = { changed: [], moves: [], ids: [] };
  if (!target || !l.length) return none;
  const mine = l.filter(x => x.pid === to.pid).map(x => x.id);
  // Dropped on one of themselves, they gather around the nearest slide that stays.
  if (to.id && mine.includes(to.id)) {
    const all = of(target), at = all.findIndex(s => s.id === to.id), stays = (s: M.Slide) => !mine.includes(s.id);
    if (l.length === 1) return none;
    const next = all.slice(at + 1).find(stays), last = all.slice(0, at).findLast(stays); if (!next && !last) return none;
    to = last ? { pid: to.pid, id: last.id, after: true } : { pid: to.pid, id: next!.id };
  }
  const cut = (p: M.Presentation, ids: string[]) => ({ ...p, groups: p.groups.map(g => (g.slides.some(s => ids.includes(s.id)) ? { ...g, slides: g.slides.filter(s => !ids.includes(s.id)) } : g)) });
  const there = new Set(of(target).filter(s => !mine.includes(s.id)).map(s => s.id)), moves: Moved[] = [];
  const slides = l.map(x => { const as = there.has(x.id) ? M.uuid() : x.id; there.add(as); if (x.pid !== to.pid) moves.push({ from: x.pid, id: x.id, to: to.pid, as }); return as === x.id ? x.slide : { ...x.slide, id: as }; });
  const rest = [...new Set(l.map(x => x.pid))].filter(id => id !== to.pid).map(id => cut(ps.find(p => p.id === id)!, l.filter(x => x.pid === id).map(x => x.id)));
  return { changed: [put(cut(target, mine), slides, to), ...rest], moves, ids: slides.map(s => s.id) };
}
