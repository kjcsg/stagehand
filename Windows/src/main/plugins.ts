// Plugins: small programs by other people that add to the app. Each runs in a page of its own that is never shown and is
// shut in by the browser's sandbox: no files, no network and nothing of the app but the one line in ../plugin/preload.ts.
// What comes over that line is checked here, against what its person agreed to when adding it. They belong to this
// computer, like its other equipment, and are never in the library or synced.
import { BrowserWindow, ipcMain, net, session } from 'electron';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { API, inside, KEPT, macOf, may, passwords, reaches, readSpec, valuesFor, wakes, type PanelRow, type Offers, type PluginInfo, type PluginSpec, type ShopPlugin, type Values } from '../core/plugins.ts';
import { newer } from '../core/version.ts';
import { note } from './log.ts';
import { Lines, wake } from './reachout.ts';
import { seal, unseal } from './secrets.ts';
import { writeWhole } from './store.ts';
import { openZip } from './zip.ts';

/** Where the list of plugins to add is. */
const SHOP = process.env.SCREENS_PLUGINS ?? 'https://raw.githubusercontent.com/kjcsg/stagehand/windows/plugins/';
const MOST_FILES = 200, LARGEST = 10 << 20, WAIT = 60_000, KEEP = 256 << 10;
const TYPES: Record<string, string> = { js: 'text/javascript', mjs: 'text/javascript', json: 'application/json' };
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));

export interface PluginDeps {
  /** The app's own folder for them, and the one with the built pages. */
  folder: string; pages: string;
  live: () => unknown; library: () => unknown; run: (words: string) => Promise<boolean>;
  /** Shows the operator a note. */
  say: (t: string) => void; changed: () => void;
}
/** What is kept for each. `folder` is one being worked on, used where it is. */
interface Saved { id: string; on: boolean; folder?: string; values?: Values; kept?: string }
interface Running { window: BrowserWindow; lines: Lines; work: Map<number, (error?: string) => void>; panel: PanelRow[]; offers: Offers; state: 'starting' | 'running'; calls: number; since: number; said: number }
interface Plugin { saved: Saved; spec: PluginSpec; values: Values; log: string[]; run?: Running; error?: string; fell: number[] }
export interface Offer { spec: PluginSpec; /** The folder its files are in now. */ at: string; had?: PluginSpec; /** Takes what was unpacked away. */ done(): void }

export class Plugins {
  private d: PluginDeps; private all: Plugin[] = []; private broken: Saved[] = []; private serial = 0; private going = false; private closed = false;
  constructor(d: PluginDeps) { this.d = d; }
  private get file() { return path.join(this.d.folder, 'plugins.json'); }
  private at(p: { saved: Saved }) { return p.saved.folder ?? path.join(this.d.folder, p.saved.id); }
  private get(id: string) { const p = this.all.find(x => x.saved.id === id); if (!p) throw new Error(`The plugin ${id} isn't on this computer. Add it in Settings, Plugins.`); return p; }

