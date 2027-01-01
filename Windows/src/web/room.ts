// A shared room, read and changed where it is. The web page has no library of its own: to the room's computers a change
// made here looks like one that another computer synced. It takes the same lock they do, for a moment at a time.
import fs from 'node:fs';
import path from 'node:path';
import * as M from '../core/model.ts';
import { nameOf } from '../main/rooms.ts';
import { Store } from '../main/store.ts';
import { FORMAT, hold, LOCK, NOTE, sign, whole } from '../main/syncwork.ts';

/** Something to tell the person, with the number a web page would expect. */
export class Said extends Error { code: number; constructor(code: number, text: string) { super(text); this.code = code; } }
const gone = (what: string) => new Said(404, `That ${what} isn't there any more. Somebody may have removed it.`);

export interface ItemView { id: string; type: 'presentation' | 'heading' | 'placeholder' | 'media' | 'missing'; title: string; color: string; presentation?: string; arrangement?: string }
export type Change =
  | { do: 'new'; name: string; date: string; like?: string } | { do: 'name'; service: string; name: string; date?: string }
  | { do: 'add'; service: string; presentation?: string; heading?: string; after?: string }
  | { do: 'move'; service: string; item: string; /** None puts it first. */ after?: string }
  | { do: 'heading'; service: string; item: string; text: string } | { do: 'arrangement'; service: string; item: string; arrangement?: string }
  | { do: 'remove'; service: string; item: string } | { do: 'restore'; service: string; item: string };

const css = (c?: M.RGBA) => (c ? `rgb(${[c.r, c.g, c.b].map(x => Math.round(Math.min(1, Math.max(0, x)) * 255)).join(' ')})` : '');
const text = (v: unknown, what: string, most = 200) => { const t = typeof v === 'string' ? v.replace(/[\u0000-\u001f]+/g, ' ').trim() : ''; if (!t) throw new Said(400, `Type ${what}.`); return t.slice(0, most); };
const day = (v: unknown) => { if (typeof v !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(v) || Number.isNaN(Date.parse(v))) throw new Said(400, 'Choose a date.'); return `${v}T12:00:00Z`; };
const wordsIn = (s: M.Slide) => s.elements.filter(e => e.kind === 'text' && e.text.trim()).map(e => e.text).join('\n');

export class Room {
  readonly id: string; readonly folder: string; readonly name: string;
  private seen?: { key: string; lib: Pick<Store, 'show' | 'presentations'> };
  private line: Promise<unknown> = Promise.resolve();
  /** What was taken out of a service lately, so it can be put back as it was. */
  private out: { service: string; item: M.PlaylistItem; after?: string }[] = [];
  constructor(folder: string) { this.folder = folder; this.name = nameOf(folder) ?? 'Room'; this.id = this.stamp().id; }

  private stamp(): { id: string; rev: string } {
    let s; try { s = JSON.parse(fs.readFileSync(path.join(this.folder, NOTE), 'utf8')); } catch { throw new Said(503, "The room's shared folder can't be reached right now."); }
    if (typeof s?.id !== 'string') throw new Said(503, "The room's shared folder can't be read.");
    if (s.format > FORMAT) throw new Said(503, 'A newer version of Stagehand keeps this room. Update this page on the server.');
    return s;
  }
  /** Changes whenever anything in the room does, also by a computer that was cut off halfway. */
  version() { const at = (f: string) => { try { return fs.statSync(path.join(this.folder, f)).mtimeMs; } catch { return 0; } }; return [this.stamp().rev, at('show.json'), at('Presentations')].join('/'); }

  /** The room as it is now. It isn't locked for looking, so one that changed while it was read isn't kept. */
  private look() {
    const key = this.version(); if (this.seen?.key === key) return this.seen.lib;
    const s = new Store(this.folder, true); if (!whole(this.folder) || s.unread > 0 && !s.presentations.length) throw new Said(503, "The room can't be read right now.");
    const lib = { show: s.show, presentations: s.presentations };
    this.seen = !s.unread && this.version() === key ? { key, lib } : undefined;
    return lib;
  }

