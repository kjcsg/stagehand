// Videos in the formats editors save with see-through parts, such as QuickTime Animation and ProRes, can't be played by
// this kind of app. A playable copy of each is made in a hidden window of its own, one at a time, and kept on this
// computer. The library goes on naming the file itself, which is never changed.
import { BrowserWindow, ipcMain } from 'electron';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { movVideo, TURNS } from '../core/mov.ts';
import type { Turning } from '../core/api.ts';
import { note } from './log.ts';

interface Job { id: string; path: string; file: string; out?: fs.promises.FileHandle; part: string }
const KIND = /\.(mov|qt)$/i, MOST = 40 * 2 ** 30;

export class Turner {
  private dir: string; private find: (p: string) => Promise<string | undefined>; private told: (t: Turning) => void; private page: string; private preload: string;
  private queue: Job[] = []; private now?: Job; private win?: BrowserWindow; private seen = new Map<string, string>(); private failed = new Map<string, string>(); private done = 0; private of = 0; private made: string[] = []; private looking: Promise<void> = Promise.resolve(); private closed = false;
  constructor(d: { dir: string; page: string; preload: string; find: Turner['find']; told: Turner['told'] }) {
    this.dir = d.dir; this.page = d.page; this.preload = d.preload; this.find = d.find; this.told = d.told;
    const mine = (e: Electron.IpcMainInvokeEvent) => { if (e.sender !== this.win?.webContents) throw new Error('Not allowed'); };
    ipcMain.handle('turn-next', async e => { mine(e); const j = await this.take(); return j && { id: j.id, path: j.path }; });
    ipcMain.handle('turn-write', async (e, id: string, at: number, bytes: Uint8Array) => { mine(e); if (this.now?.id === id && this.now.out) { const b = Buffer.from(bytes); await this.now.out.write(b, 0, b.length, at); } });
    ipcMain.handle('turn-done', async (e, id: string, why?: string) => { mine(e); if (this.now?.id === id) await this.end(why); });
  }
  private out(id: string) { return path.join(this.dir, `${id}.webm`); }
  private async idOf(file: string) { const s = await fs.promises.stat(file); return createHash('sha256').update(JSON.stringify([file, s.size, s.mtimeMs, 1])).digest('hex').slice(0, 32); }
  /** The playable copy of a file, if it needed one and it has been made. */
  async copyOf(file: string): Promise<string | undefined> {
    if (!KIND.test(file)) return undefined;
    try { const f = this.out(await this.idOf(file)); await fs.promises.access(f); return f; } catch { return undefined; }
  }
  /** Looks through what the library uses for files that need one. */
  look(paths: string[]) {
    const fresh = paths.filter(p => KIND.test(p));
    this.looking = this.looking.then(async () => {
      for (const p of fresh) {
        if (this.closed) return;
        const file = await this.find(p).catch(() => undefined); if (!file) continue;
        try {
          const id = await this.idOf(file); if (this.seen.get(file) === id) continue; this.seen.set(file, id);
          if (await fs.promises.access(this.out(id)).then(() => true, () => false)) continue;
          const f = await fs.promises.open(file); let v;
          try { v = await movVideo(async (at, n) => { const b = Buffer.alloc(n), r = await f.read(b, 0, n, at); return b.subarray(0, r.bytesRead); }, (await f.stat()).size); } finally { await f.close(); }
          if (v && TURNS[v.codec]) { this.queue.push({ id, path: p, file, part: path.join(this.dir, `${id}.part`) }); this.of++; }
        } catch (e) { note(`Couldn't look into a video: ${(e as Error).message}`); }
      }
      if (this.queue.length && !this.win) this.begin();
    });
  }
  private tell() { this.told({ left: this.queue.length + (this.now ? 1 : 0), done: this.done, of: this.of, made: this.made, failed: Object.fromEntries(this.failed) }); }
  private begin() {
    fs.mkdirSync(this.dir, { recursive: true }); note(`Making playable copies of ${this.queue.length} videos`);
    const w = (this.win = new BrowserWindow({ show: false, width: 300, height: 200, webPreferences: { preload: this.preload, backgroundThrottling: false, contextIsolation: true, nodeIntegration: false, sandbox: true } }));
    w.webContents.on('did-finish-load', () => { try { os.setPriority(w.webContents.getOSProcessId(), os.constants.priority.PRIORITY_BELOW_NORMAL); } catch { /* it works without */ } });
    // A file that brings its window down is passed over.
    w.webContents.on('render-process-gone', () => { void this.end('It could not be read').then(() => { this.shut(); if (this.queue.length && !this.closed) this.begin(); }); });
    void w.loadFile(this.page); this.tell();
  }
  private async take(): Promise<Job | undefined> {
    for (;;) {
      const j = this.queue.shift(); if (!j) { setImmediate(() => { if (!this.queue.length && !this.now) { this.shut(); void this.trim(); } else if (!this.now) { this.shut(); this.begin(); } }); this.tell(); return undefined; }
      try { j.out = await fs.promises.open(j.part, 'w'); this.now = j; this.tell(); return j; } catch (e) { this.failed.set(j.path, (e as Error).message); this.done++; }
    }
  }
  private async end(why?: string) {
    const j = this.now; if (!j) return; this.now = undefined; this.done++;
    try { await j.out?.close(); if (why) throw new Error(why); await fs.promises.rename(j.part, this.out(j.id)); this.made = [...this.made, j.path]; } catch (e) { this.failed.set(j.path, (e as Error).message); note(`No playable copy of a video: ${(e as Error).message}`); await fs.promises.rm(j.part, { force: true }).catch(() => {}); }
    this.tell();
  }
  private shut() { const w = this.win; this.win = undefined; if (w && !w.isDestroyed()) w.destroy(); }
  /** The oldest copies go once they take up very much. They are made again if they're needed. */
  private async trim() {
    const l = await Promise.all((await fs.promises.readdir(this.dir).catch(() => [] as string[])).map(async n => ({ n, s: await fs.promises.stat(path.join(this.dir, n)).catch(() => undefined) }))); let all = l.reduce((n, x) => n + (x.s?.size ?? 0), 0);
    for (const x of l.sort((a, b) => (a.s?.mtimeMs ?? 0) - (b.s?.mtimeMs ?? 0))) { if (all <= MOST) return; all -= x.s?.size ?? 0; await fs.promises.rm(path.join(this.dir, x.n), { force: true }).catch(() => {}); }
  }
  close() { this.closed = true; this.queue = []; this.shut(); }
}
