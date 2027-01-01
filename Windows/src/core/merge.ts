// Brings two copies of a library together, knowing how both were when they last agreed. What only one side changed is
// taken from it. What both changed is put together piece by piece, and where the same piece differs both are kept.
// An edit always wins over a deletion.
import * as M from './model.ts';

export interface Library { show: M.ShowConfig; presentations: M.Presentation[] }
export interface Merged extends Library { notes: string[]; /** Presentations of mine that the other deleted, and of theirs that were deleted here. */ removed: number; dropped: number }
type Any = any;

const plain = (v: Any) => !!v && typeof v === 'object' && !Array.isArray(v);
/** The same, whatever order the keys come in. When a presentation was last saved doesn't count. */
export function same(a: Any, b: Any): boolean {
  if (a === b) return true;
  if (a == null || b == null) return a == null && b == null;
  if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((x, i) => same(x, b[i]));
  if (!plain(a) || !plain(b)) return false;
  for (const k of Object.keys(a)) if (k !== 'modified' && !same(a[k], b[k])) return false;
  for (const k of Object.keys(b)) if (k !== 'modified' && b[k] != null && a[k] == null) return false;
  return true;
}
const listed = (v: Any): v is { id: string }[] => Array.isArray(v) && v.length > 0 && v.every(x => plain(x) && typeof x.id === 'string') && new Set(v.map(x => x.id)).size === v.length;
/** Things that only make sense whole: colors, boxes, and values that are one of several kinds. */
const whole = (m: Any, t: Any) => 'r' in m || 'r' in t || ('w' in m && 'h' in m) || ((Object.keys(m).length === 1 || Object.keys(t).length === 1) && Object.keys(m).sort().join() !== Object.keys(t).sort().join());

/** `clash` is told of every piece that both changed in different ways; mine is used there. */
function pieces(b: Any, m: Any, t: Any, clash: (at: string) => void, at = ''): Any {
  if (same(m, t)) return m;
  if (same(b, m)) return t;
  if (same(b, t)) return m;
  if (plain(m) && plain(t) && !whole(m, t)) {
    const out: Any = {}, was = plain(b) ? b : {};
    for (const k of new Set([...Object.keys(m), ...Object.keys(t)])) {
      const v = k === 'modified' ? (String(m[k] ?? '') > String(t[k] ?? '') ? m[k] : t[k]) : pieces(was[k], m[k], t[k], clash, `${at}.${k}`);
      if (v !== undefined) out[k] = v;
    }
    return out;
  }
  const lists = [b, m, t].filter(v => v != null);
  if (m && t && lists.every(v => Array.isArray(v) && (!v.length || listed(v)))) return items(b ?? [], m, t, (x, y, z) => [pieces(x, y, z, clash, `${at}[]`)]);
  clash(at);
  return m;
}

/** Lists of things with ids. `both` settles one that is in both and gives what to put in its place. */
function items<T extends { id: string }>(b: T[], m: T[], t: T[], both: (b: T | undefined, m: T, t: T) => T[], gone?: (x: T) => void, left?: (y: T) => void): T[] {
  const of = (l: T[]) => new Map(l.map(x => [x.id, x])), B = of(b), Mine = of(m), T = of(t);
  const keep = new Map<string, T[]>();
  for (const x of m) { const y = T.get(x.id), z = B.get(x.id); if (y) keep.set(x.id, both(z, x, y)); else if (!z || !same(z, x)) keep.set(x.id, [x]); else gone?.(x); }
  for (const y of t) if (!Mine.has(y.id)) { const z = B.get(y.id); if (!z || !same(z, y)) keep.set(y.id, [y]); else left?.(y); }
  // The order follows whoever moved things; what only the other has goes after what it followed there.
  const shared = (l: T[]) => l.filter(x => B.has(x.id) && Mine.has(x.id) && T.has(x.id)).map(x => x.id).join(), [first, second] = shared(m) === shared(b) ? [t, m] : [m, t];
  const order = first.map(x => x.id);
  second.forEach((x, i) => { if (order.includes(x.id)) return; let at = 0; for (let k = i - 1; k >= 0; k--) { const n = order.indexOf(second[k].id); if (n >= 0) { at = n + 1; break; } } order.splice(at, 0, x.id); });
  const out = order.flatMap(id => keep.get(id) ?? []);
  // Nothing changed is given back as it was, so nothing is saved again for nothing.
  return out.length === m.length && out.every((x, i) => x === m[i]) ? m : out;
}

