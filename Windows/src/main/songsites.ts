// SongSelect and MultiTracks in a window of their own. The person signs in, searches and downloads there by hand, as in
// any browser; a song file they download goes into the library. Nothing here reads the pages, fills anything in or
// clicks, and the pages can't reach the app: they have their own cookies, no preload and no permissions.
import { app, BrowserWindow, ipcMain, session, shell, WebContentsView } from 'electron';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { SONG_SITES, unusable, type SongBar, type SongBarAsk, type SongWindowSite } from '../core/sites.ts';

const BAR = 76, LARGEST = 200_000_000;
/** Kept between runs, so that a sign-in lasts as it does in a browser. */
const own = () => session.fromPartition('persist:songs');
const home = (s: SongWindowSite) => process.env[`SCREENS_${s.toUpperCase()}`] ?? SONG_SITES[s].home;
const web = (u: string) => { try { const x = new URL(u); return x.protocol === 'https:' || (!!process.env.SCREENS_TEST && x.hostname === '127.0.0.1'); } catch { return false; } };

export class SongWindow {
  private w?: BrowserWindow; private page?: WebContentsView; private ready = false;
  private bar: SongBar = { site: 'songselect', url: '', busy: false, back: false, forward: false, note: '', bad: false };
  /** Puts the file into the library, and says what came of it. */
  private take: (file: string) => Promise<string>;
  constructor(take: (file: string) => Promise<string>) { this.take = take; }

  open(site: SongWindowSite, over?: BrowserWindow) {
    if (!SONG_SITES[site]) return;
    if (this.w) { if (this.bar.site !== site) this.go(site); this.w.show(); this.w.focus(); return; }
    this.prepare();
    const w = (this.w = new BrowserWindow({ width: 1180, height: 820, minWidth: 640, minHeight: 420, title: 'Songs', backgroundColor: '#14171b', icon: path.join(__dirname, 'icon.png'), webPreferences: { preload: path.join(__dirname, 'songbar.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true } }));
    if (over) { const b = over.getBounds(); w.setPosition(b.x + 60, b.y + 40); }
    w.removeMenu(); w.webContents.setWindowOpenHandler(() => ({ action: 'deny' })); w.webContents.on('will-navigate', e => e.preventDefault());
    const page = (this.page = new WebContentsView({ webPreferences: { session: own(), contextIsolation: true, nodeIntegration: false, sandbox: true } })), c = page.webContents;
    w.contentView.addChildView(page);
    const fit = () => { const [x, y] = w.getContentSize(); page.setBounds({ x: 0, y: BAR, width: x, height: Math.max(0, y - BAR) }); }; fit(); w.on('resize', fit);
    const at = () => this.say({ url: c.getURL(), busy: c.isLoading(), back: c.navigationHistory.canGoBack(), forward: c.navigationHistory.canGoForward() });
    for (const e of ['did-start-loading', 'did-stop-loading', 'did-navigate', 'did-navigate-in-page'] as const) c.on(e as 'did-navigate', at);
    c.on('did-fail-load', (_e, code, why, _u, main) => { if (main && code !== -3) this.say({ note: `The page didn't open (${why}).`, bad: true }); });
    const guard = (e: { preventDefault(): void; url: string }) => { if (!web(e.url)) e.preventDefault(); };
    c.on('will-navigate', guard); c.on('will-redirect', guard);
    // A page that wants a window of its own gets this one.
    c.setWindowOpenHandler(({ url }) => { if (web(url)) setImmediate(() => void c.loadURL(url).catch(() => {})); return { action: 'deny' }; });
    w.on('closed', () => { this.w = undefined; this.page = undefined; if (!c.isDestroyed()) c.close(); });
    void w.loadFile(path.join(__dirname, 'songbar.html')); this.go(site);
  }
  close() { this.w?.close(); }

  private go(site: SongWindowSite) { this.say({ site, note: '', bad: false }); void this.page?.webContents.loadURL(home(site)).catch(() => {}); }
  private say(x: Partial<SongBar>) { this.bar = { ...this.bar, ...x }; if (this.w && !this.w.isDestroyed()) { this.w.setTitle(SONG_SITES[this.bar.site].name); this.w.webContents.send('songbar', this.bar); } }
  async signOut() { await own().clearStorageData(); await own().clearCache(); }

  private prepare() {
    if (this.ready) return; this.ready = true;
    const s = own();
    s.setPermissionRequestHandler((_c, what, allow) => allow(what === 'clipboard-sanitized-write')); s.setPermissionCheckHandler((_c, what) => what === 'clipboard-sanitized-write');
    s.on('will-download', (e, item) => {
      const name = path.basename(item.getFilename()).replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-'), no = unusable(name) ?? (item.getTotalBytes() > LARGEST ? `${name} is too large to be a song.` : undefined);
      if (no) { e.preventDefault(); this.say({ note: no, bad: true }); return; }
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stagehand-')), file = path.join(dir, name); item.setSavePath(file); this.say({ note: `Downloading ${name}…`, bad: false });
      item.on('updated', () => { if (item.getReceivedBytes() > LARGEST) item.cancel(); });
      item.once('done', (_e, how) => void (async () => {
        try { if (how !== 'completed') throw new Error("the download didn't finish"); this.say({ note: await this.take(file), bad: false }); }
        catch (x) { this.say({ note: `${name} wasn't added: ${(x as Error).message}`, bad: true }); }
        finally { fs.rmSync(dir, { recursive: true, force: true }); }
      })());
    });
    ipcMain.on('songbar', (e, ask: SongBarAsk) => {
      const c = this.page?.webContents; if (!c || e.sender !== this.w?.webContents) return;
      if (ask === 'back') c.navigationHistory.goBack(); else if (ask === 'forward') c.navigationHistory.goForward(); else if (ask === 'reload') c.reload();
      else if (ask === 'browser') { if (web(c.getURL())) void shell.openExternal(c.getURL()); }
      else if (ask === 'signOut') void this.signOut().then(() => { this.go(this.bar.site); this.say({ note: 'Signed out of the song sites on this computer.' }); });
      else if (Object.hasOwn(SONG_SITES, ask)) this.go(ask);
    });
    ipcMain.on('songbar-ready', e => { if (e.sender === this.w?.webContents) this.say({}); });
    app.on('before-quit', () => this.close());
  }
}
