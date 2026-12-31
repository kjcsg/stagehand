// What the phone remote and the browser stage view are told: what is live, what is next, and the names of things.
import * as M from './model.ts';
import { themeFills } from './view.ts';
import { formatTime, step, timerValue, type LiveState } from './live.ts';

type Lib = { show: M.ShowConfig; presentations: M.Presentation[] };
export function status(lib: Lib, live: LiveState, now: number) {
  const show = lib.show, pres = (id?: string) => lib.presentations.find(p => p.id === id), at = live.slide ?? live.announcement, p = pres(at?.presentationID), o = p ? M.ordered(p) : [], on = at && o[at.index], cue = at && step(lib, at, 1, true), next = cue && M.ordered(pres(cue.presentationID)!)[cue.index], shown = p ?? pres(live.focus?.presentationID);
  const themed = themeFills(lib, live), lit = M.layersOf(show).map(l => l.id).filter(id => live.layers[id] || themed.includes(id) || (id === M.mainLayer(show) && live.slide) || (id === M.mainMediaLayer(show) && live.media) || (id === 'announcements' && live.announcement) || (id === 'props' && live.props.length) || (id === 'messages' && live.message));
  return {
    presentation: p?.name ?? '', presentationID: p?.id ?? '', shownPresentationID: shown?.id ?? '', shownModified: shown?.modified ?? '', arrangement: shown?.arrangementID ?? '', slideIndex: at && p ? at.index : -1, slideNumber: at && p ? at.index + 1 : 0, slideCount: o.length,
    current: M.plainText(on?.slide), next: M.plainText(next?.slide), group: on?.group.name ?? '', nextGroup: next?.group.name ?? '', lookID: show.lookID ?? '', stageMessage: live.stageMessage ?? '', logo: live.logo, lit, overlays: live.props,
    timers: show.timers.map(t => ({ id: t.id, name: t.name, value: formatTime(timerValue(t, live.timers[t.id], now, show.serviceTimes)), running: !!live.timers[t.id]?.running })),
  };
}
export function slidesOf(lib: Lib, id: string) {
  const p = lib.presentations.find(x => x.id === id);
  return p && { id: p.id, slides: M.ordered(p).map(x => ({ index: x.index, number: x.index + 1, group: x.group.name, label: x.slide.label, color: M.toHex(x.group.color), text: M.plainText(x.slide), enabled: x.slide.enabled })) };
}
/** Services newest first, with today's and what is coming before the old ones. */
export function catalog(lib: Lib, now: number) {
  const { show, presentations } = lib, names = new Map(presentations.map(p => [p.id, p.name])), name = (l: { id: string; name: string }[]) => l.map(x => ({ id: x.id, name: x.name })), day = M.isoDate(new Date(now - 12 * 3600_000));
  const dated = [...show.playlists].sort((a, b) => (a.date ?? '').localeCompare(b.date ?? '')), soon = dated.filter(p => p.date && p.date >= day), rest = dated.filter(p => !soon.includes(p)).reverse();
  return {
    layers: name([...M.layersOf(show)].reverse()), looks: name(show.looks), macros: name(show.macros), overlays: name(show.props), presentations: name(presentations),
    services: [...soon, ...rest].slice(0, 30).map(s => ({ name: s.name, items: s.items.flatMap(i => { const id = i.kind.presentation?._0; return id ? (names.has(id) ? [{ id, name: i.label ?? names.get(id)! }] : []) : i.kind.header ? [{ name: i.kind.header._0 }] : []; }) })),
  };
}
