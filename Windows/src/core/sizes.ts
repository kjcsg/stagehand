// Places for screens of another shape. Everything is laid out once, on the 1920 by 1080 canvas, which is centered on a
// screen of any other shape. A thing can also have a place of its own for one shape of screen, reaching past the canvas.
import * as M from './model.ts';

/** What can differ by shape: where a thing is, how it is turned, and how its letters fill the box. */
export interface Own { box?: M.Box; turn?: number; style?: Partial<Record<keyof M.TextStyle, unknown>> }
export type BySize = Record<string, Own>;
const LINES = ['size', 'hAlign', 'vAlign', 'lineSpacing', 'lineHeight', 'tracking', 'paragraphGap', 'margins', 'fit', 'shrinkToFit', 'lines', 'joiner'];

/** Screens of the same shape share a place, whatever their size in pixels. */
export const shapeOf = (s: { width: number; height: number }) => (s.width / s.height).toFixed(2);
export const WIDE = shapeOf({ width: 1920, height: 1080 });
/** The whole screen in the canvas's units, and how far it reaches past the canvas on the left and the top. */
export function reach(aspect: number) { const w = aspect >= 16 / 9 ? 1080 * aspect : 1920, h = aspect >= 16 / 9 ? 1080 : 1920 / aspect; return { w, h, x: (w - 1920) / 2, y: (h - 1080) / 2 }; }
/** The box moved and grown so that it is on this whole screen as it was on the canvas. */
export function spread(b: M.Box, aspect: number): M.Box { const r = reach(aspect), i = r.w / 1920, j = r.h / 1080; return { x: Math.round(b.x * i - r.x), y: Math.round(b.y * j - r.y), w: Math.round(b.w * i), h: Math.round(b.h * j) }; }

// The same thing gives the same answer, so that what hasn't changed isn't drawn again.
const made = new WeakMap<object, Map<string, unknown>>();
function once<T extends object>(o: T, key: string, make: () => T): T {
  let m = made.get(o); if (!m) made.set(o, (m = new Map()));
  let v = m.get(key) as T | undefined; if (!v) m.set(key, (v = make()));
  return v;
}
const styled = (s: M.TextStyle, own: Own): M.TextStyle => {
  if (!own.style) return s;
  const out = { ...s } as Record<string, unknown>;
  for (const [k, v] of Object.entries(own.style)) if (v === null) delete out[k]; else out[k] = v;
  return out as unknown as M.TextStyle;
};
/** A thing as it is on screens of one shape. */
export function elementAt(e: M.SlideElement, key: string): M.SlideElement {
  const o = e.bySize?.[key];
  return o ? once(e, key, () => ({ ...e, box: o.box ?? e.box, rotation: o.turn ?? e.rotation, ...(e.style ? { style: styled(e.style, o) } : {}) })) : e;
}
const some = (l: M.SlideElement[] | undefined, key: string) => !!l?.some(e => e.bySize?.[key]);
export const elementsAt = (l: M.SlideElement[], key: string) => (some(l, key) ? l.map(e => elementAt(e, key)) : l);
export function slideAt(s: M.Slide, key: string): M.Slide { return some(s.elements, key) ? once(s, key, () => ({ ...s, elements: elementsAt(s.elements, key) })) : s; }
export function themeAt(t: M.Theme, key: string): M.Theme {
  const o = t.bySize?.[key];
  return o || some(t.elements, key) ? once(t, key, () => ({ ...t, ...(o ? { textBox: o.box ?? t.textBox, textTurn: o.turn ?? t.textTurn, text: styled(t.text, o) } : {}), ...(t.elements ? { elements: elementsAt(t.elements, key) } : {}) })) : t;
}
export function itemAt(i: M.StageItem, key: string): M.StageItem {
  const o = i.bySize?.[key];
  return o ? once(i, key, () => { const n = { ...i, box: o.box ?? i.box, rotation: o.turn ?? i.rotation }; return o.style ? M.withStageStyle(n, Object.fromEntries(Object.entries(o.style).map(([k, v]) => [k, v ?? undefined]))) : n; }) : i;
}
export const layoutShape = (l: M.StageLayout) => (l.shape ? shapeOf({ width: l.shape.w, height: l.shape.h }) : WIDE);
export function layoutAt(l: M.StageLayout, key: string): M.StageLayout {
  return key !== layoutShape(l) && (some(l.extras, key) || l.items.some(i => i.bySize?.[key])) ? once(l, key, () => ({ ...l, items: l.items.map(i => itemAt(i, key)), ...(l.extras ? { extras: elementsAt(l.extras, key) } : {}) })) : l;
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
/** Puts what belongs to one shape under it; the rest is left for the thing itself. */
function parted<T extends { bySize?: BySize }>(thing: T, key: string, own: Own): T {
  const was = thing.bySize?.[key], style = own.style && Object.keys(own.style).length ? { ...was?.style, ...own.style } : was?.style;
  return { ...thing, bySize: { ...thing.bySize, [key]: { ...was, ...(own.box ? { box: own.box } : {}), ...(own.turn !== undefined ? { turn: own.turn } : {}), ...(style ? { style } : {}) } } };
}
function sorted(now: M.TextStyle, x: Partial<M.TextStyle>) {
  const own: Own['style'] = {}, rest: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(x)) { if (same(v, now[k as keyof M.TextStyle])) continue; if (LINES.includes(k)) own[k as keyof M.TextStyle] = v ?? null; else rest[k] = v; }
  return { own, rest: rest as Partial<M.TextStyle> };
}
/** A change to a thing, made while looking at one shape of screen. No key is the canvas itself. */
export function changeElement(e: M.SlideElement, key: string | undefined, x: Partial<M.SlideElement>): M.SlideElement {
  if (!key) return { ...e, ...x };
  const { box, rotation, ...y } = x, own: Own = { box, turn: rotation }; let n: M.SlideElement = e;
  if ('style' in y) {
    if (y.style && e.style) { const { own: o, rest } = sorted(elementAt(e, key).style!, { ...Object.fromEntries(Object.keys(e.style).filter(k => !(k in y.style!)).map(k => [k, undefined])), ...y.style }); own.style = o; y.style = { ...e.style, ...rest }; }
    // Back to following the theme: its letters are the theme's on every shape.
    else if (!y.style && e.bySize) n = { ...e, bySize: Object.fromEntries(Object.entries(e.bySize).map(([k, { style: _, ...o }]) => [k, o])) };
  }
  n = { ...n, ...y };
  return own.box || own.turn !== undefined || (own.style && Object.keys(own.style).length) ? parted(n, key, own) : n;
}
export function changeItem(i: M.StageItem, key: string | undefined, x: Partial<M.StageItem>, style?: Partial<M.TextStyle>): M.StageItem {
  if (!key) return M.withStageStyle({ ...i, ...x }, style ?? {});
  const { box, rotation, ...y } = x, s = style && sorted(M.stageStyle(itemAt(i, key)), style), n = M.withStageStyle({ ...i, ...y }, s?.rest ?? {});
  return box || rotation !== undefined || (s && Object.keys(s.own!).length) ? parted(n, key, { box, turn: rotation, style: s?.own }) : n;
}
/** The same for a theme's words. */
export function changeTheme(t: M.Theme, key: string | undefined, x: { textBox?: M.Box; textTurn?: number; text?: Partial<M.TextStyle> }): M.Theme {
  if (!key) return { ...t, ...x, text: { ...t.text, ...x.text } };
  const s = x.text && sorted(themeAt(t, key).text, x.text);
  return parted({ ...t, text: { ...t.text, ...s?.rest } }, key, { box: x.textBox, turn: x.textTurn, style: s?.own });
}
/** Forgets its place on one shape, so it follows the canvas there again. */
export function plainAt<T extends { bySize?: BySize }>(thing: T, key: string): T {
  if (!thing.bySize?.[key]) return thing;
  const { [key]: _, ...rest } = thing.bySize, { bySize: __, ...bare } = thing;
  return (Object.keys(rest).length ? { ...thing, bySize: rest } : bare) as T;
}