  /** Reads what is there, and starts those that are on. */
  start() {
    let l: Saved[] = []; try { l = JSON.parse(fs.readFileSync(this.file, 'utf8')).plugins; } catch { /* none yet */ }
    for (const saved of Array.isArray(l) ? l : []) { if (!saved?.id) continue; try { this.all.push(this.read(saved)); } catch (e) { this.broken.push(saved); note(`The plugin ${saved.id} couldn't be read: ${(e as Error).message}`); this.d.say(`The plugin ${saved.id} couldn't be read: ${(e as Error).message}`); } }
    ipcMain.handle('plugin', (e, name: string, args: unknown[]) => { const p = this.all.find(x => x.run?.window.webContents === e.sender); if (!p || e.senderFrame !== e.sender.mainFrame) throw new Error('Not allowed'); return this.asked(p, p.run!, name, args); });
    for (const p of this.all) if (p.saved.on) this.open(p);
    this.d.changed();
  }
  private read(saved: Saved): Plugin {
    const spec = readSpec(fs.readFileSync(path.join(this.at({ saved }), 'plugin.json'), 'utf8'));
    if (spec.id !== saved.id) throw new Error(`its plugin.json says it is ${spec.id}`);
    return { saved, spec, values: valuesFor(spec.settings, passwords(spec.settings, saved.values ?? {}, unseal)), log: [], fell: [] };
  }
  private save() {
    const l = [...this.all.map(p => ({ ...p.saved, values: passwords(p.spec.settings, p.values, x => seal(x)) })), ...this.broken];
    fs.mkdirSync(this.d.folder, { recursive: true }); writeWhole(this.file, JSON.stringify({ plugins: l }, null, 2));
  }
  list(): PluginInfo[] {
    return this.all.map(({ saved, spec: { api, main, network, show, ...spec }, values, run, error, log }) => ({ ...spec, on: saved.on, state: run?.state ?? (saved.on && error ? 'stopped' : 'off'), error, may: may({ ...spec, api, main, network, show }), values: passwords(spec.settings, values, () => KEPT), panel: run?.panel ?? [], offers: run?.offers ?? {}, log, folder: saved.folder }));
  }
  /** Told at most ten times a second, whatever they do. */
  private told() { if (this.going || this.closed) return; this.going = true; setTimeout(() => { this.going = false; if (!this.closed) this.d.changed(); }, 100); }
  private note(p: Plugin, t: string) { p.log = [...p.log.slice(-199), `${new Date().toLocaleTimeString()}  ${t.slice(0, 2000)}`]; this.told(); }

  // MARK: Running one

  private open(p: Plugin) {
    this.shut(p); p.error = undefined;
    const { id, main } = p.spec, root = this.at(p), s = session.fromPartition(`plugin-${id}`), here = `plugin://${id}/`;
    // Only its own files, whatever it finds to ask with. The proxy that isn't there is for what doesn't ask first.
    s.webRequest.onBeforeRequest((q, go) => go({ cancel: !q.url.startsWith(here) })); void s.setProxy({ proxyRules: 'socks5://127.0.0.1:9', proxyBypassRules: '<-loopback>' });
    s.setPermissionRequestHandler((_c, _w, allow) => allow(false)); s.setPermissionCheckHandler(() => false); s.on('will-download', e => e.preventDefault());
    if (s.protocol.isProtocolHandled('plugin')) s.protocol.unhandle('plugin');
    s.protocol.handle('plugin', q => this.serve(root, q.url));
    const window = new BrowserWindow({ show: false, paintWhenInitiallyHidden: false, width: 200, height: 200, skipTaskbar: true, webPreferences: { session: s, preload: path.join(this.d.pages, 'plugin-preload.cjs'), sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false, webgl: false, spellcheck: false, disableDialogs: true } }), c = window.webContents;
    const run: Running = { window, work: new Map(), panel: [], offers: {}, state: 'starting', calls: 0, since: 0, said: 0, lines: new Lines(h => reaches(p.spec, p.values, h), m => this.tell(run, m)) };
    p.run = run;
    c.setWebRTCIPHandlingPolicy('disable_non_proxied_udp'); c.setWindowOpenHandler(() => ({ action: 'deny' })); c.on('will-navigate', e => e.preventDefault()); c.on('will-frame-navigate', e => e.preventDefault());
    c.on('render-process-gone', (_e, d) => { if (p.run === run) this.fell(p, `it stopped by itself (${d.reason})`); });
    void c.loadURL(`${here}~/page.html`).catch(e => { if (p.run === run) this.failed(p, (e as Error).message); });
    setTimeout(() => { if (p.run === run && run.state === 'starting') this.failed(p, `it didn't finish starting in ${WAIT / 1000} seconds`); }, WAIT).unref();
    note(`Plugin ${id} ${p.spec.version} (${main}) started`); this.told();
  }
  private shut(p: Plugin) {
    const r = p.run; if (!r) return; p.run = undefined; r.lines.stop(); for (const f of r.work.values()) f('it was stopped'); r.work.clear();
    if (!r.window.isDestroyed()) r.window.destroy(); this.told();
  }
  private failed(p: Plugin, why: string) { this.shut(p); p.error = why.slice(0, 500); this.note(p, why); note(`Plugin ${p.spec.id} stopped: ${why}`); this.d.say(`The plugin ${p.spec.name} stopped: ${p.error}`); }
  /** One that goes down is started again, unless it keeps happening. */
  private fell(p: Plugin, why: string) {
    p.fell = [...p.fell.filter(t => Date.now() - t < 300_000), Date.now()];
    if (p.fell.length > 3) return this.failed(p, why);
    this.shut(p); this.note(p, `${why}. Starting it again.`); setTimeout(() => { if (!this.closed && p.saved.on && !p.run && this.all.includes(p)) this.open(p); }, 1000);
  }
  private tell(r: Running, m: object) { if (!r.window.isDestroyed()) r.window.webContents.send('plugin', m); }