const names = (b: string[] = [], m: string[] = [], t: string[] = []) => { const l = [...m.filter(x => t.includes(x) || !b.includes(x)), ...t.filter(x => !m.includes(x) && !b.includes(x))]; return same(l, m) ? m : l; };
/** What belongs to one computer: its outputs, and the look it has on. */
export const OWN = ['screens', 'lookID', 'mainScreenID'];
const LIST = { themes: 'theme', playlists: 'service', looks: 'look', stageLayouts: 'stage layout', props: 'overlay', messages: 'message', timers: 'timer', macros: 'macro', lowerThirds: 'lower third', audioPlaylists: 'music list', layers: 'layer' } as Record<string, string>;
// A look holds its outputs as id, settings, id, settings.
const opened = (l: M.Look): Any => ({ ...l, screens: Object.fromEntries(l.screens.flatMap((x, i) => (typeof x === 'string' ? [[x, l.screens[i + 1]]] : []))) });
const closed = (l: Any): M.Look => ({ ...l, screens: Object.entries(l.screens).flat() as M.Look['screens'] });

export function merge(base: Library | undefined, mine: Library, theirs: Library, from: string, prefer: 'mine' | 'theirs' = 'mine'): Merged {
  const notes: string[] = [], B: Any = base?.show ?? {}, S: Any = mine.show, T: Any = theirs.show; let removed = 0, dropped = 0;
  /** One named thing both have. When both changed the same part, theirs keeps its place and mine stays beside it. */
  const settle = <X extends { id: string }>(kind: string, taken: () => string[]) => (b: X | undefined, m: X, t: X): X[] => {
    if (same(m, t)) return [m];
    let clashes = 0; const look = kind === 'look', o = (x: Any) => (look && x ? opened(x) : x), r = pieces(o(b), o(m), o(t), () => { clashes++; });
    if (!clashes) return [look ? closed(r) : r];
    const name = (m as Any).name;
    if (typeof name !== 'string') return [prefer === 'mine' ? m : t];
    let copy = `${name} (from ${from})`; for (let n = 2; taken().includes(copy); n++) copy = `${name} (from ${from} ${n})`;
    notes.push(`The ${kind} “${name}” was changed in two places. Both are kept: the other computer's as “${(t as Any).name}”, and this one's as “${copy}”.`);
    return [t, { ...structuredClone(m), id: M.uuid(), name: copy }];
  };
  const show: Any = { ...S };
  for (const k of new Set([...Object.keys(S), ...Object.keys(T)])) {
    if (OWN.includes(k)) continue;
    const b = B[k], m = S[k], t = T[k];
    if (same(m, t)) continue;
    const l = [m, t].filter(v => v != null), all = (f: (x: Any) => boolean) => l.length > 0 && l.every(v => Array.isArray(v) && v.every(f));
    let v: Any;
    if (l.some(x => x.length) && all(x => typeof x === 'string')) v = names(b, m, t);
    else if (LIST[k] && all(x => plain(x) && typeof x.id === 'string')) v = items(b ?? [], m ?? [], t ?? [], settle(LIST[k], () => [...(m ?? []), ...(t ?? [])].map((x: Any) => x.name)));
    else if (all(x => plain(x) && typeof x.id === 'string')) v = items(b ?? [], m ?? [], t ?? [], (x: Any, y: Any, z: Any) => { let c = 0; const r = pieces(x, y, z, () => { c++; }); return [c && prefer === 'theirs' ? pieces(x, z, y, () => {}) : r]; });
    // Label and group colors go by name.
    else if (all(x => plain(x) && typeof x.name === 'string') && new Set((m ?? []).map((x: Any) => x.name)).size === (m ?? []).length) { const id = (q: Any[] = []) => q.map(x => ({ id: x.name, ...x })); v = items(id(b), id(m), id(t), (x: Any, y: Any, z: Any) => [same(x, y) ? z : prefer === 'theirs' && !same(x, z) ? z : y]).map(({ id: _, ...x }: Any) => x); }
    else if (prefer === 'theirs') v = pieces(b, t, m, () => {}); else v = pieces(b, m, t, () => {});
    if (v === undefined) delete show[k]; else show[k] = v;
  }
  const presentations = items(base?.presentations ?? [], mine.presentations, theirs.presentations, settle('presentation', () => [...mine.presentations, ...theirs.presentations].map(p => p.name)), () => { removed++; }, () => { dropped++; });
  // A service may still name a presentation the other computer deleted.
  const here = new Set(presentations.map(p => p.id)), before = new Set([...mine.presentations, ...theirs.presentations, ...(base?.presentations ?? [])].map(p => p.id));
  if (show.playlists) show.playlists = show.playlists.map((p: M.Playlist) => { const l = p.items.filter(i => { const id = i.kind.presentation?._0; return !id || here.has(id) || !before.has(id); }); return l.length === p.items.length ? p : { ...p, items: l }; });
  return { show, presentations, notes, removed, dropped };
}

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
/** Puts other ids or paths in place of some, everywhere they are mentioned. */
export function swap<T>(v: T, to: Map<string, string>): T {
  if (!to.size) return v;
  const walk = (x: Any): Any => {
    if (typeof x === 'string') return to.get(x) ?? x;
    if (Array.isArray(x)) { const l = x.map(walk); return l.every((y, i) => y === x[i]) ? x : l; }
    if (plain(x)) { let changed = false; const o: Any = {}; for (const [k, y] of Object.entries(x)) { const n = to.get(k) ?? k, z = walk(y); o[n] = z; if (z !== y || n !== k) changed = true; } return changed ? o : x; }
    return x;
  };
  return walk(v);
}
/**
 * The first time two libraries meet, things made apart that are the same but for their ids, like the starter songs,
 * and outputs with the same name, are treated as one. Gives this library's ids and what to call them instead.
 */
