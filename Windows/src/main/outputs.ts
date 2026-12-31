// The windows that fill the church's screens. Each is sent what to draw and knows nothing else, so trouble in the
// operator window never reaches the room.
import { BrowserWindow, powerSaveBlocker, screen, type Display } from 'electron';
import type { DisplayInfo, Output, OutputState } from '../core/api.ts';
import type { ScreenView } from '../core/view.ts';

interface Open { win: BrowserWindow; displayID?: number; ready: boolean }

export class Outputs {
  on = true;
  private wins = new Map<string, Open>();
  private notes = new Map<string, string>();
  private awake?: number;
  private deps: {
    preload: string; page: string; operator: () => BrowserWindow | undefined;
    chosen: () => Record<string, Output>; screens: () => { id: string; name: string; enabled: boolean }[]; view: (id: string) => ScreenView | undefined; changed: () => void;
  };
  constructor(deps: Outputs['deps']) { this.deps = deps; }

  displays(): DisplayInfo[] {
    const w = this.deps.operator(), here = w && screen.getDisplayMatching(w.getBounds()).id, main = screen.getPrimaryDisplay().id;
    return screen.getAllDisplays().map((d, i) => ({ id: d.id, name: d.label || `Display ${i + 1}`, ...pixels(d), primary: d.id === main, operator: d.id === here }));
  }

  /** The display a screen was given: by id, or by name and size when Windows has numbered it anew. */
  private find(o: Output): Display | undefined {
    if (o.kind !== 'display') return undefined;
    const all = screen.getAllDisplays(), same = (d: Display) => (d.label || '') === o.name && pixels(d).width === o.width && pixels(d).height === o.height;
    const byID = all.find(d => d.id === o.id);
    if (byID && (byID.label || '') === o.name) return byID;
    const alike = all.filter(same);
    return alike.length === 1 ? alike[0] : byID;
  }

  /** Opens, moves and closes windows until they match what was chosen and what is plugged in. */
  sync() {
    const chosen = this.deps.chosen(), op = this.deps.operator(), here = op && screen.getDisplayMatching(op.getBounds()).id, used = new Set<number>();
    this.notes.clear();
    const keep = new Set<string>();
    for (const s of this.deps.screens()) {
      const o = chosen[s.id];
      if (!this.on || !s.enabled || !o || o.kind === 'none') continue;
      if (o.kind === 'window') { keep.add(s.id); this.open(s.id, s.name); continue; }
      const d = this.find(o);
      if (!d) { this.notes.set(s.id, `${o.name || 'That display'} isn't connected`); continue; }
      if (d.id === here) { this.notes.set(s.id, 'This window is on that display. Move it to another one first.'); continue; }
      if (used.has(d.id)) { this.notes.set(s.id, 'Another screen is already on that display'); continue; }
      used.add(d.id); keep.add(s.id);
      this.open(s.id, s.name, d);
    }
    for (const [id, w] of [...this.wins]) if (!keep.has(id)) { this.wins.delete(id); if (!w.win.isDestroyed()) w.win.destroy(); }
    // Windows must not dim or lock a screen that is showing something.
    if (this.wins.size && this.awake === undefined) this.awake = powerSaveBlocker.start('prevent-display-sleep');
    if (!this.wins.size && this.awake !== undefined) { powerSaveBlocker.stop(this.awake); this.awake = undefined; }
    this.send();
  }

  private open(id: string, name: string, d?: Display) {
    const was = this.wins.get(id);
    if (was && !was.win.isDestroyed()) {
      if (was.displayID === d?.id) { if (d) this.fill(was.win, d); return; }
      this.wins.delete(id); was.win.destroy();
    }
    const win = new BrowserWindow({
      ...(d ? { ...d.bounds, frame: false, movable: false, resizable: false, minimizable: false, focusable: false, skipTaskbar: true, hasShadow: false, roundedCorners: false, enableLargerThanScreen: true }
        : { width: 960, height: 568, title: name }),
      show: false, backgroundColor: '#000000', autoHideMenuBar: true,
      webPreferences: { preload: this.deps.preload, backgroundThrottling: false, contextIsolation: true, nodeIntegration: false, sandbox: true, autoplayPolicy: 'no-user-gesture-required' },
    });
    const o: Open = { win, displayID: d?.id, ready: false };
    this.wins.set(id, o);
    win.removeMenu();
    win.on('page-title-updated', e => e.preventDefault());
    win.once('ready-to-show', () => { if (win.isDestroyed()) return; if (d) { this.fill(win, d); win.setAlwaysOnTop(true, 'screen-saver'); } win.showInactive(); });
    // A drawing process that dies is started again and put straight back on what is live.
    win.webContents.on('render-process-gone', () => { o.ready = false; setTimeout(() => { if (!win.isDestroyed()) win.reload(); }, 200); });
    win.on('closed', () => { if (this.wins.get(id) === o) { this.wins.delete(id); this.deps.changed(); } });
    void win.loadFile(this.deps.page, { query: { screen: id } });
  }
  private fill(win: BrowserWindow, d: Display) {
    const b = win.getBounds(), t = d.bounds;
    if (b.x !== t.x || b.y !== t.y || b.width !== t.width || b.height !== t.height) win.setBounds(t);
  }

  /** The first screen here that shows media plays its sound; without one the operator window does. */
  get audible(): string | undefined {
    for (const s of this.deps.screens()) if (this.wins.has(s.id) && this.deps.view(s.id)?.media) return s.id;
    return undefined;
  }
  send() {
    const loud = this.audible;
    for (const [id, w] of this.wins) {
      const v = w.ready && !w.win.isDestroyed() ? this.deps.view(id) : undefined;
      if (v) w.win.webContents.send('view', { ...v, audible: id === loud });
    }
  }
  /** An output page has loaded and wants its picture. */
  ready(wc: Electron.WebContents) { for (const w of this.wins.values()) if (w.win.webContents === wc) { w.ready = true; this.send(); } }
  has(wc: Electron.WebContents) { return [...this.wins.values()].some(w => !w.win.isDestroyed() && w.win.webContents === wc); }

  states(): OutputState[] {
    const chosen = this.deps.chosen();
    return this.deps.screens().map(s => ({ screenID: s.id, output: chosen[s.id] ?? { kind: 'none' }, open: this.wins.has(s.id), note: this.notes.get(s.id) }));
  }
  closeAll() { for (const w of this.wins.values()) if (!w.win.isDestroyed()) w.win.destroy(); this.wins.clear(); }
}

const pixels = (d: Display) => ({ width: Math.round(d.size.width * d.scaleFactor), height: Math.round(d.size.height * d.scaleFactor) });