  private async serve(root: string, url: string): Promise<Response> {
    const say = (body: BodyInit, type: string) => new Response(body, { headers: { 'content-type': type, 'cache-control': 'no-store', 'content-security-policy': "default-src 'none'; script-src 'self'; webrtc 'block'" } });
    try {
      const at = decodeURIComponent(new URL(url).pathname.slice(1));
      if (at === '~/page.html') return say('<!doctype html><meta charset="utf-8"><title>Plugin</title><script type="module" src="/~/page.js"></script>', 'text/html');
      if (at === '~/page.js') return say(new Uint8Array(await fs.promises.readFile(path.join(this.d.pages, 'plugin-page.js'))), 'text/javascript');
      const type = TYPES[at.split('.').pop()!], file = path.join(root, at);
      if (!type || !inside(at) || path.relative(await fs.promises.realpath(root), await fs.promises.realpath(file)).split(path.sep).join('/') !== at) return new Response(null, { status: 404 });
      return say(new Uint8Array(await fs.promises.readFile(file)), type);
    } catch { return new Response(null, { status: 404 }); }
  }

  /** What a plugin asks for. */
  private async asked(p: Plugin, r: Running, name: string, a: any[]): Promise<unknown> {
    const now = Date.now(); if (now - r.since > 1000) { r.since = now; r.calls = 0; }
    if (++r.calls > 5000) { if (p.run === r) this.failed(p, 'it asked the app for too much at once'); throw new Error('Not allowed'); }
    const read = () => { if (p.spec.show === 'none') throw new Error('plugin.json has to have "show": "read" for that'); };
    switch (name) {
      case 'begin': return { settings: p.values, main: p.spec.main };
      case 'ready': r.state = 'running'; return this.told();
      case 'failed': return this.failed(p, String(a[0]));
      case 'done': return r.work.get(a[0])?.(a[1] === undefined ? undefined : String(a[1]));
      case 'panel': r.panel = rows(a[0]); return this.told();
      case 'offer': { const n = String(a[0]).slice(0, 49); if (Object.keys(r.offers).length < 20 || n in r.offers) r.offers = { ...r.offers, [n]: (Array.isArray(a[1]) ? a[1] : []).slice(0, 1000).map((x: any) => ({ id: String(x?.id ?? '').slice(0, 200), title: String(x?.title ?? x?.id ?? '').slice(0, 200) })) }; return this.told(); }
      case 'say': { const t = String(a[0]).slice(0, 300); this.note(p, t); if (now - r.said > 2000) { r.said = now; this.d.say(`${p.spec.name}: ${t}`); } return; }
      case 'log': return this.note(p, String(a[0]));
      case 'save': { const t = String(a[0]); if (t.length > KEEP) throw new Error('that is more than a plugin can keep'); const s = seal(t); if (s === undefined) throw new Error("this computer can't lock it away, so it isn't kept"); p.saved.kept = s; return this.save(); }
      case 'load': return unseal(p.saved.kept);
      case 'hash': if (!['md5', 'sha1', 'sha256'].includes(a[0])) throw new Error(`there is no ${a[0]} here`); return createHash(a[0]).update(String(a[1])).digest('hex');
      case 'open': return r.lines.open(a[0], a[1], a[2], a[3]);
      case 'talk': return r.lines.talk(a[0], a[1], a[2]);
      case 'send': return r.lines.send(a[0], a[1]);
      case 'close': return r.lines.close(a[0]);
      case 'udp': return r.lines.udp(a[0], a[1], a[2]);
      case 'wake': { const mac = macOf(a[0]); if (!mac) throw new Error(`"${String(a[0]).slice(0, 40)}" isn't a hardware address. One looks like 00:00:5E:00:53:01.`); if (!wakes(p.spec, p.values, mac)) throw new Error("this plugin can wake only what is typed into its settings"); return wake(mac); }
      case 'http': return r.lines.http(a[0]);
      case 'live': read(); return this.d.live();
      case 'library': read(); return this.d.library();
      case 'run': if (p.spec.show !== 'run') throw new Error('plugin.json has to have "show": "run" for that'); return this.d.run(String(a[0]).slice(0, 2000));
      default: throw new Error('Not allowed');
    }
  }

