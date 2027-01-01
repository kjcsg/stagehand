// The library on disk, in the Mac app's layout: show.json, one file per presentation in Presentations, and Media.
import { safeName, sameFile } from '../core/platform.ts';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { hasOurs, MARK, putBack } from '../core/keep.ts';
import * as M from '../core/model.ts';
import { same } from '../core/merge.ts';
import { repair, starterPlaylist, starterPresentations, starterShow } from '../core/defaults.ts';

export const LOCK = '.cuescreens-open';
/** This computer's name, taken once: a Mac's can change with the network it is on, and the lock has to be known again. */
const HOST = os.hostname();

export interface Snapshot { show: M.ShowConfig; presentations: M.Presentation[] }
export type Change = { presentation: M.Presentation; old?: M.Presentation } | { deleted: string } | { all: true } | { show: M.ShowConfig; old: M.ShowConfig };

/** Written beside the file and moved over it, so a crash or a dropped network share never leaves half a file. */
export function writeWhole(file: string, text: string) {
  const tmp = `${file}.${process.pid}.tmp`;
  try {
    const fd = fs.openSync(tmp, 'w');
    try { fs.writeFileSync(fd, text); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    fs.renameSync(tmp, file);
  } catch (e) { fs.rmSync(tmp, { force: true }); throw e; }
}

export const byName = (a: M.Presentation, b: M.Presentation) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base', numeric: true });

/** Who has the library open, when it isn't this copy: another computer in the last three minutes, or another copy here. */
export function otherHolder(root: string): string | undefined {
  try {
    const h = JSON.parse(fs.readFileSync(path.join(root, LOCK), 'utf8'));
    if (h.host !== HOST) return Date.now() / 1000 - h.at < 180 ? String(h.host) : undefined;
    if (h.pid === process.pid) return undefined;
    process.kill(h.pid, 0);
    return 'another copy of the app on this computer';
  } catch { return undefined; }
}

export function resolveIn(mediaDir: string, p: string): string | undefined {
  const native = onDisk(path.normalize(p));
  if (native) return native;
  const rest = /[\\/]Media[\\/](.+)$/.exec(p)?.[1];
  if (!rest) return undefined;
  return onDisk(path.join(mediaDir, ...rest.split(/[\\/]/).filter(x => x !== '..')));
}
/** The same without holding anything up while a slow share answers. */
export async function resolveSoon(mediaDir: string, p: string): Promise<string | undefined> {
  const there = (f: string) => fs.promises.access(f).then(() => true, () => false), rest = /[\\/]Media[\\/](.+)$/.exec(p)?.[1];
  for (const f of [path.normalize(p), ...(rest ? [path.join(mediaDir, ...rest.split(/[\\/]/).filter(x => x !== '..'))] : [])]) for (const x of written(f)) if (await there(x)) return x;
  return undefined;
}
const written = (f: string) => [...new Set([f, f.normalize('NFC'), f.normalize('NFD')])];
/** The file, also when its accented letters were written the other way: a Mac may split them in two, and other systems see that as another name. */
export const onDisk = (f: string) => written(f).find(x => fs.existsSync(x));

const two = (n: number) => String(n).padStart(2, '0');
const dayName = (d: Date) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;

export class Store {
  root: string;
  show!: M.ShowConfig;
  presentations: M.Presentation[] = [];
  /** Opened while someone else has it, or show.json couldn't be read: nothing is written. */
  readOnly: boolean;
  problems: string[] = [];
  /** How much of it couldn't be read. Those things are still there, so nothing may treat them as deleted. */
  unread = 0;
  /** Something has been saved since it was opened. */
  changed = false;
  onChange: (c: Change) => void = () => {};
  onProblem: () => void = () => {};

  private files = new Map<string, string>();
  private dirty = new Set<string>();
  private showDirty = false;
  private timer?: ReturnType<typeof setTimeout>;
  private lockTimer?: ReturnType<typeof setInterval>;
  private undoStack: { key: string; at: number; before: Snapshot }[] = [];
  private redoStack: Snapshot[] = [];
  private backedUp = false;

  constructor(root: string, readOnly = false) { this.root = root; this.readOnly = readOnly; this.load(); }

  private get dir() { return path.join(this.root, 'Presentations'); }
  get mediaDir() { return path.join(this.root, 'Media'); }
  private problem(s: string) { this.problems = [...this.problems.slice(-19), s]; this.onProblem(); }

  // MARK: Loading

  private load() {
    if (!this.readOnly) { fs.mkdirSync(this.dir, { recursive: true }); fs.mkdirSync(this.mediaDir, { recursive: true }); }
    const file = path.join(this.root, 'show.json'), fresh = !fs.existsSync(file);
    let text: string | undefined;
    if (!fresh) {
      try { text = fs.readFileSync(file, 'utf8'); } catch (e) {
        // There but unreadable (a dropped share, permissions) isn't a first launch: never write over it.
        this.readOnly = true; this.unread++;
        this.problem(`show.json couldn't be read (${(e as Error).message}). Nothing will be saved until it can be.`);
      }
    }
    try { this.show = text === undefined ? starterShow() : M.show(this.whole(JSON.parse(text.replace(/^\ufeff/, '')), 'show', () => { this.showDirty = true; })); } catch {
      this.unread++;
      const aside = `show.unreadable-${Math.floor(Date.now() / 1000)}.json`;
      this.show = starterShow();
      try { if (!this.readOnly) fs.renameSync(file, path.join(this.root, aside)); this.showDirty = true; this.problem(`show.json was damaged. It's kept as ${aside}, and the app started with default settings.`); }
      catch { this.readOnly = true; this.problem("show.json is damaged and couldn't be set aside. Nothing will be saved."); }
    }
    repair(this.show);

    const names = fs.existsSync(this.dir) ? fs.readdirSync(this.dir).filter(f => /\.json$/i.test(f) && !f.startsWith('.')) : [];
    const list: M.Presentation[] = [];
    for (const f of names) {
      try {
        const raw = JSON.parse(fs.readFileSync(path.join(this.dir, f), 'utf8').replace(/^\ufeff/, '')), p = M.presentation(this.whole(raw, raw.id, () => this.dirty.add(raw.id)));
        // Two files with one id (a copy made in a file manager): the second becomes its own presentation.
        if (this.files.has(p.id)) { p.id = M.uuid(); this.dirty.add(p.id); }
        this.files.set(p.id, f);
        list.push(p);
      } catch (e) { this.unread++; this.problem(`${f} couldn't be read, so it was left out (${(e as Error).message}).`); }
    }
    if (fresh && !names.length) {
      list.push(...starterPresentations());
      this.show.playlists = [starterPlaylist(list)];
      this.showDirty = true;
      list.forEach(p => this.dirty.add(p.id));
    }
    this.presentations = list.sort(byName);
    if (this.dirty.size || this.showDirty) this.saveNow();
  }

  /** What was read, with what the original Mac app left out when it saved put back. */
  private whole(raw: any, id: string, put: () => void) {
    if (raw?.[MARK]) { delete raw[MARK]; return raw; }
    const f = this.keptFile(id); if (!f || !fs.existsSync(f)) return raw;
    try { const full = putBack(raw, JSON.parse(fs.readFileSync(f, 'utf8'))); put(); return full; } catch { return raw; }
  }
  private keptFile(id: unknown) { return typeof id === 'string' && /^[\w-]+$/.test(id) ? path.join(this.root, 'Kept (Windows)', `${id}.json`) : undefined; }
  /** The text to save. What the Mac app would leave out is kept first, so there is never a moment without it. */
  private keep(v: object, id: string) {
    const f = this.keptFile(id), text = M.stableJSON({ ...v, [MARK]: 1 });
    if (f) { if (hasOurs(v)) { fs.mkdirSync(path.dirname(f), { recursive: true }); writeWhole(f, text); } else fs.rmSync(f, { force: true }); }
    return text;
  }

  /** Holds the library, refreshed each minute as the Mac app does, until release. */
  lock() {
    if (this.readOnly) return;
    const touch = () => { try { writeWhole(path.join(this.root, LOCK), JSON.stringify({ host: HOST, pid: process.pid, at: Date.now() / 1000 })); } catch { /* tried again in a minute */ } };
    touch();
    this.lockTimer = setInterval(touch, 60_000);
  }
  close() {
    this.saveNow();
    clearTimeout(this.timer); clearInterval(this.lockTimer);
    if (this.readOnly) return;
    try {
      const f = path.join(this.root, LOCK), h = JSON.parse(fs.readFileSync(f, 'utf8'));
      if (h.host === HOST && h.pid === process.pid) fs.rmSync(f);
    } catch { /* already gone */ }
  }
  get unsaved() { return this.dirty.size > 0 || this.showDirty; }

  // MARK: Editing

  update(p: M.Presentation, undo = true) {
    const i = this.presentations.findIndex(x => x.id === p.id), old = this.presentations[i];
    if (undo) this.remember('p:' + p.id);
    const next = { ...M.presentation(p), modified: M.isoDate() };
    this.presentations = (old ? this.presentations.map(x => (x.id === p.id ? next : x)) : [...this.presentations, next]).sort(byName);
    this.dirty.add(p.id);
    this.later();
    this.onChange({ presentation: next, old });
  }

  /** `toBin` puts the file in the Recycle Bin; a share has none, so there it goes to the library's Deleted folder. */
  delete(id: string, toBin: (file: string) => Promise<void>) {
    if (!this.presentations.some(p => p.id === id)) return;
    this.remember('d:' + id);
    const file = this.files.get(id);
    this.presentations = this.presentations.filter(p => p.id !== id);
    this.dirty.delete(id); this.files.delete(id);
    if (file && !this.readOnly) this.setAside(path.join(this.dir, file), toBin);
    this.onChange({ deleted: id });
    if (this.show.playlists.some(l => l.items.some(x => x.kind.presentation?._0 === id))) {
      this.editShow({ playlists: this.show.playlists.map(l => ({ ...l, items: l.items.filter(x => x.kind.presentation?._0 !== id) })) }, false);
    }
  }
  private setAside(full: string, toBin: (file: string) => Promise<void>) {
    // Moved out of Presentations first, so putting it in the bin can take its time while an undo writes it again.
    const dir = path.join(this.root, 'Deleted');
    try {
      fs.mkdirSync(dir, { recursive: true });
      const ext = path.extname(full);
      let to = path.join(dir, path.basename(full));
      for (let n = 2; fs.existsSync(to); n++) to = path.join(dir, `${path.basename(full, ext)} ${n}${ext}`);
      fs.renameSync(full, to);
      toBin(to).catch(() => {});
    } catch (e) { this.problem(`${path.basename(full)} couldn't be deleted (${(e as Error).message}).`); }
  }

  editShow(patch: Partial<M.ShowConfig>, undo = true) {
    if (undo) this.remember('s:' + Object.keys(patch).sort().join());
    const old = this.show;
    this.show = { ...old, ...patch };
    this.showDirty = true;
    this.later();
    this.onChange({ show: this.show, old });
  }

  /** Many presentations and a change to the show as one step to undo. */
  addAll(list: M.Presentation[], patch: Partial<M.ShowConfig>) {
    this.remember('import:' + Date.now());
    if (list.length) {
      const ids = new Set(list.map(p => p.id)), next = list.map(p => ({ ...M.presentation(p), modified: M.isoDate() }));
      this.presentations = [...this.presentations.filter(p => !ids.has(p.id)), ...next].sort(byName);
      for (const p of next) this.dirty.add(p.id);
      this.onChange({ all: true });
    }
    const old = this.show;
    this.show = { ...old, ...patch }; this.showDirty = true;
    this.onChange({ show: this.show, old });
    this.later();
  }

  // MARK: Undo

  /** While this is set, all that is changed belongs to one step, however long it takes. */
  private step?: string;
  /** Runs `f`, whose changes are undone together with others made under the same name, if nothing came in between. */
  within<T>(name: string, f: () => T): T { const was = this.step; this.step = name; try { return f(); } finally { this.step = was; } }
  get lastStep() { return this.undoStack.at(-1)?.key; }
  private remember(key: string) {
    const last = this.undoStack[this.undoStack.length - 1], now = Date.now();
    this.redoStack = [];
    if (this.step) { if (last?.key === this.step) { last.at = now; return; } key = this.step; }
    // A burst of changes to one thing (typing, a drag) is one step.
    if (last?.key === key && now - last.at < 800) { last.at = now; return; }
    this.undoStack.push({ key, at: now, before: { show: this.show, presentations: this.presentations } });
    if (this.undoStack.length > 200) this.undoStack.shift();
  }
  get canUndo() { return this.undoStack.length > 0; }
  get canRedo() { return this.redoStack.length > 0; }
  undo() { const s = this.undoStack.pop(); if (s) { this.redoStack.push({ show: this.show, presentations: this.presentations }); this.restore(s.before); } }
  redo() { const s = this.redoStack.pop(); if (s) { this.undoStack.push({ key: 'redo', at: 0, before: { show: this.show, presentations: this.presentations } }); this.restore(s); } }

  /** What syncing made of it. Undo starts afresh, since going back would take away what others did. */
  take(to: Snapshot) {
    const was = new Map(this.presentations.map(p => [p.id, p])), presentations = to.presentations.map(p => { const o = was.get(p.id); return o && same(o, p) ? o : p; }), show = same(this.show, to.show) ? this.show : to.show;
    if (show === this.show && presentations.length === was.size && presentations.every(p => was.get(p.id) === p)) return;
    this.undoStack = []; this.redoStack = [];
    this.restore({ show, presentations }, true);
  }
  private restore(to: Snapshot, lookToo = false) {
    const was = this.presentations;
    for (const p of was) if (!to.presentations.some(x => x.id === p.id)) {
      const f = this.files.get(p.id);
      this.presentations = this.presentations.filter(x => x.id !== p.id);
      this.dirty.delete(p.id); this.files.delete(p.id);
      if (f && !this.readOnly) this.setAside(path.join(this.dir, f), async () => {});
      this.onChange({ deleted: p.id });
    }
    for (const p of to.presentations) {
      const now = was.find(x => x.id === p.id);
      if (now === p) continue;
      this.presentations = [...this.presentations.filter(x => x.id !== p.id), p].sort(byName);
      this.dirty.add(p.id);
      this.onChange({ presentation: p, old: now });
    }
    // Undo never changes the look the room is seeing.
    const old = this.show;
    if (to.show !== old) {
      this.show = lookToo ? to.show : { ...to.show, lookID: to.show.looks.some(l => l.id === old.lookID) ? old.lookID : to.show.lookID };
      this.showDirty = true;
      this.onChange({ show: this.show, old });
    }
    this.later();
  }

  // MARK: Saving

  private later(ms = 600) { if (this.readOnly) return; clearTimeout(this.timer); this.timer = setTimeout(() => this.saveNow(), ms); }

  /** The file a presentation is saved in: its name, safe on every system, numbered when another has it. */
  fileName(p: M.Presentation): string {
    const base = safeName(safeName(p.name).slice(0, 120)), key = (f: string) => f.normalize('NFC').toLowerCase(), had = this.files.get(p.id), mine = had && key(had);
    const taken = new Set([...this.files].filter(([id]) => id !== p.id).map(([, f]) => key(f)));
    for (let n = 1; ; n++) { const f = n === 1 ? `${base}.json` : `${base} ${n}.json`; 
      // A file on disk that isn't this presentation's (a damaged one left out at launch) is never written over.
      if (!taken.has(key(f)) && (key(f) === mine || !fs.existsSync(path.join(this.dir, f)))) return f;
    }
  }
  private names = new Map<string, string>();

  saveNow() {
    if (this.readOnly) return;
    clearTimeout(this.timer);
    if (!this.unsaved) return;
    this.backup(); this.changed = true;
    let failed = '';
    for (const id of [...this.dirty]) {
      const p = this.presentations.find(x => x.id === id);
      if (!p) { this.dirty.delete(id); continue; }
      // A file made on the Mac keeps its name until its presentation is renamed here.
      const had = this.files.get(id), name = had && (this.names.get(id) ?? this.nameOnDisk(had)) === p.name ? had : this.fileName(p);
      try {
        writeWhole(path.join(this.dir, name), this.keep(p, id));
        if (had && !sameFile(had, name)) fs.rmSync(path.join(this.dir, had), { force: true });
        this.files.set(id, name); this.names.set(id, p.name); this.dirty.delete(id);
      } catch (e) { failed = `${p.name} couldn't be saved (${(e as Error).message}).`; }
    }
    if (this.showDirty) {
      try { writeWhole(path.join(this.root, 'show.json'), this.keep(this.show, 'show')); this.showDirty = false; }
      catch (e) { failed = `Settings and services couldn't be saved (${(e as Error).message}).`; }
    }
    if (failed) {
      // What failed stays to be saved: a share that dropped out may be back in a few seconds.
      if (this.problems[this.problems.length - 1] !== failed + ' Trying again.') this.problem(failed + ' Trying again.');
      this.later(5000);
    } else if (/Trying again\.$/.test(this.problems[this.problems.length - 1] ?? '')) this.problem('Everything is saved again.');
  }
  private nameOnDisk(file: string): string | undefined {
    try { return JSON.parse(fs.readFileSync(path.join(this.dir, file), 'utf8')).name; } catch { return undefined; }
  }

  /** The library's words and settings (not its media) as they were before today's first change, for two weeks. */
  private get backupDir() { return path.join(this.root, 'Backups (Windows)'); }
  private copyTo(dir: string) {
    const tmp = dir + '.partial';
    fs.rmSync(tmp, { recursive: true, force: true });
    fs.mkdirSync(tmp, { recursive: true });
    fs.copyFileSync(path.join(this.root, 'show.json'), path.join(tmp, 'show.json'));
    fs.cpSync(this.dir, path.join(tmp, 'Presentations'), { recursive: true });
    fs.renameSync(tmp, dir);
  }
  private backup() {
    if (this.backedUp) return;
    this.backedUp = true;
    const base = this.backupDir, today = path.join(base, dayName(new Date()));
    try {
      if (fs.existsSync(today) || !fs.existsSync(path.join(this.root, 'show.json'))) return;
      this.copyTo(today);
      for (const old of fs.readdirSync(base).filter(f => /^\d{4}-\d\d-\d\d$/.test(f)).sort().slice(0, -14)) fs.rmSync(path.join(base, old), { recursive: true, force: true });
    } catch (e) { this.problem(`Today's backup couldn't be made (${(e as Error).message}).`); }
  }

  backups(): { name: string; at: number }[] {
    try {
      return fs.readdirSync(this.backupDir).filter(f => !f.endsWith('.partial') && fs.existsSync(path.join(this.backupDir, f, 'show.json')))
        .map(name => ({ name, at: fs.statSync(path.join(this.backupDir, name)).birthtimeMs || fs.statSync(path.join(this.backupDir, name)).mtimeMs })).sort((a, b) => b.at - a.at);
    } catch { return []; }
  }
  /** A backup made by hand is kept until someone deletes it. */
  backupNow(why = 'by hand') {
    if (this.readOnly) throw new Error('This library was opened without saving, so it can\'t be backed up here.');
    this.saveNow();
    if (this.unsaved) throw new Error("The latest changes couldn't be saved, so there is nothing safe to back up yet.");
    const d = new Date(), base = `${dayName(d)} ${two(d.getHours())}.${two(d.getMinutes())} ${why}`;
    let name = base;
    for (let n = 2; fs.existsSync(path.join(this.backupDir, name)); n++) name = `${base} ${n}`;
    this.copyTo(path.join(this.backupDir, name));
    return { name, at: Date.now() };
  }
  restoreBackup(name: string) {
    const from = path.join(this.backupDir, path.basename(name)), dir = path.join(from, 'Presentations');
    // Everything is read before anything changes, so a damaged backup leaves the library as it is.
    const show = M.show(JSON.parse(fs.readFileSync(path.join(from, 'show.json'), 'utf8'))), presentations = fs.readdirSync(dir).filter(f => /\.json$/i.test(f) && !f.startsWith('.')).map(f => M.presentation(JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'))));
    repair(show);
    this.backupNow('before restore');
    this.remember('restore');
    this.restore({ show, presentations });
    this.saveNow();
  }

  // MARK: Media

  /**
   * Where a media file is on this computer. The library stores whole paths, so one made on the Mac or copied from
   * elsewhere points at a folder that isn't here; the part after its Media folder is looked for in this library's.
   */
  resolveMedia(p: string) { return resolveSoon(this.mediaDir, p); }

  /** Copies a file into the library's Media folder, unless it's there, and gives its new path. */
  addMedia(file: string): string {
    if (this.readOnly) return file;
    if (!path.relative(this.mediaDir, file).startsWith('..') && !path.isAbsolute(path.relative(this.mediaDir, file))) return file;
    const ext = path.extname(file), base = safeName(path.basename(file, ext)), size = fs.statSync(file).size;
    fs.mkdirSync(this.mediaDir, { recursive: true });
    for (let n = 1; ; n++) {
      const to = path.join(this.mediaDir, n === 1 ? base + ext : `${base} ${n}${ext}`);
      if (!fs.existsSync(to)) { fs.copyFileSync(file, to); return to; }
      if (n === 1 && fs.statSync(to).size === size && fs.readFileSync(to).equals(fs.readFileSync(file))) return to;
    }
  }
}
