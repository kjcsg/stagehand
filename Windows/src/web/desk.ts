// One browser window that has a room open in Stagehand's own window. It holds the room as that person sees it, with
// their own undo, and puts what they change together with the shared folder the way a computer that syncs does.
// What they put live is only for their own preview: nothing here reaches the room's screens or equipment.
import fs from 'node:fs';
import path from 'node:path';
import type { AppState, CommandName, Commands, Patch, Place, Prefs } from '../core/api.ts';
import { TEST_PICTURE } from '../core/api.ts';
import { Bible } from '../core/bible.ts';
import { filesIn, mediaIn, unlisted } from '../core/files.ts';
import { frameRate } from '../core/framerate.ts';
import { importFile } from '../core/import.ts';
import { Live } from '../core/live.ts';
import { merge, type Library } from '../core/merge.ts';
import * as M from '../core/model.ts';
import { safeName } from '../core/platform.ts';
import { places, unwish, wish } from '../main/afar.ts';
import type { Stills } from '../main/stills.ts';
import { onDisk, Store, writeWhole } from '../main/store.ts';
import { whole } from '../main/syncwork.ts';
import { Said, type Room } from './room.ts';

/** What goes to the page: a patch, whose `part` is the settings of the library that changed. `n` counts them. */
export interface Word { n: number; patch?: Patch & { part?: Partial<M.ShowConfig> }; state?: AppState; now?: number; /** The server didn't know this window, so what it had asked may not be done. */ fresh?: boolean }
export interface Around { person: { id: string; name: string }; rooms: () => { id: string; name: string }[]; prefs: string; stills: Stills; kjv: () => Bible; version: string }
/** What a page asks for. `seen` is the last word it had when it asked. */
export interface Ask { seq: number; seen: number; calls: [string, unknown[]][] }
type Table = { [K in CommandName]?: (...a: Parameters<Commands[K]>) => ReturnType<Commands[K]> | Promise<ReturnType<Commands[K]>> };

const ASIDE = ['still', 'missingMedia', 'farMedia', 'otherMedia', 'frameRate', 'bibles', 'scripture'];
const SONG = 50_000_000, KEPT = 30;
/** Settings that belong to a computer in a room, or hold something nobody else should see. */
const NOT_HERE = ['control', 'ai', 'sync', 'device', 'searchFolders', 'copyFolder', 'copiedAt'];

/** A file of the room's Media folder, however the path to it was written. Nothing outside that folder is ever given. */
export function inMedia(folder: string, p: string): string | undefined {
  const rest = /[\\/]Media[\\/](.+)$/.exec(p)?.[1]?.split(/[\\/]/).filter(Boolean); if (!rest?.length || rest.includes('..') || !M.kindOfFile(p)) return undefined;
  const dir = path.join(folder, 'Media'), file = onDisk(path.join(dir, ...rest));
  try { return file && fs.realpathSync(file).startsWith(fs.realpathSync(dir) + path.sep) && fs.statSync(file).isFile() ? file : undefined; } catch { return undefined; }
}

export class Desk {
  readonly room: Room; private o: Around; private store: Store; private live: Live;
  /** The room as it was when this desk and the shared folder last agreed. */
  private base: Library; private key = ''; private prefs: Prefs = { videoVolume: 1, musicVolume: 1 };
  private trouble = ''; private notes: { at: number; text: string }[] = []; private saving?: Promise<void>; private timer?: ReturnType<typeof setTimeout>;
  private n = 0; private said?: (w: Word) => void; private missed = false;
  /** How the library was before something came in from elsewhere, for a page that hadn't seen it when it asked. */
  private before: { n: number; was: Library }[] = [];
  private last?: { seq: number; answer: Promise<unknown[]> }; private line: Promise<unknown> = Promise.resolve();
  private places: { key: string; list: Place[] } = { key: '', list: [] };
  /** When a page was last there. */
  left = Date.now();