  // MARK: What the app asks of them

  private async work(p: Plugin, kind: 'action' | 'button', id: string, value: unknown) {
    if (!p.saved.on) throw new Error(`The plugin ${p.spec.name} is off. Turn it on in Settings, Plugins.`);
    // Something may be asked just as the app opens.
    for (let i = 0; i < 100 && p.saved.on && !p.error && p.run?.state !== 'running'; i++) await wait(100);
    const r = p.run; if (!r || r.state !== 'running') throw new Error(`The plugin ${p.spec.name} isn't running${p.error ? `: ${p.error}` : ''}.`);
    const n = ++this.serial;
    const error = await new Promise<string | undefined>(ok => { const t = setTimeout(() => ok("it didn't finish"), WAIT); r.work.set(n, e => { clearTimeout(t); ok(e ?? ''); }); this.tell(r, { work: n, kind, id, value }); });
    r.work.delete(n); if (error) throw new Error(`${p.spec.name}: ${error}`);
  }
  async act(id: string, action: string, values: Values) {
    const p = this.get(id), a = p.spec.actions.find(x => x.id === action);
    if (!a) throw new Error(`The plugin ${p.spec.name} can't do "${action}" any more.`);
    await this.work(p, 'action', action, valuesFor(a.fields, values));
  }
  /** A button on its panel, with the value it had when it was clicked: the panel may be another one by now. */
  press(id: string, button: string, value: unknown) { return this.work(this.get(id), 'button', button, value); }
  live() { for (const p of this.all) if (p.run?.state === 'running' && p.spec.show !== 'none') this.tell(p.run, { live: this.d.live() }); }

  setOn(id: string, on: boolean) { const p = this.get(id); p.saved.on = on; p.fell = []; if (on) this.open(p); else { this.shut(p); p.error = undefined; } this.save(); this.told(); }
  setValues(id: string, v: unknown) { const p = this.get(id); p.values = valuesFor(p.spec.settings, v, p.values); this.save(); if (p.run) this.tell(p.run, { settings: p.values }); this.told(); }
  /** Reads its files again. What is new in one being worked on counts from here. */
  restart(id: string) { const p = this.get(id), fresh = this.read({ ...p.saved, values: passwords(p.spec.settings, p.values, x => seal(x)) }); p.spec = fresh.spec; p.values = valuesFor(fresh.spec.settings, p.values); p.fell = []; if (p.saved.on) this.open(p); this.told(); }
  remove(id: string) { const p = this.get(id); this.shut(p); this.all = this.all.filter(x => x !== p); if (!p.saved.folder) fs.rmSync(this.at(p), { recursive: true, force: true }); this.save(); this.told(); }
  close() { this.closed = true; for (const p of this.all) this.shut(p); }

  // MARK: Adding