  overview() {
    const { show, presentations } = this.look();
    return {
      name: this.name, services: show.playlists.map(p => ({ id: p.id, name: p.name, date: p.date, folder: p.folder, count: p.items.filter(i => !i.kind.header).length })),
      songs: presentations.map(p => ({ id: p.id, name: p.name, folder: M.folderOf(p), author: p.ccli.author || undefined })),
    };
  }
  /** Presentations whose slides have all of these words. */
  find(words: string) { const w = words.toLowerCase().split(/\s+/).filter(Boolean).slice(0, 12); return w.length ? this.look().presentations.filter(p => { const t = [p.name, p.ccli.author, ...p.groups.flatMap(g => g.slides.map(wordsIn))].join('\n').toLowerCase(); return w.every(x => t.includes(x)); }).map(p => p.id) : []; }
  service(id: string) {
    const { show, presentations } = this.look(), p = show.playlists.find(x => x.id === id); if (!p) throw gone('service');
    return { id: p.id, name: p.name, date: p.date, items: p.items.map((i): ItemView => {
      const k = i.kind, base = { id: i.id, color: css(i.color) };
      if (k.header) return { ...base, type: 'heading', title: k.header._0 };
      if (k.placeholder) return { ...base, type: 'placeholder', title: k.placeholder._0 };
      if (k.media) return { ...base, type: 'media', title: i.label ?? k.media._0.name ?? path.basename(k.media._0.path.replace(/\\/g, '/')) };
      const x = presentations.find(y => y.id === k.presentation?._0); if (!x) return { ...base, type: 'missing', title: i.label ?? 'Missing presentation' };
      return { ...base, type: 'presentation', title: i.label ?? x.name, presentation: x.id, arrangement: x.arrangements.find(a => a.id === i.arrangementID)?.name };
    }) };
  }
  song(id: string, arrangement?: string) {
    const p = this.look().presentations.find(x => x.id === id); if (!p) throw gone('presentation');
    return { id: p.id, name: p.name, author: p.ccli.author || undefined, key: p.playKey ?? p.key, arrangements: p.arrangements.map(a => ({ id: a.id, name: a.name })), slides: M.ordered(arrangement ? { ...p, arrangementID: arrangement } : p).filter(x => x.slide.enabled).map(x => ({ group: x.group.name, color: css(x.group.color), text: wordsIn(x.slide), label: x.slide.label || undefined })) };
  }

  /** Makes one change. They wait for each other, and for a computer that is syncing. Gives the service it was about. */
  change(c: Change, wait = 12_000): Promise<{ service: string; item?: string }> { const r = this.line.then(() => this.make(c, Date.now() + wait)); this.line = r.catch(() => {}); return r; }
  private make(c: Change, until: number) { return this.within(store => this.apply(store, c), until); }

  /** The room's library, to change while nobody else can. It is kept between changes, and read again after somebody else made one. */
  private own?: { key: string; store: Store };
  private mine() {
    const key = `${new Date().toDateString()} ${this.version()}`; if (this.own?.key === key && !this.own.store.unsaved) return this.own.store;
    this.own = undefined; if (!whole(this.folder)) throw new Said(503, "The room's shared folder can't be read right now.");
    const store = new Store(this.folder); if (store.unread || store.readOnly) throw new Said(503, "Part of this room couldn't be read, so nothing was changed.");
    return store;
  }
  /** Runs `f` on the room as it is now, with nobody else changing it, and saves what it did. */
  async within<T>(f: (store: Store) => T, until: number): Promise<T> {
    this.stamp(); let free: ReturnType<typeof hold>;
    while (typeof (free = hold(path.join(this.folder, LOCK), 'The web page')) === 'string') { if (Date.now() > until) throw new Said(409, `${free.split(' is syncing')[0]} is syncing with this room. Nothing was changed yet. Try again in a moment.`); await new Promise(r => setTimeout(r, 400)); }
    try {
      // Read again now that nobody else can change it, so nothing of theirs is written over.
      const was = this.stamp(), store = this.mine(); store.changed = false; this.own = undefined;
      const r = f(store); store.saveNow();
      if (store.unsaved) { const why = store.problems.at(-1) ?? ''; store.readOnly = true; store.close(); throw new Said(503, `The change couldn't be saved. ${why}`); }
      store.close(); if (store.changed) sign(path.join(this.folder, NOTE), { id: was.id, rev: M.uuid() });
      this.own = { key: `${new Date().toDateString()} ${this.version()}`, store };
      return r;
    } finally { free.let(); }
  }