  constructor(room: Room, o: Around) {
    this.room = room; this.o = o; this.key = room.version();
    if (!whole(room.folder)) throw new Said(503, "The room can't be read right now.");
    this.store = new Store(room.folder, true); if (this.store.unread) throw new Said(503, "Part of this room can't be read right now. Try again in a moment.");
    this.base = this.now();
    try { this.prefs = { ...this.prefs, ...JSON.parse(fs.readFileSync(o.prefs, 'utf8')) }; } catch { /* this person's first time */ }
    this.readPlaces();
    const store = this.store;
    this.live = new Live({ get show() { return store.show; }, get presentations() { return store.presentations; }, setLook: id => store.editShow({ lookID: id }, false), setArrangement: () => {} });
    let waiting = false;
    this.live.onChange = () => { if (waiting) return; waiting = true; setImmediate(() => { waiting = false; this.push({ live: this.live.state }); }); };
    store.onChange = c => {
      if ('presentation' in c) { if (c.old) this.live.presentationChanged(c.old, c.presentation); this.push({ presentation: c.presentation }); }
      else if ('all' in c) this.push({ presentations: store.presentations });
      else if ('deleted' in c) { if (this.live.state.focus?.presentationID === c.deleted) this.live.setFocus(undefined); this.push({ deleted: c.deleted }); }
      else {
        if (c.old.playlists !== c.show.playlists) this.live.playlistsChanged(c.old.playlists, c.show.playlists);
        if (c.old.media !== c.show.media) this.live.mediaEdited(c.show.media);
        this.push({ part: Object.fromEntries([...new Set([...Object.keys(c.old), ...Object.keys(c.show)])].filter(k => (c.old as any)[k] !== (c.show as any)[k]).map(k => [k, (c.show as any)[k] ?? null])) });
      }
      if (this.pending) this.later();
    };
  }
  private now(): Library { return { show: this.store.show, presentations: this.store.presentations }; }
  /** Something here isn't in the shared folder yet. */
  get pending() { const { show, presentations } = this.store; return presentations !== this.base.presentations || Object.keys(show).some(k => k !== 'lookID' && (show as any)[k] !== (this.base.show as any)[k]); }
  /** The last word that was said. */
  get word() { return this.n; }
  get there() { return !!this.said; }

  // MARK: The page

  /** Says things to a page from here on. It starts with everything when the page is new, or was away for some of it. */
  listen(f: (w: Word) => void, had: number, fresh = false) {
    this.said = f; this.left = Date.now(); const all = this.missed || had !== this.n; this.missed = false;
    f({ n: this.n, now: Date.now(), ...(fresh ? { fresh } : {}), ...(all ? { state: this.state() } : {}) });
    return () => { if (this.said === f) { this.said = undefined; this.left = Date.now(); } };
  }
  private push(patch: Word['patch']) { this.n++; if (this.said) this.said({ n: this.n, patch: { ...patch, ...this.around() } }); else this.missed = true; }
  private around() {
    return {
      web: { person: this.o.person.name, places: this.places.list }, prefs: this.prefs, canUndo: this.store.canUndo, canRedo: this.store.canRedo, library: { path: this.room.name, readOnly: false, problems: this.trouble ? [this.trouble] : [], unsaved: this.pending },
      sync: { doing: '', notes: this.notes }, rooms: { now: this.room.id, list: this.o.rooms().map(r => ({ id: r.id, name: r.name, library: '' })) },
    } satisfies Partial<AppState>;
  }
  private state(): AppState {
    return {
      ...this.now(), live: this.live.state, displays: [], surfaces: [], surfaceStates: [], advice: {}, screensOff: [], outputsOn: false, audible: false, ndi: '', test: TEST_PICTURE, version: this.o.version,
      control: { notes: {}, recent: [], addresses: [], host: '' }, keys: [], ai: { busy: false, turns: [], undo: false }, plugins: [], ...this.around(),
    };
  }
  /** Does what a page asks, in the order it asked. The same asked twice, because the answer got lost, is done once. */
  ask(a: Ask): Promise<unknown[]> {
    if (this.last?.seq === a.seq) return this.last.answer;
    const answer = this.line.then(async () => {
      const was = this.before.find(b => b.n > a.seen)?.was, out: unknown[] = [];
      for (const [name, args] of a.calls) try { out.push({ ok: await this.run(name, args, was) }); } catch (e) { out.push({ no: (e as Error).message }); }
      return out;
    });
    this.line = answer.catch(() => {}); this.last = { seq: a.seq, answer }; return answer;
  }
  /** Answers something that changes nothing, without waiting for what does. */
  async peek([name, args]: [string, unknown[]]) { if (!ASIDE.includes(name)) throw new Said(400, "That wasn't understood."); try { return { ok: await this.run(name, args) }; } catch (e) { return { no: (e as Error).message }; } }
  private async run(name: string, args: unknown[], was?: Library) {
    if (!Object.hasOwn(this.commands, name)) throw new Error("That is done on the room's own computer.");
    // Asked before this page knew what others had done: it goes together with that, and doesn't write over it.
    if (was && name === 'editShow') {
      const patch = args[0] as Partial<M.ShowConfig>, r = merge(was, { ...was, show: { ...was.show, ...patch } }, this.now(), this.o.person.name).show as any;
      return this.store.editShow(Object.fromEntries(Object.keys(patch).map(k => [k, k === 'lookID' || k === 'screens' ? (patch as any)[k] : r[k]])));
    }
    if (was && name === 'update') {
      const p = M.presentation(args[0] as M.Presentation), r = merge(was, { ...was, presentations: [...was.presentations.filter(x => x.id !== p.id), p] }, this.now(), this.o.person.name), have = new Set(this.store.presentations);
      return this.store.within(`p:${M.uuid()}`, () => r.presentations.filter(x => !have.has(x)).forEach(x => { this.store.update(x); this.live.edited(x.id); }));
    }
    return (this.commands[name as CommandName] as (...a: unknown[]) => unknown)(...args);
  }
  ended(kind: string, id: string) { if (kind === 'audio') this.live.audioEnded(id); else this.live.mediaEnded(id); }
  tick() { if (this.said) this.live.tick(); }

