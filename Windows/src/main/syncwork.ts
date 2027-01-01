// One round of syncing with the shared folder. It runs beside the app, not in it, so a slow or lost network never
// holds up what is on the screens. The shared folder is an ordinary library of its own, with a note of what it is.
import { safePath } from '../core/platform.ts';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parentPort, workerData } from 'node:worker_threads';
import * as M from '../core/model.ts';
import { starterShow } from '../core/defaults.ts';
import { alike, files, merge, swap, type Library } from '../core/merge.ts';
import { readHistory, type Stamp } from './history.ts';
import { onDisk, resolveIn, Store, writeWhole } from './store.ts';

export interface Job { hub: string; /** The library's folder, and the file with what it was like when it was last in step. */ root: string; mediaDir: string; base: string; host: string; mine: Library; /** The person has seen that a lot would go, and said yes. */ sure?: boolean }
export type Told = { doing: string } | { wait: string } | { many: number; /** They were deleted here, and the shared library still has them. */ here?: boolean } | { failed: string } | { done: Outcome };
export interface Outcome { result?: Library; ids: [string, string][]; stamp: Stamp; notes: string[]; copied: { up: number; down: number }; missing: number }

export const NOTE = 'sync.json', LOCK = 'sync.lock', FORMAT = 1;
/** Notes what the shared library is, and that it changed. */
export const sign = (note: string, s: Stamp) => writeWhole(note, JSON.stringify({ format: FORMAT, ...s, what: 'A library that Stagehand keeps in step between computers. Choose this folder in Settings, Sync.' }, null, 2));
const tell = (t: Told) => parentPort?.postMessage(t);

/** Opening a library whose settings are damaged starts it afresh. In a shared one, every computer would then lose its services. */
export const whole = (hub: string) => { try { return !!JSON.parse(fs.readFileSync(path.join(hub, 'show.json'), 'utf8').replace(/^\ufeff/, '')); } catch { return false; } };
export function round(job: Job): Told {
  const { hub, host } = job, note = path.join(hub, NOTE);
  if (!fs.existsSync(path.dirname(hub))) return { failed: "The shared folder can't be reached right now." };
  let known = readHistory(job.base, job.root);
  // A folder that was there and now isn't is a share that dropped out or something gone wrong, not a new start.
  if (known && !fs.existsSync(note)) return { failed: `The shared library isn't in ${hub} any more. If it was moved, choose its folder again. Nothing here was changed.` };
  fs.mkdirSync(hub, { recursive: true });
  const free = hold(path.join(hub, LOCK), host);
  if (typeof free === 'string') return { wait: free };
  try {
    let stamp: Stamp & { format: number } | undefined;
    if (fs.existsSync(note)) stamp = JSON.parse(fs.readFileSync(note, 'utf8'));
    if (stamp && stamp.format > FORMAT) return { failed: 'A newer version of Stagehand keeps this shared library. Update this computer first.' };
    if (known && stamp && known.stamp.id !== stamp.id) known = undefined;
    let mine = job.mine, ids = new Map<string, string>(), theirs: Library, store: Store | undefined;
    tell({ doing: 'Reading the shared library…' });
    if (stamp) {
      if (!whole(hub)) return { failed: "The shared library's settings couldn't be read, so nothing was synced." };
      store = new Store(hub);
      // Something that can't be read isn't something that was deleted.
      if (store.unread || store.readOnly) return { failed: `Part of the shared library couldn't be read, so nothing was synced. ${store.problems.at(-1) ?? ''}` };
      theirs = { show: store.show, presentations: store.presentations };
      if (!known) { ids = alike(mine, theirs); mine = swap(mine, ids); }
    } else theirs = { show: starterShow(), presentations: [] };
    const checked = new Set(known ? files(known.base).keys() : []);
    mine = apart(mine, job, checked);
    const base = known?.base ?? { show: starterShow(), presentations: [] };
    const r = stamp ? merge(base, mine, theirs, host, known ? 'mine' : 'theirs') : { ...mine, notes: [], removed: 0, dropped: 0 };
    if (!job.sure && known && r.removed > 10 && r.removed > mine.presentations.length / 4) return { many: r.removed };
    // The same the other way: a library that lost its songs, or isn't the one that was synced before, must not empty the shared one.
    if (!job.sure && known && r.dropped > 10 && r.dropped > theirs.presentations.length / 4) return { many: r.dropped, here: true };
    // The files go first, so nothing in the shared library speaks of one that isn't there yet.
    const media = carry(r, job, checked, free.touch);
    tell({ doing: 'Saving…' }); free.touch();
    const screens = [...theirs.show.screens.filter(s => stamp && !mine.show.screens.some(x => x.id === s.id)), ...mine.show.screens], all = { show: { ...r.show, screens, lookID: stamp ? theirs.show.lookID : mine.show.lookID }, presentations: r.presentations } as Library;
    if (store) store.take(all);
    else {
      fs.mkdirSync(path.join(hub, 'Presentations'), { recursive: true });
      writeWhole(path.join(hub, 'show.json'), M.stableJSON(all.show)); store = new Store(hub); store.take(all);
    }
    store.saveNow();
    const bad = store.unsaved || store.readOnly ? store.problems.at(-1) ?? 'Not everything could be saved.' : '';
    if (bad) return { failed: `The shared library couldn't be saved. ${bad}` };
    store.close();
    const next: Stamp = { id: stamp?.id ?? M.uuid(), rev: store.changed || !stamp ? M.uuid() : stamp.rev };
    if (next.rev !== stamp?.rev) sign(note, { id: next.id, rev: next.rev });
    return { done: { result: { show: r.show, presentations: r.presentations }, ids: [...ids], stamp: next, notes: r.notes, ...media } };
  } finally { free.let(); }
}