export function alike(mine: Library, theirs: Library): Map<string, string> {
  const to = new Map<string, string>(), text = (x: Any): string => JSON.stringify(x, (k, v) => (k === 'modified' ? undefined : typeof v === 'string' && UUID.test(v) ? '#' : plain(v) ? Object.fromEntries(Object.keys(v).sort().map(n => [UUID.test(n) ? '#' : n, v[n]])) : v));
  // Their groups, slides and so on are the same ones too, or a song would end up with every verse twice.
  const inside = (x: Any, y: Any): void => { if (Array.isArray(x)) { if (Array.isArray(y)) x.forEach((v, i) => inside(v, y[i])); } else if (plain(x) && plain(y)) { if (typeof x.id === 'string' && typeof y.id === 'string' && x.id !== y.id && !to.has(x.id)) to.set(x.id, y.id); for (const k of Object.keys(x)) inside(x[k], y[k]); } };
  const pair = (m: Any[] = [], t: Any[] = [], key: (x: Any) => string) => { const free = t.filter(y => !m.some(x => x.id === y.id)); for (const x of m) if (!t.some(y => y.id === x.id)) { const at = free.findIndex(y => key(y) === key(x)); if (at >= 0) inside(x, free.splice(at, 1)[0]); } };
  pair(mine.show.screens, theirs.show.screens, x => x.name.trim().toLowerCase());
  pair(mine.presentations, theirs.presentations, text);
  for (const k of [...Object.keys(LIST), 'serviceTimes', 'media']) pair((mine.show as Any)[k], (theirs.show as Any)[k], text);
  return to;
}

const FILE = /[\\/]Media[\\/](.+)$/;
/** The library's own media files that anything mentions, by where they are in its Media folder, with every way they are written. */
export function files(data: unknown): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>();
  const walk = (v: Any) => { if (typeof v === 'string') { const r = v.length < 1000 && M.kindOfFile(v) ? FILE.exec(v)?.[1].replace(/\\/g, '/') : undefined; if (r && !r.split('/').includes('..')) out.set(r, (out.get(r) ?? new Set()).add(v)); } else if (v && typeof v === 'object') Object.values(v).forEach(walk); };
  walk(data);
  return out;
}
