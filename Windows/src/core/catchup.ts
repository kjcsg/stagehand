// Early versions brought ProPresenter's words over without how they fit their box or how tall their lines are. This adds
// those to things already here, and only to words nobody has changed the sizing of since.
import * as M from './model.ts';

type Sizing = Pick<M.TextStyle, 'fit' | 'shrinkToFit' | 'lineHeight'>;
const untouched = (s: M.TextStyle) => s.fit === undefined && s.shrinkToFit && s.lineHeight === undefined;
const sizing = (s: M.TextStyle): Sizing | undefined => (untouched(s) ? undefined : { fit: s.fit, shrinkToFit: s.shrinkToFit, ...(s.lineHeight !== undefined ? { lineHeight: s.lineHeight } : {}) });
const sized = (s: M.TextStyle | undefined, from: M.TextStyle | undefined) => { const x = s && from && untouched(s) && sizing(from); return x ? { ...s, ...x } : s; };
/** The same list when nothing in it changed, so nothing is saved for nothing. */
const each = <T>(l: T[], f: (x: T) => T): T[] => { const n = l.map(f); return n.every((x, i) => x === l[i]) ? l : n; };

function elements(now: M.SlideElement[], from: (id: string) => M.TextStyle | undefined): M.SlideElement[] {
  return each(now, e => { const style = sized(e.style, from(e.id)); return style === e.style ? e : { ...e, style }; });
}
const byID = (l: M.SlideElement[] = []) => { const m = new Map(l.map(e => [e.id, e.style])); return (id: string) => m.get(id); };

export function presentation(p: M.Presentation, from: M.Presentation): M.Presentation {
  const slides = new Map(from.groups.flatMap(g => g.slides).map(s => [s.id, byID(s.elements)])), any = new Map<string, M.TextStyle | undefined>();
  // A slide used twice in the file gets a new id each time, so its boxes are also known by their own ids, where those agree.
  for (const e of from.groups.flatMap(g => g.slides).flatMap(s => s.elements)) any.set(e.id, any.has(e.id) && JSON.stringify(any.get(e.id) && sizing(any.get(e.id)!)) !== JSON.stringify(e.style && sizing(e.style)) ? undefined : e.style);
  const groups = each(p.groups, g => { const l = each(g.slides, s => { const n = elements(s.elements, slides.get(s.id) ?? (id => any.get(id))); return n === s.elements ? s : { ...s, elements: n }; }); return l === g.slides ? g : { ...g, slides: l }; });
  return groups === p.groups ? p : { ...p, groups };
}
export function theme(t: M.Theme, from: M.Theme): M.Theme {
  const text = sized(t.text, from.text)!, own = t.elements && elements(t.elements, byID(from.elements));
  return text === t.text && own === t.elements ? t : { ...t, text, ...(own ? { elements: own } : {}) };
}
export function overlay(p: M.Prop, from: M.Prop): M.Prop { const l = elements(p.elements, byID(from.elements)); return l === p.elements ? p : { ...p, elements: l }; }
export function stage(l: M.StageLayout, from: M.StageLayout): M.StageLayout {
  const items = each(l.items, i => { const f = from.items.find(x => x.id === i.id && x.kind === i.kind), x = f && untouched(M.stageStyle(i)) && sizing(M.stageStyle(f)); return x ? M.withStageStyle(i, x) : i; }), extras = l.extras && elements(l.extras, byID(from.extras));
  return items === l.items && extras === l.extras ? l : { ...l, items, ...(extras ? { extras } : {}) };
}