  private apply(store: Store, c: Change): { service: string; item?: string } {
    const lists = store.show.playlists, save = (playlists: M.Playlist[]) => store.editShow({ playlists }, false);
    if (c.do === 'new') {
      const from = c.like ? lists.find(p => p.id === c.like) : undefined; if (c.like && !from) throw gone('service');
      const p: M.Playlist = { ...(from?.folder ? { folder: from.folder } : {}), id: M.uuid(), name: text(c.name, 'a name for the service'), date: day(c.date), items: (from?.items ?? []).map(i => ({ ...structuredClone(i), id: M.uuid() })) };
      save([...lists, p]); return { service: p.id };
    }
    const at = lists.find(p => p.id === c.service); if (!at) throw gone('service');
    const put = (x: Partial<M.Playlist>, item?: string) => { save(lists.map(p => (p === at ? { ...at, ...x } : p))); return { service: at.id, item }; };
    /** Where something goes: after a thing that is there, first, or last when what it should follow has gone. */
    const into = (l: M.PlaylistItem[], i: M.PlaylistItem, after?: string) => { const n = after === undefined ? 0 : l.findIndex(x => x.id === after) + 1 || l.length; return [...l.slice(0, n), i, ...l.slice(n)]; };
    if (c.do === 'name') return put({ name: text(c.name, 'a name for the service'), ...(c.date ? { date: day(c.date) } : {}) });
    if (c.do === 'add') {
      if (c.presentation && !store.presentations.some(p => p.id === c.presentation)) throw gone('presentation');
      const i = c.presentation ? M.itemFor(c.presentation) : M.header(text(c.heading, 'a heading'));
      return put({ items: into(at.items, i, c.after ?? at.items.at(-1)?.id) }, i.id);
    }
    if (c.do === 'restore') {
      const n = this.out.findLastIndex(x => x.service === at.id && x.item.id === c.item); if (n < 0) throw new Said(404, "That can't be put back any more. Add it again.");
      const [o] = this.out.splice(n, 1); return at.items.some(i => i.id === c.item) ? { service: at.id, item: c.item } : put({ items: into(at.items, o.item, o.after) }, c.item);
    }
    const n = at.items.findIndex(i => i.id === c.item), i = at.items[n]; if (!i) throw gone('item');
    const rest = at.items.filter(x => x !== i), swap = (x: M.PlaylistItem) => put({ items: at.items.map(y => (y === i ? x : y)) }, i.id);
    if (c.do === 'move') return c.after === i.id ? { service: at.id, item: i.id } : put({ items: into(rest, i, c.after) }, i.id);
    if (c.do === 'remove') { this.out = [...this.out.slice(-99), { service: at.id, item: i, after: at.items[n - 1]?.id }]; return put({ items: rest }, i.id); }
    if (c.do === 'heading') { const t = text(c.text, 'a heading'); if (!i.kind.header && !i.kind.placeholder) throw new Said(400, "That isn't a heading."); return swap({ ...i, kind: i.kind.header ? { header: { _0: t } } : { placeholder: { _0: t } } }); }
    if (c.do === 'arrangement') {
      const p = store.presentations.find(x => x.id === i.kind.presentation?._0); if (!p || (c.arrangement && !p.arrangements.some(a => a.id === c.arrangement))) throw gone('arrangement');
      const { arrangementID: _, ...bare } = i; return swap(c.arrangement ? { ...bare, arrangementID: c.arrangement } : bare);
    }
    throw new Said(400, 'Not something this page can do.');
  }
}