  find(p: string) { return inMedia(this.room.folder, p); }
  private commands: Table = {
    state: () => this.state(),
    perform: a => this.live.perform(a), focus: f => this.live.setFocus(f), playback: x => this.live.playback(x), pauseAudio: p => this.live.pauseAudio(p), musicClock: x => this.live.musicClock(x), mediaLength: (p, n) => this.live.mediaLength(p, n),
    update: p => { this.store.update(p); this.live.edited(p.id); },
    moveSlides: (changed, moves) => this.store.within('slides:' + Date.now(), () => changed.forEach((p, i) => { this.store.update(p); this.live.edited(p.id); if (!i) this.live.slidesMoved(moves); })),
    remove: id => this.store.delete(id, async () => {}), editShow: patch => this.store.editShow(patch),
    undo: () => this.live.through(() => this.store.undo()), redo: () => this.live.through(() => this.store.redo()),
    setPrefs: p => { this.prefs = { ...this.prefs, ...Object.fromEntries(Object.entries(p).filter(([k]) => !NOT_HERE.includes(k))) }; fs.mkdirSync(path.dirname(this.o.prefs), { recursive: true }); writeWhole(this.o.prefs, JSON.stringify(this.prefs)); this.push({}); },
    syncNow: () => this.save(),
    placeAsk: (device, rev, surfaces, screens) => { wish(this.room.folder, device, { rev: String(rev), from: this.o.person.name, surfaces, screens }); this.readPlaces(); this.push({}); }, placeStop: device => { unwish(this.room.folder, device); this.readPlaces(); this.push({}); },
    still: (p, at) => this.o.stills.look(p, at, async x => this.find(x)),
    missingMedia: () => filesIn(this.now()).filter(p => !this.find(p)).sort(), farMedia: () => [],
    otherMedia: async () => { const dir = this.store.mediaDir, l = await fs.promises.readdir(dir, { recursive: true }).catch(() => [] as string[]); return unlisted(this.store.show.media, l.filter(f => !path.basename(f).startsWith('.')).map(f => path.join(dir, f)), mediaIn(this.now())).filter(f => ['image', 'video'].includes(M.kindOfFile(f) ?? '')).map(f => this.started(M.mediaFromFile(f)!)); },
    frameRate: async p => { const file = this.find(p); if (!file) return undefined; const f = await fs.promises.open(file); try { return await frameRate(async (at, n) => { const b = Buffer.alloc(n), r = await f.read(b, 0, n, at); return b.subarray(0, r.bytesRead); }, (await f.stat()).size); } catch { return undefined; } finally { await f.close(); } },
    bibles: () => [{ id: 'KJV', abbreviation: 'KJV', name: 'King James Version', from: 'built in' }],
    scripture: (_, ref, numbers) => { const b = this.o.kjv(); return b.presentation(b.passages(ref), 220, numbers); },
  };

  // MARK: Files from the page

