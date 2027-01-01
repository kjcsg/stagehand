// Asks GitHub whether a newer version has been published, and puts it in when the operator says so. Nothing is downloaded or
// installed by itself, and a file that isn't exactly the one GitHub lists is thrown away.
import { app, net } from 'electron';
import { execFile, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
// Electron's own fs takes an .asar file for a folder, and can't clear one away.
import { rm } from 'original-fs';
import type { Update, UpdateNews } from '../core/api.ts';
import { assetFor, fileFor, newsOnly, type Asset, type Put } from '../core/updating.ts';
import { newer } from '../core/version.ts';
import { note } from './log.ts';
import type { Job } from './swap.ts';

/** owner/name of the public repository whose releases are this app's versions. */
export const REPOSITORY = process.env.SCREENS_UPDATES ?? 'kjcsg/stagehand';
const API = process.env.SCREENS_UPDATES_API ?? 'https://api.github.com', FILES = process.env.SCREENS_UPDATES_API ?? 'https://github.com', run = promisify(execFile);

/** Only this app's own release pages are opened. */
export const releasePage = (url: string) => (REPOSITORY && url.startsWith(`https://github.com/${REPOSITORY}/releases/`) ? url : undefined);

/** Where this copy of the app is, and whether it can be replaced from here. */
function place(): { put: Put; at: string; writable: boolean } | undefined {
  if (!app.isPackaged) return undefined;
  const exe = app.getPath('exe'), can = (d: string) => { const t = path.join(d, `.stagehand-${process.pid}`); try { fs.writeFileSync(t, ''); fs.rmSync(t); return true; } catch { return false; } };
  if (process.platform === 'darwin') {
    const at = path.resolve(exe, '../../..');
    // Opened straight from the disk image, or from Downloads without being moved: macOS runs those from a read-only place.
    return at.endsWith('.app') && !at.includes('/AppTranslocation/') ? { put: 'mac', at, writable: can(path.dirname(at)) } : undefined;
  }
  const at = path.dirname(exe);
  return { put: process.platform === 'win32' && fs.existsSync(path.join(at, 'Uninstall Stagehand.exe')) ? 'installer' : 'folder', at, writable: can(at) };
}

export class Updater {
  private now?: Update; private file?: { url: string; size: number; sha256: string; name: string }; private stop?: AbortController; private fresh?: string;
  private dir = path.join(app.getPath('userData'), 'updates'); private put = place();
  private told: (u: Update | undefined) => void;
  constructor(told: (u: Update | undefined) => void) { this.told = told; }
  get state() { return this.now; }
  private set(x: Partial<Update>) { this.now = { ...this.now!, ...x }; this.told(this.now); }

  /** What the last update left behind: how it went, and its files. */
  last(): { version: string; why?: string } | undefined {
    let r: { version: string; why?: string } | undefined; const f = path.join(this.dir, 'result.json');
    try { r = JSON.parse(fs.readFileSync(f, 'utf8')); fs.rmSync(f); } catch { /* there was none */ }
    // What put it in may still be closing, and it runs from there.
    setTimeout(() => { if (!this.now || this.now.step === 'found') rm(this.dir, { recursive: true, force: true }, () => {}); }, 8000);
    if (r) note(r.why ? `Updating to ${r.version} didn't work: ${r.why}` : `Updated to ${r.version}`);
    return r;
  }

  async check(beta: boolean): Promise<UpdateNews> {
    if (!REPOSITORY) return { state: 'nowhere' };
    try {
      const r = await net.fetch(`${API}/repos/${REPOSITORY}/releases?per_page=20`, { headers: { accept: 'application/vnd.github+json', 'user-agent': 'Stagehand' }, signal: AbortSignal.timeout(15000) });
      if (r.status === 404) return { state: 'none' };
      if (!r.ok) throw new Error(`GitHub answered ${r.status}`);
      const all = (await r.json() as { tag_name: string; draft: boolean; prerelease: boolean; html_url: string; body?: string; published_at?: string; assets?: Asset[] }[]).filter(x => !x.draft && (beta || !x.prerelease));
      const best = all.sort((a, b) => (newer(a.tag_name, b.tag_name) ? -1 : 1))[0];
      if (!best) return { state: 'none' };
      if (!newer(best.tag_name, app.getVersion())) { if (this.now?.step === 'found') { this.now = undefined; this.told(undefined); } return { state: 'current' }; }
      const version = best.tag_name.replace(/^v/i, '');
      // One that is on its way, or waiting to be put in, isn't started over.
      if (this.now?.version === version && this.now.step !== 'failed') return { state: 'newer' };
      if (this.now?.step === 'fetching' || this.now?.step === 'unpacking') return { state: 'newer' };
      const name = this.put && fileFor(this.put.put, version, process.platform, process.arch), a = name && assetFor(best.assets ?? [], name, `${FILES}/${REPOSITORY}/releases/download/`);
      // An installer asks for what it needs by itself. The others can only go where this computer's user may write.
      this.file = a && /^[\w.+-]+$/.test(version) && (this.put!.writable || this.put!.put === 'installer') ? { ...a, name } : undefined;
      this.now = { version, notes: newsOnly(best.body ?? '').slice(0, 5000), page: best.html_url, date: best.published_at, size: this.file?.size, step: 'found', done: 0, closing: false };
      this.told(this.now);
      return { state: 'newer' };
    } catch (e) { return { state: 'failed', why: (e as Error).message }; }
  }

  /** Downloads it, checks it, and lays it out ready to go in. The app can be used all the while. */
  async get() {
    const f = this.file, n = this.now; if (!f || !n || !['found', 'failed'].includes(n.step)) return;
    const stop = this.stop = new AbortController(); this.set({ step: 'fetching', done: 0, why: undefined });
    let quiet: ReturnType<typeof setTimeout> | undefined; const wait = () => { clearTimeout(quiet); quiet = setTimeout(() => stop.abort(new Error('The download stopped coming.')), 60_000); };
    try {
      await promisify(rm)(this.dir, { recursive: true, force: true }); await fs.promises.mkdir(this.dir, { recursive: true });
      const to = path.join(this.dir, f.name), out = await fs.promises.open(to, 'w'), sum = createHash('sha256'); let got = 0, shown = 0;
      try {
        wait(); const r = await net.fetch(f.url, { signal: stop.signal }); if (!r.ok || !r.body) throw new Error(`GitHub answered ${r.status}`);
        for (const reader = r.body.getReader(); ;) {
          const { done, value } = await reader.read(); if (done) break;
          wait(); got += value.length; if (got > f.size) throw new Error("It isn't the file GitHub lists.");
          sum.update(value); await out.write(value);
          if (got / f.size - shown >= 0.01) this.set({ done: shown = got / f.size });
        }
      } finally { clearTimeout(quiet); await out.close(); }
      if (got !== f.size || sum.digest('hex') !== f.sha256) throw new Error("It didn't arrive whole. Try again.");
      this.set({ step: 'unpacking', done: 1 }); this.fresh = await this.unpack(to);
      if (stop.signal.aborted) throw stop.signal.reason;
      note(`Version ${n.version} is downloaded and ready`); this.set({ step: 'ready' });
    } catch (e) {
      rm(this.dir, { recursive: true, force: true }, () => {});
      if (stop.signal.aborted && stop.signal.reason === 'stopped') return this.set({ step: 'found', done: 0 });
      const why = ((stop.signal.aborted && stop.signal.reason as Error) || e as Error).message; note(`Getting version ${n.version} didn't work: ${why}`); this.set({ step: 'failed', why });
    }
  }
  cancel() { this.stop?.abort('stopped'); if (this.now?.step === 'ready') { this.set({ step: 'found', done: 0, closing: false }); rm(this.dir, { recursive: true, force: true }, () => {}); } }
  whenClosing(on: boolean) { if (this.now?.step === 'ready') this.set({ closing: on }); }

  private async unpack(file: string): Promise<string> {
    if (this.put!.put === 'installer') return file;
    const to = path.join(this.dir, 'new'); await fs.promises.mkdir(to);
    if (this.put!.put === 'mac') {
      const disk = path.join(this.dir, 'disk'); await fs.promises.mkdir(disk);
      await run('/usr/bin/hdiutil', ['attach', file, '-nobrowse', '-readonly', '-noautoopen', '-mountpoint', disk]);
      try { const name = (await fs.promises.readdir(disk)).find(n => n.endsWith('.app')); if (!name) throw new Error('There is no app in it.'); await run('/usr/bin/ditto', [path.join(disk, name), path.join(to, name)]); await run('/usr/bin/codesign', ['--verify', '--deep', '--strict', path.join(to, name)]); return path.join(to, name); }
      finally { await run('/usr/bin/hdiutil', ['detach', disk, '-force']).catch(() => {}); }
    }
    // Windows has had tar, which reads zip files too, since 2018.
    if (process.platform === 'win32') await run(path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe'), ['-xf', file, '-C', to], { windowsHide: true }); else await run('unzip', ['-q', file, '-d', to]);
    if (!fs.existsSync(path.join(to, path.basename(app.getPath('exe'))))) throw new Error('The app is not in it.');
    return to;
  }

  /** The last thing before the app ends. `again` opens the new version afterwards. */
  leave(again: boolean) {
    const n = this.now, p = this.put, from = this.fresh; if (n?.step !== 'ready' || !p || !from) return false;
    try {
      if (p.put === 'installer') {
        // Without leave to write there, its own window asks for it.
        spawn(from, ['--updated', ...(p.writable ? ['/S'] : []), ...(again ? ['--force-run'] : [])], { detached: true, stdio: 'ignore' }).unref();
        note(`Installing version ${n.version}`); return true;
      }
      const mac = p.put === 'mac', exe = app.getPath('exe'), job = path.join(this.dir, 'job.json'), swap = path.join(this.dir, 'swap.cjs'), within = path.relative(p.at, exe);
      fs.writeFileSync(swap, fs.readFileSync(path.join(__dirname, 'swap.cjs')));
      const args = process.platform === 'linux' ? ['--no-sandbox'] : [], keep = Object.entries(process.env).filter(([k]) => k.startsWith('SCREENS_')).flatMap(([k, v]) => ['--env', `${k}=${v}`]);
      fs.writeFileSync(job, JSON.stringify({ pid: process.pid, from, to: p.at, mac, version: n.version, result: path.join(this.dir, 'result.json'), open: again ? (mac ? { program: '/usr/bin/open', args: ['-n', ...keep, p.at] } : { program: exe, args }) : undefined } satisfies Job));
      // The new version's own program does it, so none of the old one's files are in use.
      spawn(path.join(from, within), [swap, job], { detached: true, stdio: 'ignore', cwd: this.dir, env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' } }).unref();
      note(`Putting in version ${n.version}`); return true;
    } catch (e) { note(`Version ${n.version} couldn't be put in: ${(e as Error).message}`); return false; }
  }
}
