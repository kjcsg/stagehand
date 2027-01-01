// Makes the small copies of everything in the library ahead of time, so that any service or song opens at once, and
// knows which files can't be found. What is on show is always made first, and it goes slower while something is live.
import { useSyncExternalStore } from 'react';
import { filesIn, mediaIn } from '../core/files.ts';
import type * as M from '../core/model.ts';
import { call } from './bridge.ts';
import { keyOf, makeStill, momentOf, onFound, settled } from './stills.ts';

export interface Ready { total: number; done: number; busy: boolean; /** Not on this computer. */ missing: ReadonlySet<string>; /** There, but nothing could be made of them. */ bad: ReadonlySet<string> }
interface Want { key: string; path: string; video: boolean; still: boolean; at: number }
let all: Want[] = [], now: Ready = { total: 0, done: 0, busy: false, missing: new Set(), bad: new Set() }, gentle = false, going = false, timer: ReturnType<typeof setTimeout> | undefined;
const looked = new Set<string>(), hear = new Set<() => void>();
const tell = (x: Partial<Ready>) => { now = { ...now, ...x }; clearTimeout(timer); timer = setTimeout(() => hear.forEach(f => f()), 120); };
const flip = (s: ReadonlySet<string>, p: string, on: boolean) => { if (s.has(p) === on) return s; const n = new Set(s); if (on) n.add(p); else n.delete(p); return n; };
onFound((path, is) => { const missing = flip(now.missing, path, is === 'missing'), bad = flip(now.bad, path, is === 'bad'); if (missing !== now.missing || bad !== now.bad) tell({ missing, bad }); });

const subscribe = (f: () => void) => { hear.add(f); return () => void hear.delete(f); };
export const useReady = () => useSyncExternalStore(subscribe, () => now);
/** Only what is lost, so that long lists aren't drawn again at each step of the progress. */
export type Lost = Pick<Ready, 'missing' | 'bad'>;
let lost: Lost = now;
export const useLost = () => useSyncExternalStore(subscribe, () => (lost.missing === now.missing && lost.bad === now.bad ? lost : (lost = { missing: now.missing, bad: now.bad })));

/** What each thing uses, worked out once: a thing that changes is a new one. */
const uses = new WeakMap<object, Want[]>(), files = new WeakMap<object, string[]>();
function wants(x: object): Want[] {
  let l = uses.get(x); if (l) return l;
  const media = mediaIn(x).map(m => { const video = m.kind === 'video', still = video || m.kind === 'image', at = video ? momentOf(m) : 0; return { key: keyOf(m.path, video, at), path: m.path, video, still, at }; }), had = new Set(media.map(m => m.path));
  l = [...media, ...filesIn(x).filter(p => !had.has(p)).map(path => ({ key: keyOf(path, false, 0), path, video: false, still: true, at: 0 }))];
  uses.set(x, l); return l;
}
/** The names of files something uses that can't be found, or can't be shown. */
export function lostIn(x: object, r: Lost): { missing: string[]; bad: string[] } {
  if (!r.missing.size && !r.bad.size) return { missing: [], bad: [] };
  let l = files.get(x); if (!l) files.set(x, (l = filesIn(x)));
  return { missing: l.filter(p => r.missing.has(p)), bad: l.filter(p => r.bad.has(p)) };
}

/** Everything there is, the service that is open first. */
export function prepare(show: M.ShowConfig, presentations: M.Presentation[], open?: M.Playlist) {
  const byID = new Map(presentations.map(p => [p.id, p])), order = new Set<object>();
  for (const q of [...(open ? [open] : []), ...show.playlists]) for (const i of q.items) { const p = byID.get(i.kind.presentation?._0 ?? ''); if (p) order.add(p); else if (i.kind.media) order.add(i.kind.media); }
  for (const p of presentations) order.add(p);
  const list = new Map<string, Want>(); for (const x of [...order, show]) for (const w of wants(x)) if (!list.has(w.key)) list.set(w.key, w);
  const paths = new Set([...list.values()].map(w => w.path)), still = (s: ReadonlySet<string>) => ([...s].every(p => paths.has(p)) ? s : new Set([...s].filter(p => paths.has(p))));
  all = [...list.values()]; tell({ missing: still(now.missing), bad: still(now.bad) }); void work();
}
/** While something plays, one at a time. */
export const easeOff = (on: boolean) => { gentle = on; };
/** Looks for the missing files again, such as when a share is back. */
export function lookAgain() { const gone = [...now.missing, ...now.bad]; if (!gone.length) return; for (const w of all) if (gone.includes(w.path)) { looked.delete(w.key); settled(w.key, true); } void work(); }

const count = () => { const done = all.reduce((n, w) => n + (looked.has(w.key) ? 1 : 0), 0); tell({ total: all.length, done, busy: done < all.length }); };
async function pool<T>(l: T[], most: () => number, f: (x: T, i: number) => Promise<void>) {
  let at = 0; const on = new Set<Promise<void>>();
  while (at < l.length || on.size) { while (at < l.length && on.size < most()) { const p: Promise<void> = f(l[at++], at).finally(() => on.delete(p)); on.add(p); } if (on.size) await Promise.race(on); }
}
async function work() {
  if (going) return; going = true;
  try {
    for (;;) {
      const todo = all.filter(w => !looked.has(w.key)), make: [Want, string][] = []; count(); if (!todo.length) return;
      // First which are here already, which is quick and says how much there is to do.
      await pool(todo, () => (gentle ? 4 : 16), async w => {
        if (settled(w.key)) { looked.add(w.key); return; }
        const r = await call('still', w.path, w.at).catch(() => undefined);
        if (r?.is === 'make' && w.still) { make.push([w, r.id]); return; }
        makeStill.found(w.key, w.path, r, w.still); looked.add(w.key); count();
      });
      count();
      await pool(make, () => (gentle ? 1 : 3), async ([w, id]) => { if (!settled(w.key)) await makeStill(w, id); looked.add(w.key); count(); });
    }
  } finally { going = false; count(); }
}
