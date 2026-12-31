// Lining things up on a screen: the grid, the lines that show what is level with what, and moves of several things at once.
import { nameUnder, outputBox, packed, type Box, type ScreenConfig, type StageLayout } from './model.ts';
import { covers, reach } from './sizes.ts';

export interface Thing { id: string; box: Box; turn?: number }
const right = (b: Box) => b.x + b.w, low = (b: Box) => b.y + b.h, midX = (b: Box) => b.x + b.w / 2, midY = (b: Box) => b.y + b.h / 2;
/** The box around all of them, as seen. */
export function around(l: Thing[]): Box {
  const b = l.map(t => covers(t.box, t.turn)), x = Math.min(...b.map(q => q.x)), y = Math.min(...b.map(q => q.y));
  return { x, y, w: Math.max(...b.map(right)) - x, h: Math.max(...b.map(low)) - y };
}
export type How = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom' | 'across' | 'down';
/** Where each goes to be level with the others inside `within`, or spaced evenly between the outer two. */
export function lined(l: Thing[], how: How, within = around(l)): Thing[] {
  if (how === 'across' || how === 'down') {
    if (l.length < 3) return l;
    const a = how === 'across' ? 'x' : 'y', s = how === 'across' ? 'w' : 'h', seen = l.map(t => ({ t, c: covers(t.box, t.turn) })).sort((p, q) => p.c[a] + p.c[s] / 2 - q.c[a] - q.c[s] / 2), from = Math.min(...seen.map(p => p.c[a])), all = Math.max(...seen.map(p => p.c[a] + p.c[s])) - from, gap = (all - seen.reduce((n, p) => n + p.c[s], 0)) / (l.length - 1);
    let at = from; const to = new Map(seen.map(({ t, c }) => { const by = at - c[a]; at += c[s] + gap; return [t.id, by]; }));
    return l.map(t => ({ ...t, box: { ...t.box, [a]: Math.round(t.box[a] + to.get(t.id)!) } }));
  }
  return l.map(t => {
    const c = covers(t.box, t.turn), x = how === 'left' ? within.x - c.x : how === 'center' ? midX(within) - midX(c) : how === 'right' ? right(within) - right(c) : 0, y = how === 'top' ? within.y - c.y : how === 'middle' ? midY(within) - midY(c) : how === 'bottom' ? low(within) - low(c) : 0;
    return { ...t, box: { ...t.box, x: Math.round(t.box.x + x), y: Math.round(t.box.y + y) } };
  });
}
/** All of them made bigger or smaller together, away from the corner at x and y. */
export const scaled = (l: Thing[], x: number, y: number, k: number): Thing[] => l.map(t => { const w = t.box.w * k, h = t.box.h * k; return { ...t, box: { x: Math.round(x + (midX(t.box) - x) * k - w / 2), y: Math.round(y + (midY(t.box) - y) * k - h / 2), w: Math.round(w), h: Math.round(h) } }; });