  private offer(at: string, done = () => {}): Offer { const spec = readSpec(fs.readFileSync(path.join(at, 'plugin.json'), 'utf8')); if (!fs.existsSync(path.join(at, spec.main))) throw new Error(`${spec.main}, which plugin.json names, isn't there.`); return { spec, at, done, had: this.all.find(p => p.spec.id === spec.id)?.spec }; }
  private room() { const d = path.join(this.d.folder, `.new-${process.pid}-${++this.serial}`); fs.rmSync(d, { recursive: true, force: true }); fs.mkdirSync(d, { recursive: true }); return d; }
  fromFolder(folder: string): Offer { if (!fs.existsSync(path.join(folder, 'plugin.json'))) throw new Error('There is no plugin.json in that folder.'); return this.offer(folder); }
  /** A zip of a plugin's folder, or one that has the folder somewhere in it, as GitHub makes them. */
  async fromZip(file: string): Promise<Offer> {
    let zip: ReturnType<typeof openZip>; try { zip = openZip(file); } catch { throw new Error("This isn't a zip file that can be read."); }
    const at = this.room(), done = () => fs.rmSync(at, { recursive: true, force: true });
    try {
      const l = zip.entries.filter(e => !/(^|\/)(\.(?!\.)|__MACOSX\/|node_modules\/)/.test(e.name)), all = l.filter(e => /(^|\/)plugin\.json$/.test(e.name)).map(e => e.name.slice(0, -'plugin.json'.length)).sort((a, b) => a.split('/').length - b.split('/').length);
      if (!all.length) throw new Error('There is no plugin in this file: nothing in it is called plugin.json.');
      if (all[1] !== undefined && all[1].split('/').length === all[0].split('/').length) throw new Error('There are several plugins in this file. Add each from a zip of its own.');
      const mine = l.filter(e => e.name.startsWith(all[0])).map(e => ({ e, name: e.name.slice(all[0].length) }));
      if (mine.length > MOST_FILES || mine.reduce((n, x) => n + x.e.size, 0) > LARGEST) throw new Error('This is too large to be a plugin.');
      for (const { e, name } of mine) { if (!inside(name)) throw new Error(`A plugin can't have a file called "${name}".`); const to = path.join(at, name); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.writeFileSync(to, e.read()); }
      return this.offer(at, done);
    } catch (e) { done(); throw e; } finally { zip.close(); }
  }
  /** Puts it in place, with the settings it had before. `folder` leaves it where it is. */
  take(o: Offer, folder = false) {
    const had = this.all.find(p => p.spec.id === o.spec.id) ?? this.broken.find(b => b.id === o.spec.id), old = had && ('saved' in had ? { ...had.saved, values: passwords(had.spec.settings, had.values, x => seal(x)) } : had), to = path.join(this.d.folder, o.spec.id);
    if (had && 'saved' in had) this.shut(had);
    if (!folder) { const away = `${to}.old`; fs.rmSync(away, { recursive: true, force: true }); if (fs.existsSync(to)) fs.renameSync(to, away); try { fs.cpSync(o.at, to, { recursive: true }); } catch (e) { fs.rmSync(to, { recursive: true, force: true }); if (fs.existsSync(away)) fs.renameSync(away, to); throw e; } fs.rmSync(away, { recursive: true, force: true }); }
    else if (had) fs.rmSync(to, { recursive: true, force: true });
    const p = this.read({ ...old, id: o.spec.id, on: true, folder: folder ? o.at : undefined });
    this.broken = this.broken.filter(b => b.id !== p.saved.id); this.all = [...this.all.filter(x => x.saved.id !== p.saved.id), p].sort((a, b) => a.spec.name.localeCompare(b.spec.name));
    this.save(); this.open(p);
  }

  /**
   * Gives a computer that used something while it was part of the app the plugin it became, from the app's own copy.
   * `over` replaces settings it has already.
   */
  carry(id: string, values: Values, over = false) {
    const had = this.all.find(p => p.saved.id === id);
    if (!had) {
      // Read and written one by one: the app's files can be inside one large file, which isn't copied as a folder.
      const from = path.join(this.d.pages, 'plugins', id), at = this.room();
      try { for (const f of fs.readdirSync(from)) fs.writeFileSync(path.join(at, f), fs.readFileSync(path.join(from, f))); this.take(this.offer(at)); } finally { fs.rmSync(at, { recursive: true, force: true }); }
    }
    if (!had || over || had.spec.settings.every(f => !(f.type === 'address' && had.values[f.id]))) this.setValues(id, { ...this.get(id).values, ...values });
  }

  // MARK: The list on GitHub