/** One computer at a time. A lock left behind by one that was switched off runs out in two minutes. */
export function hold(file: string, host: string): string | { touch: () => void; let: () => void } {
  const me = JSON.stringify({ host, pid: process.pid }), take = () => { const f = fs.openSync(file, 'wx'); fs.writeSync(f, me); fs.closeSync(f); };
  try { take(); } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e;
    let who = 'another computer', at = Date.now(); try { at = fs.statSync(file).mtimeMs; who = JSON.parse(fs.readFileSync(file, 'utf8')).host; } catch { /* it's being written */ }
    // The share's clock may differ from this one's, so a file made now says what time it is there.
    const probe = `${file}.${process.pid}`; fs.writeFileSync(probe, ''); const now = fs.statSync(probe).mtimeMs; fs.rmSync(probe);
    if (now - at < 120_000) return `${who} is syncing. This computer tries again in a moment.`;
    fs.rmSync(file, { force: true }); take();
  }
  let last = Date.now();
  return { touch: () => { if (Date.now() - last > 15_000) { last = Date.now(); const t = new Date(); try { fs.writeFileSync(file, me); void t; } catch { /* the next step will say */ } } }, let: () => { try { if (fs.readFileSync(file, 'utf8') === me) fs.rmSync(file); } catch { /* it runs out */ } } };
}