export interface Grid { on: boolean; snap: boolean; kind: 'parts' | 'squares'; across: number; down: number; size: number; strength: number }
export const GRID: Grid = { on: false, snap: true, kind: 'parts', across: 12, down: 6, size: 60, strength: 0.35 };
/** Where the grid's lines are on the canvas, for a screen of this shape. Squares are counted from the middle, so both sides match. */
export function gridLines(g: Grid, aspect: number): { x: number[]; y: number[] } {
  const r = reach(aspect), even = (from: number, long: number, n: number) => Array.from({ length: Math.max(1, Math.round(n)) - 1 }, (_, i) => from + (long * (i + 1)) / Math.max(1, Math.round(n)));
  if (g.kind === 'parts') return { x: even(-r.x, r.w, g.across), y: even(-r.y, r.h, g.down) };
  const s = Math.max(10, g.size), out = (mid: number, long: number) => { const n = Math.ceil(long / 2 / s) - 1; return Array.from({ length: n * 2 + 1 }, (_, i) => mid + (i - n) * s); };
  return { x: out(960, r.w), y: out(540, r.h) };
}
export interface Level { x: { at: number; center: boolean }[]; y: { at: number; center: boolean }[]; dots: { x: number; y: number }[] }
/** What a box is level with: the middles and edges of the others and of the screen. */
export function level(b: Box, others: Box[], aspect: number, near = 0.6): Level {
  const r = reach(aspect), same = (p: number, q: number) => Math.abs(p - q) < near, out: Level = { x: [], y: [], dots: [] };
  const put = (l: Level['x'], at: number, center: boolean) => { if (!l.some(q => same(q.at, at))) l.push({ at, center }); };
  const midsX = others.filter(o => same(midX(o), midX(b))), midsY = others.filter(o => same(midY(o), midY(b)));
  if (midsX.length || same(midX(b), 960)) put(out.x, midX(b), true); if (midsY.length || same(midY(b), 540)) put(out.y, midY(b), true);
  for (const o of new Set([...midsX, ...midsY])) out.dots.push({ x: midX(o), y: midY(o) });
  if (out.x.length || out.y.length) out.dots.push({ x: midX(b), y: midY(b) });
  for (const v of [b.x, right(b)]) if (same(v, -r.x) || same(v, 1920 + r.x) || others.some(o => same(o.x, v) || same(right(o), v))) put(out.x, v, false);
  for (const v of [b.y, low(b)]) if (same(v, -r.y) || same(v, 1080 + r.y) || others.some(o => same(o.y, v) || same(low(o), v))) put(out.y, v, false);
  return out;
}
/** The biggest empty part of `area` that none of these is in. Things that are behind nearly everything don't count. */
export function emptyPart(area: Box, taken: Box[]): Box {
  const inside = taken.map(b => { const x = Math.max(b.x, area.x), y = Math.max(b.y, area.y); return { x, y, w: Math.min(right(b), right(area)) - x, h: Math.min(low(b), low(area)) - y }; }).filter(b => b.w > 0 && b.h > 0 && b.w * b.h < area.w * area.h * 0.6).slice(0, 14);
  const xs = [...new Set([area.x, right(area), ...inside.flatMap(b => [b.x, right(b)])])].sort((p, q) => p - q), ys = [...new Set([area.y, low(area), ...inside.flatMap(b => [b.y, low(b)])])].sort((p, q) => p - q);
  let best: Box | undefined;
  for (let i = 0; i < xs.length; i++) for (let j = i + 1; j < xs.length; j++) {
    const w = xs[j] - xs[i], here = inside.filter(b => b.x < xs[j] && right(b) > xs[i]);
    for (let m = 0; m < ys.length; m++) for (let n = m + 1; n < ys.length; n++) { const h = ys[n] - ys[m]; if (best && w * h <= best.w * best.h) continue; if (here.some(b => b.y < ys[n] && low(b) > ys[m])) break; best = { x: xs[i], y: ys[m], w, h }; }
  }
  return best && best.w * best.h > area.w * area.h * 0.15 ? best : area;
}
/** The rows things stand in, top first, each from left to right. */
export function rowsOf(l: Box[]): number[][] {
  const rows: number[][] = [];
  for (const i of l.map((_, i) => i).sort((a, b) => midY(l[a]) - midY(l[b]))) { const row = rows.at(-1), mid = row && row.reduce((n, k) => n + midY(l[k]), 0) / row.length; if (row && Math.abs(midY(l[i]) - mid!) < Math.min(l[i].h, ...row.map(k => l[k].h)) / 2) row.push(i); else rows.push([i]); }
  return rows.map(r => r.sort((a, b) => midX(l[a]) - midX(l[b])));
}
/** Puts the outputs of a layout, in the rows they stand in, as big as they go in the part of `area` nothing else is in, with their names below them. */
export function fitted(l: StageLayout, screens: ScreenConfig[], area: Box): StageLayout {
  const on = l.items.flatMap(i => { const c = i.kind === 'screen' ? screens.find(c => c.id === i.screenID) : undefined; return c ? [{ i, c, box: outputBox(i.box, c) }] : []; }); if (!on.length) return l;
  // An output's name is the text that says it, the nearest below when there are several.
  const names = new Map<string, string>(), far = (e: Box, o: Box) => Math.hypot(e.x + e.w / 2 - o.x - o.w / 2, e.y - o.y - o.h);
  for (const { i, c, box } of on) { const e = (l.extras ?? []).filter(e => e.kind === 'text' && !names.has(e.id) && e.text.trim() === c.name.trim()).sort((a, b) => far(a.box, box) - far(b.box, box))[0]; if (e) names.set(e.id, i.id); }
  const rest = [...l.items.filter(i => !on.some(o => o.i.id === i.id)), ...(l.extras ?? []).filter(e => !names.has(e.id))].map(t => covers(t.box, t.rotation)), space = emptyPart(area, rest), rows = rowsOf(on.map(o => o.box)), order = rows.flat();
  let spots = packed(order.map(i => on[i].c), space.w, space.h, rows.map(r => r.length)); if (!spots.length) spots = packed(order.map(i => on[i].c), space.w, space.h); if (!spots.length) return l;
  const at = new Map(order.map((i, k) => [on[i].i.id, { ...spots[k], x: Math.round(spots[k].x + space.x), y: Math.round(spots[k].y + space.y) }]));
  return { ...l, items: l.items.map(i => (at.has(i.id) ? { ...i, box: at.get(i.id)!, rotation: undefined } : i)), ...(l.extras ? { extras: l.extras.map(e => (names.has(e.id) ? { ...e, box: nameUnder(at.get(names.get(e.id)!)!) } : e)) } : {}) };
}