  private started(m: M.MediaRef): M.MediaRef {
    const v = m.kind === 'video' ? this.prefs.newVideo : undefined, fit = v?.fit ?? (m.kind === 'image' ? this.prefs.newImage?.fit : undefined), adjust = { ...(fit && fit !== 'fill' ? { scaling: fit } : {}), ...(v?.end ? { end: v.end } : {}) };
    return { ...m, ...(v?.end ? { loop: v.end === 'loop' } : {}), ...(v?.muted ? { muted: true } : {}), ...(Object.keys(adjust).length ? { adjust } : {}) };
  }
  /** Takes in a file that is being sent: media into the room's folder, anything else as a song. */
  async take(name: string, from: AsyncIterable<Buffer>): Promise<{ added: string[]; media: M.MediaRef[] }> {
    const clean = safeName(path.basename(name.replace(/\\/g, '/'))).replace(/^\.+/, '') || 'File';
    if (!M.kindOfFile(clean)) {
      const l: Buffer[] = []; let size = 0; for await (const b of from) { size += b.length; if (size > SONG) throw new Said(413, 'is too large to be a song'); l.push(b); }
      M.useSections(this.store.show.sections); const p = importFile(clean, Buffer.concat(l)); if (!p.groups.some(g => g.slides.length)) throw new Said(400, 'has no slides in it');
      if (this.prefs.importFolder) p.folder = this.prefs.importFolder; if (this.store.presentations.some(x => x.id === p.id)) p.id = M.uuid();
      this.store.update(p); return { added: [p.id], media: [] };
    }
    const dir = this.store.mediaDir, part = path.join(dir, `.${M.uuid()}.part`), ext = path.extname(clean), stem = clean.slice(0, -ext.length); await fs.promises.mkdir(dir, { recursive: true });
    try {
      const f = await fs.promises.open(part, 'wx'); try { for await (const b of from) await f.write(b); await f.sync(); } finally { await f.close(); }
      const size = (await fs.promises.stat(part)).size; if (!size) throw new Said(400, 'is empty');
      // The same file sent again is the one that is there. Another with its name takes a number. Nothing is ever written over.
      for (let n = 1; ; n++) {
        const to = path.join(dir, n === 1 ? clean : `${stem} ${n}${ext}`), there = onDisk(to);
        if (there) { if ((await fs.promises.stat(there)).size !== size || !(await alike(there, part))) continue; return this.listed(there); }
        try { await fs.promises.link(part, to); } catch (e) { const c = (e as NodeJS.ErrnoException).code; if (c === 'EEXIST') continue; if (fs.existsSync(to)) continue; await fs.promises.rename(part, to); }
        return this.listed(to);
      }
    } catch (e) { if ((e as NodeJS.ErrnoException).code === 'ENOSPC') throw new Said(507, 'There is no room left on the server.'); throw e; } finally { await fs.promises.rm(part, { force: true }); }
  }
  private listed(file: string) {
    const m = this.started(M.mediaFromFile(file)!), have = this.store.show.media.find(x => this.find(x.path) === file); if (have) return { added: [], media: [have] };
    this.store.editShow({ media: [...this.store.show.media, m] }); return { added: [], media: [m] };
  }

  // MARK: The shared folder

  /** Reads what the room's computers say of their outputs, if that is news. */
  private readPlaces() { const p = places(this.room.folder); if (p.key === this.places.key) return false; this.places = { key: p.key, list: p.read() }; return true; }

  private closed = false;
  private later(ms = 500) { clearTimeout(this.timer); if (this.closed) return; this.timer = setTimeout(() => void this.save(), ms); }
  /** Takes in what others changed, if they did. */
  look() { if (this.readPlaces()) this.push({}); if (this.saving) return; try { if (this.room.version() !== this.key) void this.save(); } catch { /* out of reach for a moment; saving says so */ } }
  /** Puts this desk and the shared folder together. Ones asked for meanwhile wait for the one that is under way. */
  async save(wait = 8000): Promise<void> {
    while (this.saving) await this.saving;
    clearTimeout(this.timer); this.saving = this.round(wait); try { await this.saving; } finally { this.saving = undefined; }
    if (this.pending) this.later(this.trouble ? 3000 : 500);
  }
  private async round(wait: number) {
    const was = this.trouble, had = this.pending;
    try {
      await this.room.within(hub => {
        const mine = this.now(), r = merge(this.base, mine, { show: hub.show, presentations: hub.presentations }, this.o.person.name);
        hub.take({ show: { ...r.show, screens: hub.show.screens, lookID: hub.show.lookID }, presentations: r.presentations });
        hub.saveNow(); if (hub.unsaved) return;
        const next = { show: { ...r.show, screens: hub.show.screens }, presentations: r.presentations };
        if (r.show !== mine.show || r.presentations !== mine.presentations) { const at = this.n; this.store.take(next); if (this.n > at) this.before = [...this.before.slice(1 - KEPT), { n: this.n, was: mine }]; }
        this.base = this.now(); clearTimeout(this.timer); this.notes = [...r.notes.map(text => ({ at: Date.now(), text })), ...this.notes].slice(0, 50);
        if (r.notes.length) this.push({ say: r.notes[0] });
      }, Date.now() + wait);
      this.key = this.room.version(); this.trouble = '';
    } catch (e) { this.trouble = this.pending ? `Your changes aren't saved yet. ${(e as Error).message.replace(/ Nothing was changed yet\..*$/, '')} They are kept here and go in as soon as they can.` : ''; }
    if (was !== this.trouble || had !== this.pending) this.push({});
  }
  close() { this.closed = true; clearTimeout(this.timer); }
}

async function alike(a: string, b: string) {
  const [x, y] = await Promise.all([a, b].map(f => fs.promises.open(f))), p = Buffer.alloc(1 << 20), q = Buffer.alloc(1 << 20);
  try { for (let at = 0; ; ) { const [m, n] = await Promise.all([x.read(p, 0, p.length, at), y.read(q, 0, q.length, at)]); if (m.bytesRead !== n.bytesRead || !p.subarray(0, m.bytesRead).equals(q.subarray(0, n.bytesRead))) return false; if (!m.bytesRead) return true; at += m.bytesRead; } } finally { await x.close(); await y.close(); }
}