/** The same size, start and end. Reading whole videos over a network would take minutes. */
function alikeFile(a: string, b: string) {
  const s = fs.statSync(a).size; if (s !== fs.statSync(b).size) return false;
  const part = (f: string) => { const d = fs.openSync(f, 'r'), n = Math.min(65536, s), x = Buffer.alloc(n), y = Buffer.alloc(n); try { fs.readSync(d, x, 0, n, 0); fs.readSync(d, y, 0, n, s - n); } finally { fs.closeSync(d); } return Buffer.concat([x, y]); };
  return part(a).equals(part(b));
}
/** Copies this computer's file to another name that is free on both sides, and gives that name. */
function aside(rel: string, here: string, job: Job) {
  const ext = path.extname(rel), stem = rel.slice(0, -ext.length || undefined);
  for (let n = 1; ; n++) {
    const name = `${stem} (${job.host.replace(/[^\w-]/g, '-')}${n > 1 ? ` ${n}` : ''})${ext}`, mine = path.join(job.mediaDir, name), there = path.join(job.hub, 'Media', name);
    // A round that was cut short may have done this already.
    if (fs.existsSync(mine) ? alikeFile(mine, here) && (!fs.existsSync(there) || alikeFile(there, here)) : !fs.existsSync(there)) { if (!fs.existsSync(mine)) copy(here, mine); return name; }
  }
}
/** Two computers may each have added a different file with the same name. This one's takes another name. `checked` are the ones known to be the same. */
function apart(mine: Library, job: Job, checked: Set<string>): Library {
  const to = new Map<string, string>();
  for (const [rel, ways] of files(mine)) {
    if (checked.has(rel)) continue;
    const here = resolveIn(job.mediaDir, [...ways][0]), good = safePath(rel);
    const use = (name: string) => { for (const w of ways) to.set(w, w.slice(0, w.length - rel.length) + (w.includes('\\') ? name.replace(/\//g, '\\') : name)); };
    // A name another computer couldn't hold is changed before it goes out.
    if (here && good !== rel) {
      const mine = path.join(job.mediaDir, good), out = path.join(job.hub, 'Media', good), free = [mine, out].every(f => !fs.existsSync(f) || alikeFile(f, here));
      if (free && !fs.existsSync(mine)) copy(here, mine);
      use(free ? good : aside(good, here, job)); continue;
    }
    const there = onDisk(path.join(job.hub, 'Media', rel)) ?? path.join(job.hub, 'Media', rel);
    if (!here || !fs.existsSync(there)) continue;
    if (alikeFile(here, there)) { checked.add(rel); continue; }
    use(aside(rel, here, job));
  }
  return swap(mine, to);
}
function copy(from: string, to: string) {
  fs.mkdirSync(path.dirname(to), { recursive: true });
  const part = to + '.copying', s = fs.statSync(from);
  try { fs.copyFileSync(from, part); fs.utimesSync(part, s.atime, s.mtime); fs.renameSync(part, to); } catch (e) { fs.rmSync(part, { force: true }); throw e; }
}
/** Copies the media each side lacks. Nothing is ever lost: a different file in the way here is kept under another name. */
function carry(r: Library, job: Job, checked: Set<string>, touch: () => void) {
  const copied = { up: 0, down: 0 }; let missing = 0; const all = [...files(r)], todo: [string, string, 'up' | 'down'][] = [];
  for (const [rel, ways] of all) {
    const there = onDisk(path.join(job.hub, 'Media', rel)) ?? path.join(job.hub, 'Media', rel), here = [...ways].map(w => resolveIn(job.mediaDir, w)).find(Boolean), up = fs.existsSync(there);
    const own = path.join(job.mediaDir, rel);
    if (up && !checked.has(rel) && fs.existsSync(own) && !alikeFile(own, there)) { aside(rel, own, job); todo.push([there, own, 'down']); }
    else if (here && !up) todo.push([here, there, 'up']); else if (!here && up) todo.push([there, path.join(job.mediaDir, rel), 'down']); else if (!here) missing++;
  }
  todo.forEach(([a, b, way], i) => { tell({ doing: `Copying media, ${i + 1} of ${todo.length}: ${path.basename(b)}` }); touch(); copy(a, b); copied[way]++; });
  return { copied, missing };
}

if (parentPort) { let t: Told; try { t = round({ ...(workerData as Job), host: (workerData as Job).host || os.hostname() }); } catch (e) { t = { failed: `The shared folder couldn't be used (${(e as Error).message}). Nothing here was changed.` }; } tell(t); }