  private async fetch(name: string) { const r = await net.fetch(SHOP + name, { headers: { 'user-agent': 'Stagehand' }, cache: 'no-cache', signal: AbortSignal.timeout(15_000) }); if (!r.ok) throw new Error(`GitHub answered ${r.status}`); const b = Buffer.from(await r.arrayBuffer()); if (b.length > LARGEST) throw new Error('it is too large'); return b; }
  private async catalog(): Promise<{ spec: any; files: Record<string, string> }[]> {
    let j: any; try { j = JSON.parse((await this.fetch('catalog.json')).toString('utf8')); } catch (e) { throw new Error(`The list of plugins couldn't be read. ${(e as Error).message}`); }
    return Array.isArray(j?.plugins) ? j.plugins.filter((x: any) => x?.spec && x.files) : [];
  }
  async shop(): Promise<ShopPlugin[]> {
    return (await this.catalog()).flatMap(({ spec }): ShopPlugin[] => {
      if (spec.api > API) return [{ id: String(spec.id), name: String(spec.name), version: String(spec.version), author: String(spec.author), description: String(spec.description), may: [], fits: false }];
      try { const s = readSpec(JSON.stringify(spec)); return [{ id: s.id, name: s.name, version: s.version, author: s.author, description: s.description, may: may(s), fits: true }]; } catch { return []; }
    });
  }
  async fromShop(id: string): Promise<Offer> {
    const x = (await this.catalog()).find(y => y.spec.id === id); if (!x) throw new Error("That plugin isn't on the list any more.");
    const files = Object.entries(x.files); if (files.length > MOST_FILES) throw new Error('This is too large to be a plugin.');
    const at = this.room(), done = () => fs.rmSync(at, { recursive: true, force: true });
    try {
      if (!inside(id)) throw new Error('Not allowed');
      for (const [name, sum] of files) {
        if (!inside(name)) throw new Error(`A plugin can't have a file called "${name}".`);
        const b = await this.fetch(`${id}/${name}`.split('/').map(encodeURIComponent).join('/'));
        // GitHub can hand out the list and the files a few minutes apart.
        if (createHash('sha256').update(b).digest('hex') !== sum) throw new Error("Its files don't match the list yet. It was probably changed just now: try again in ten minutes.");
        const to = path.join(at, name); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.writeFileSync(to, b);
      }
      const o = this.offer(at, done); if (o.spec.id !== id) throw new Error('Not allowed'); return o;
    } catch (e) { done(); throw e; }
  }
}

/** What the person is asked before one is added. Undefined when it is only a newer version that may do nothing more. */
export function question(o: Offer, listed: boolean): { message: string; detail: string; button: string } | undefined {
  const { spec: s, had } = o, can = may(s), more = had ? can.filter(x => !may(had).includes(x)) : can;
  if (had && listed && !more.length && newer(s.version, had.version)) return undefined;
  return {
    message: had ? `Replace ${had.name} ${had.version} with version ${s.version}?` : `Add ${s.name} ${s.version}?`, button: had ? 'Replace' : 'Add',
    detail: `By ${s.author}. ${s.description}\n\n${can.length ? `It may:\n${can.map(x => `  • ${x}${had && more.includes(x) ? ' (new)' : ''}`).join('\n')}` : 'It may not connect to anything or run the screens.'}\n\nA plugin can't open your files or reach anything else. ${listed ? '' : "This one isn't from Stagehand's list, so nobody there has looked at it. "}Add it only if you trust who made it.`,
  };
}
/** What a plugin drew, with nothing in it that isn't wanted. */
export function rows(v: unknown): PanelRow[] {
  const t = (x: unknown, n: number) => String(x ?? '').slice(0, n);
  return (Array.isArray(v) ? v : []).slice(0, 100).filter(r => r && typeof r === 'object').map((r): PanelRow => ({
    title: t(r.title, 200), ...(r.note ? { note: t(r.note, 1000) } : {}), ...(['green', 'amber', 'red', 'gray'].includes(r.light) ? { light: r.light } : {}),
    ...(Array.isArray(r.buttons) ? { buttons: r.buttons.slice(0, 20).filter((b: any) => b && typeof b === 'object').map((b: any) => ({ id: t(b.id, 60), title: t(b.title, 60), ...(b.confirm ? { confirm: t(b.confirm, 300) } : {}), ...(b.value !== undefined ? { value: b.value } : {}), ...(b.off === true ? { off: true } : {}), ...(['green', 'amber', 'red'].includes(b.lit) ? { lit: b.lit } : {}) })) } : {}),
  }));
}