// MARK: Turned boxes

const rad = (d: number) => (d * Math.PI) / 180, neat = (n: number) => Math.round(n * 1000) / 1000;
/** What a turned box covers, upright. */
export function covers(b: M.Box, turn = 0): M.Box {
  if (!turn) return b;
  const c = Math.abs(Math.cos(rad(turn))), s = Math.abs(Math.sin(rad(turn))), w = neat(b.w * c + b.h * s), h = neat(b.w * s + b.h * c);
  return { x: neat(b.x + (b.w - w) / 2), y: neat(b.y + (b.h - h) / 2), w, h };
}
/** On its side, width and height are the ones seen. */
export const onSide = (turn = 0) => Math.abs(Math.abs(turn) % 180) === 90;
/** The place in the words of someone looking at it: its left and top edges as seen, and its size. */
export function seenPlace(b: M.Box, turn = 0): M.Box { const c = covers(b, turn); return onSide(turn) ? c : { x: c.x, y: c.y, w: b.w, h: b.h }; }
export function fromSeen(p: M.Box, turn = 0): M.Box {
  const w = onSide(turn) ? p.h : p.w, h = onSide(turn) ? p.w : p.h, c = covers({ x: 0, y: 0, w, h }, turn);
  return { x: neat(p.x - c.x), y: neat(p.y - c.y), w, h };
}
/** A box with its sides moved, given along its own turned sides. The sides that weren't moved stay where they are. */
export function pulled(b: M.Box, turn: number, by: { l: number; r: number; t: number; b: number }): M.Box {
  const w = b.w - by.l + by.r, h = b.h - by.t + by.b, dx = (by.l + by.r) / 2, dy = (by.t + by.b) / 2, c = Math.cos(rad(turn)), s = Math.sin(rad(turn));
  return { x: b.x + b.w / 2 + dx * c - dy * s - w / 2, y: b.y + b.h / 2 + dx * s + dy * c - h / 2, w, h };
}
/** Between -179 and 180. */
export const wound = (d: number) => { const n = ((Math.round(d) % 360) + 360) % 360; return n > 180 ? n - 360 : n; };

/** Whether a color is light enough to need dark letters on it. */
export const dark = (c: M.RGBA) => c.r * 0.3 + c.g * 0.59 + c.b * 0.11 > 0.42;
