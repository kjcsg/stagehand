// Keeps this computer's library in step with a shared folder: when, and what to do with what came back.
import { app } from 'electron';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Worker } from 'node:worker_threads';
import type { SyncState } from '../core/api.ts';
import { merge, swap, type Library } from '../core/merge.ts';
import { ownFolder } from './places.ts';
import { historyOf, writeHistory } from './history.ts';
import type { Store } from './store.ts';
import type { Outcome, Told } from './syncwork.ts';

/** Any library's folder may be chosen; the shared one gets a folder of its own inside it. */
export const hubIn = (chosen: string) => (fs.existsSync(path.join(chosen, 'sync.json')) ? chosen : ownFolder(chosen, 'sync', fs.existsSync));
const inside = (a: string, b: string) => { const r = path.relative(b, a); return !r || (!r.startsWith('..') && !path.isAbsolute(r)); };

interface Deps { store: () => Store; hub: () => string | undefined; auto: () => boolean; /** Something is on the screens. */ busy: () => boolean; rename: (ids: Map<string, string>) => void; changed: () => void; done: (at: number) => void }

export class Sync {
  state: SyncState = { doing: '', notes: [] };
  private d: Deps; private worker?: Worker; private at = 0; private seen?: Library; private running?: Promise<void>;
  constructor(d: Deps) {
    this.d = d;
    // Now and then, but never while something is on the screens.
    setInterval(() => { if (d.auto() && d.hub() && !d.busy() && !this.worker && Date.now() - this.at > (this.state.wait ? 20_000 : 120_000)) void this.run(); }, 10_000);
  }
  /** Each library has its own. The one file kept before had no word of which library it was for, so it isn't read any more. */
  private get base() { return historyOf(path.join(app.getPath('userData'), 'sync'), this.d.store().root); }
  private set(s: Partial<SyncState>) { this.state = { ...this.state, ...s }; this.d.changed(); }
  forget() { fs.rmSync(this.base, { force: true }); this.set({ doing: '', error: undefined, notes: [], many: undefined, manyHere: undefined, wait: undefined }); }
  check(hub: string) { const root = this.d.store().root; if (inside(hub, root) || inside(root, hub)) throw new Error("Choose a folder outside this computer's own library."); }
  /** Something here hasn't been sent yet. */
  get owing() { const s = this.d.store(); return !!this.d.hub() && this.d.auto() && !s.readOnly && (!this.seen || this.seen.show !== s.show || this.seen.presentations !== s.presentations); }

  /** Puts both together as if they had never met, so what either has comes back to both. */
  async keepAll() { await this.running?.catch(() => {}); this.forget(); return this.run(); }
  run(sure = false): Promise<void> { return (this.running ??= this.go(sure).finally(() => { this.running = undefined; })); }
  private async go(sure: boolean) {
    const store = this.d.store(), hub = this.d.hub();
    if (!hub) throw new Error('Choose a shared folder first.');
    this.at = Date.now();
    if (store.readOnly) return this.set({ error: "This library was opened without saving, so it isn't synced." });
    if (store.unread) return this.set({ error: "Part of this computer's library couldn't be read, so nothing is synced until that is put right." });
    store.saveNow();
    const sent: Library = { show: store.show, presentations: store.presentations };
    this.set({ doing: 'Starting…', error: undefined, many: undefined, manyHere: undefined });
    const end = await new Promise<Told>(resolve => {
      const w = (this.worker = new Worker(path.join(__dirname, 'syncwork.cjs'), { workerData: { hub, root: store.root, mediaDir: store.mediaDir, base: this.base, host: os.hostname(), mine: sent, sure } }));
      // A share that stops answering would otherwise wait for ever. Big files say how far they are.
      let quiet: ReturnType<typeof setTimeout>; const alive = (ms: number) => { clearTimeout(quiet); quiet = setTimeout(() => { void w.terminate(); resolve({ failed: 'The shared folder stopped answering. Nothing here was changed.' }); }, ms); };
      alive(120_000);
      w.on('message', (t: Told) => { if ('doing' in t) { alive(t.doing.startsWith('Copying') ? 1_800_000 : 180_000); this.set({ doing: t.doing }); } else { clearTimeout(quiet); resolve(t); void w.terminate(); } });
      w.on('error', (e: Error) => { clearTimeout(quiet); resolve({ failed: e.message }); });
    });
    this.worker = undefined; this.at = Date.now();
    if ('done' in end) this.take(sent, end.done);
    else this.set({ doing: '', ...('wait' in end ? { wait: end.wait } : { wait: undefined }), ...('many' in end ? { many: end.many, manyHere: end.here } : {}), ...('failed' in end ? { error: end.failed } : {}) });
  }

  private take(sent: Library, o: Outcome) {
    const store = this.d.store(), ids = new Map(o.ids), now: Library = { show: store.show, presentations: store.presentations };
    // What was changed here while it ran is still to be sent, so it is put together once more.
    const r = merge(swap(sent, ids), swap(now, ids), o.result!, 'edited meanwhile');
    if (ids.size) this.d.rename(ids);
    store.take(r);
    store.saveNow();
    if (store.unsaved) return this.set({ doing: '', error: "What came in couldn't be saved here yet. It is tried again." });
    try { writeHistory(this.base, store.root, { base: { show: o.result!.show, presentations: o.result!.presentations }, stamp: o.stamp }); }
    catch (e) { return this.set({ doing: '', error: `This computer couldn't note what was synced (${(e as Error).message}).` }); }
    this.seen = same(store, o.result!) ? { show: store.show, presentations: store.presentations } : undefined;
    const notes = [...o.notes, ...r.notes];
    this.d.done(Date.now());
    this.set({ doing: '', error: undefined, wait: undefined, missing: o.missing, copied: o.copied, notes: [...notes.map(text => ({ at: Date.now(), text })), ...this.state.notes].slice(0, 30) });
  }
}
const same = (s: Store, r: Library) => s.presentations.length === r.presentations.length;
