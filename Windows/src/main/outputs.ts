// What this computer sends out: windows that fill its displays, NDI feeds and test windows. Each is sent what to
// draw and knows nothing else, so trouble in the operator window never reaches the room.
import { noteChange } from './log.ts';
import { MAC, SYSTEM } from '../core/platform.ts';
import { separateSpaces } from './mac.ts';
import { BrowserWindow, powerSaveBlocker, screen, type Display } from 'electron';
import { choose, nameKey } from '../core/displays.ts';
import { ports } from './ports.ts';
import type { Advice, DisplayInfo, DisplayRef, Surface, SurfaceState, TestPicture } from '../core/api.ts';
import type { ScreenView, Sound, SurfaceView, WallView } from '../core/view.ts';
import { around, rateAdvice, walls, type Rect } from '../core/wall.ts';
import { NdiSender } from './ndi.ts';
import { Mixer } from '../core/mix.ts';

type Place = SurfaceView['at'];
interface Part { surface: Surface; at: Place; matte?: Place; key: boolean }
interface Open { win: BrowserWindow; shape: string; parts: Part[]; ready: boolean; bounds?: Rect; ndi?: NdiSender }
const ALL: Place = { x: 0, y: 0, w: 1, h: 1 };

export class Outputs {
  on = true;
  advice: Advice = {};
  private wins = new Map<string, Open>();
  private notes = new Map<string, string[]>();
  private awake?: number;
  private deps: {
    /** Names given to displays here, by connector. */ names: () => Record<string, string>;
    preload: string; page: string; operator: () => BrowserWindow | undefined; surfaces: () => Surface[]; screenOff: (id: string) => boolean;
    view: (screenID: string, transparent: boolean) => ScreenView | undefined; sound: () => Sound; changed: () => void;
    test: () => TestPicture; frameRate: () => boolean; logo: () => string | undefined; turned: () => string[];
  };
  constructor(deps: Outputs['deps']) { this.deps = deps; }

  displays(): DisplayInfo[] {
    const w = this.deps.operator(), here = w && screen.getDisplayMatching(w.getBounds()).id, main = screen.getPrimaryDisplay().id;
    const all = screen.getAllDisplays(), on = ports(all);
    return all.map((d, i) => {
      const system = d.label || `Display ${i + 1}`, port = on.get(d.id), own = this.deps.names()[nameKey({ id: d.id, port })];
      return { id: d.id, name: own || system, ...(own ? { system } : {}), ...(port ? { port } : {}), ...pixels(d), hz: Math.round(d.displayFrequency), primary: d.id === main, operator: d.id === here };
    });
  }

  private find(o: DisplayRef): Display | undefined {
    const all = screen.getAllDisplays(), on = ports(all), chosen = this.deps.surfaces().filter(s => s.kind === 'display').flatMap(s => [s.display, s.keying === 'keyfill' ? s.keyDisplay : undefined]).filter(x => x && x !== o) as DisplayRef[];
    const hit = choose(o, all.map(d => ({ id: d.id, name: d.label || '', ...pixels(d), port: on.get(d.id) })), chosen);
    return hit && all.find(d => d.id === hit.id);
  }
  /** What a display is called here. */
  private called(o: { id: number; port?: string; name: string }) { return this.deps.names()[nameKey(o)] || o.name; }
  private title(d: Display) { return this.called({ id: d.id, port: ports(screen.getAllDisplays()).get(d.id), name: d.label || 'this one' }); }
  /** Outputs set up before connectors were known learn theirs. Nothing when there was nothing to learn. */
  learned(l: Surface[]): Surface[] | undefined {
    const on = ports(screen.getAllDisplays()); let more = false;
    const add = (o?: DisplayRef) => { const port = o && !o.port ? on.get(this.find(o)?.id ?? -1) : undefined; if (port) more = true; return port ? { ...o!, port } : o; };
    const out = l.map(s => (s.kind === 'display' ? { ...s, ...(s.display ? { display: add(s.display) } : {}), ...(s.keyDisplay ? { keyDisplay: add(s.keyDisplay) } : {}) } : s));
    return more ? out : undefined;
  }

  private signs: BrowserWindow[] = [];
  /** Writes on each display what it is called and what goes there, over whatever it shows. */
  showNames() {
    for (const w of this.signs) if (!w.isDestroyed()) w.destroy();
    const safe = (t: string) => t.replace(/[&<>]/g, c => `&#${c.charCodeAt(0)};`), info = this.displays();
    this.signs = screen.getAllDisplays().map(d => {
      const me = info.find(x => x.id === d.id)!, uses = this.deps.surfaces().filter(s => s.kind === 'display').flatMap(s => (s.display && this.find(s.display)?.id === d.id ? [s.keying === 'keyfill' ? `Fill of ${s.name}` : s.name] : s.keying === 'keyfill' && s.keyDisplay && this.find(s.keyDisplay)?.id === d.id ? [`Key of ${s.name}`] : []));
      // The one being worked on only gets a small one, so the button stays in reach.
      const k = me.operator ? 0.3 : 1, w = Math.round(d.bounds.width * k), h = Math.round(d.bounds.height * k);
      const win = new BrowserWindow({ x: d.bounds.x + Math.round((d.bounds.width - w) / 2), y: d.bounds.y + Math.round((d.bounds.height - h) / 2), width: w, height: h, frame: false, focusable: false, movable: false, resizable: false, skipTaskbar: true, hasShadow: false, roundedCorners: false, enableLargerThanScreen: true, show: false, backgroundColor: '#14171b', webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, javascript: false } });
      win.setAlwaysOnTop(true, 'screen-saver'); win.once('ready-to-show', () => { if (!win.isDestroyed()) win.showInactive(); });
      void win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(`<body style="margin:0;height:100vh;box-sizing:border-box;border:1vw solid #8fd3bd;display:grid;place-content:center;text-align:center;font-family:'Segoe UI',system-ui,sans-serif;color:#fff;overflow:hidden"><div style="font-size:8vw;font-weight:700;overflow-wrap:anywhere">${safe(me.name)}</div><div style="font-size:3.4vw;color:#8fd3bd">${safe(uses.join(', ') || (me.operator ? 'This window is here' : 'Nothing goes here'))}</div><div style="font-size:2.2vw;color:#aab">${me.system ? `${safe(me.system)}, ` : ''}${me.width} × ${me.height}, ${me.hz} Hz</div></body>`)}`);
      return win;
    });
    const these = this.signs; setTimeout(() => { for (const w of these) if (!w.isDestroyed()) w.destroy(); }, 6000);
  }

  /** Opens, moves and closes windows until they match what was chosen and what is plugged in. */
  sync() {
    const op = this.deps.operator(), here = op && screen.getDisplayMatching(op.getBounds()).id, used = new Map<number, { surface: Surface; key: boolean; d: Display }>(), keep = new Set<string>(), pairs: [number, number][] = [];
    this.notes.clear();
    const note = (s: Surface) => (t: string) => { const l = this.notes.get(s.id) ?? []; if (!l.includes(t)) this.notes.set(s.id, [...l, t]); };
    for (const s of this.deps.surfaces()) {
      const say = note(s);
      if (!this.on || !s.on || !s.regions.some(r => !this.deps.screenOff(r.screenID))) continue;
      if (s.kind !== 'display') {
        // A test of key and fill shows them side by side.
        const both = s.kind === 'window' && s.keying === 'keyfill';
        if (this.open(s.id, s.kind, [{ surface: s, key: false, at: both ? { ...ALL, w: 0.5 } : ALL, ...(both ? { matte: { ...ALL, x: 0.5, w: 0.5 } } : {}) }], undefined, say)) keep.add(s.id);
        continue;
      }
      const ids: number[] = [];
      for (const p of s.keying === 'keyfill' ? [{ key: false, to: s.display, what: 'fill' }, { key: true, to: s.keyDisplay, what: 'key' }] : [{ key: false, to: s.display, what: '' }]) {
        if (!p.to) { say(p.what ? `Choose a display for the ${p.what}` : 'Choose a display'); continue; }
        const d = this.find(p.to);
        if (!d) { say(`${this.called(p.to) || 'That display'} isn't connected`); continue; }
        if (d.id === here) { say('This window is on that display. Move it to another one first.'); continue; }
        if (used.has(d.id)) { say('Another output is already on that display'); continue; }
        used.set(d.id, { surface: s, key: p.key, d }); ids.push(d.id);
      }
      if (ids.length === 2) pairs.push([ids[0], ids[1]]);
    }
    const SPACES = separateSpaces() ? 'These displays can be a frame apart. To lock them together, turn off "Displays have separate Spaces" in System Settings, Desktop & Dock, then log out of this Mac and in again.' : undefined;
    const sets = walls([...used.values()].map(({ d }) => ({ ...d.bounds, id: d.id, scale: d.scaleFactor })), pairs, separateSpaces());
    for (const set of sets) {
      const area = around(set), place = (id: number): Place => { const r = set.find(d => d.id === id)!; return { x: (r.x - area.x) / area.width, y: (r.y - area.y) / area.height, w: r.width / area.width, h: r.height / area.height }; }, parts: Part[] = [];
      for (const { id } of set) {
        const u = used.get(id)!, mate = u.surface.keying === 'keyfill' ? set.find(d => d.id !== id && used.get(d.id)!.surface === u.surface) : undefined, me = set.find(d => d.id === id)!;
        const twins = mate && mate.width === me.width && mate.height === me.height;
        if (u.key && twins) continue;
        parts.push({ surface: u.surface, key: u.key, at: place(id), ...(!u.key && twins ? { matte: place(mate.id) } : {}) });
        if (u.key) note(u.surface)(mate ? 'Give the key and fill displays the same resolution, so they stay on the same frame.' : SPACES ?? `To keep key and fill on the same frame, put those two displays side by side, lined up at the top and at the same scale, in ${SYSTEM} display settings.`);
      }
      const id = 'wall:' + set.map(d => d.id).sort().join();
      if (this.open(id, 'display', parts, area, () => {})) keep.add(id);
    }
    // Neither is trouble, so they are said once and quietly.
    const resting = this.deps.surfaces().flatMap(s => (s.kind === 'display' ? [s.display, s.keying === 'keyfill' ? s.keyDisplay : undefined] : [])).flatMap(o => (o && this.find(o)) ?? []).filter((d, i, l) => d.id !== here && !used.has(d.id) && l.findIndex(x => x.id === d.id) === i);
    const spots = [...used.values()].map(u => u.d).concat(resting).map(d => ({ ...d.bounds, id: d.id, scale: d.scaleFactor })), gap = resting.length > 0 && walls(spots, pairs, separateSpaces()).length === 1;
    const main = screen.getPrimaryDisplay(), hz = (d: Display) => ({ name: this.title(d), hz: Math.round(d.displayFrequency) });
    this.advice = {
      ...(sets.length > 1 ? { apart: SPACES ?? (gap ? 'An output that is off sits between others, so those are drawn in separate windows and can be a frame apart. Turn it on to lock them together again.' : `Some displays are drawn in separate windows and can be a frame apart. Side by side at the same scale in ${SYSTEM}, away from this one, they are locked together.`) } : {}),
      ...(MAC ? {} : { rate: rateAdvice(hz(main), [...used.values()].map(u => hz(u.d))) }),
    };
    for (const [id, w] of [...this.wins]) if (!keep.has(id)) this.shut(id, w);
    // The computer must not dim or lock a screen that is showing something.
    if (this.wins.size && this.awake === undefined) this.awake = powerSaveBlocker.start('prevent-display-sleep');
    if (!this.wins.size && this.awake !== undefined) { powerSaveBlocker.stop(this.awake); this.awake = undefined; }
    this.send();
    this.record();
  }
  private shut(id: string, w: Open) { this.wins.delete(id); w.ndi?.close(); if (!w.win.isDestroyed()) w.win.destroy(); }

  private open(id: string, kind: Surface['kind'], parts: Part[], d: Rect | undefined, note: (t: string) => void): boolean {
    const s = parts[0].surface, both = parts[0].matte && !d ? 2 : 1, was = this.wins.get(id), clear = kind === 'ndi' && s.keying === 'alpha', shape = JSON.stringify(d ? kind : [kind, both, s.name, s.width, s.height, s.fps, clear]);
    if (was && !was.win.isDestroyed()) {
      if (was.shape === shape) { was.parts = parts; if (d) { was.bounds = d; this.fill(was.win, d); } return true; }
      this.shut(id, was);
    }
    let ndi: NdiSender | undefined;
    if (kind === 'ndi') { try { ndi = new NdiSender(s.name, s.fps, clear); } catch (e) { note((e as Error).message); return false; } }
    const small = Math.min(1, (960 * both) / (s.width * both), 640 / s.height);
    // Neither Windows nor a Mac will make a window larger than the desktop, so a feed is laid out small and drawn at several times the size.
    const times = [4, 3, 2].find(n => s.width % n === 0 && s.height % n === 0) ?? 1;
    const win = new BrowserWindow({
      ...(d ? { ...d, frame: false, movable: false, resizable: false, minimizable: false, focusable: false, skipTaskbar: true, hasShadow: false, roundedCorners: false, enableLargerThanScreen: true }
        : ndi ? { width: s.width / times, height: s.height / times, frame: false, useContentSize: true, enableLargerThanScreen: true, transparent: clear } : { width: Math.round(s.width * small * both), height: Math.round(s.height * small), useContentSize: true, title: s.name + (both > 1 ? ': fill and key' : '') }),
      show: false, backgroundColor: clear ? '#00000000' : '#000000', autoHideMenuBar: true,
      webPreferences: {
        preload: this.deps.preload, backgroundThrottling: false, contextIsolation: true, nodeIntegration: false, sandbox: true, autoplayPolicy: 'no-user-gesture-required',
        ...(ndi ? { offscreen: { deviceScaleFactor: times } } : {}),
      },
    });
    const o: Open = { win, shape, parts, bounds: d, ndi, ready: false };
    this.wins.set(id, o);
    if (MAC) { if (d) win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true }); } else win.removeMenu();
    win.on('page-title-updated', e => e.preventDefault());
    if (ndi) {
      win.webContents.setFrameRate(Math.min(240, Math.round(s.fps)));
      win.webContents.on('paint', (_, __, image) => { const { width, height } = image.getSize(); if (width && height) ndi.picture(image.toBitmap(), width, height); });
    } else {
      win.once('ready-to-show', () => { if (win.isDestroyed()) return; if (o.bounds) { this.fill(win, o.bounds); win.setAlwaysOnTop(true, 'screen-saver'); } win.showInactive(); });
    }
    // A drawing process that dies is started again and put straight back on what is live.
    win.webContents.on('render-process-gone', () => { o.ready = false; setTimeout(() => { if (!win.isDestroyed()) win.reload(); }, 200); });
    win.on('closed', () => { if (this.wins.get(id) === o) { this.wins.delete(id); o.ndi?.close(); /* Another output may have the sound now. */ this.send(); this.deps.changed(); } });
    void win.loadFile(this.deps.page, { query: { kind } });
    return true;
  }
  private fill(win: BrowserWindow, t: Rect) {
    const b = win.getBounds();
    if (b.x !== t.x || b.y !== t.y || b.width !== t.width || b.height !== t.height) win.setBounds(t);
  }

  /** The first screen going out that has media plays its sound; without one the operator window does. */
  private get loud(): string | undefined {
    for (const w of this.wins.values()) for (const p of w.parts) if (!p.key) for (const r of p.surface.regions) {
      if (!this.deps.screenOff(r.screenID) && this.deps.view(r.screenID, false)?.layers.some(l => l.media)) return p.surface.id + '|' + r.screenID;
    }
    return undefined;
  }
  get audible() { return !!this.loud; }
  send() {
    const loud = this.loud, sound = this.deps.sound(), t = this.deps.test();
    for (const w of this.wins.values()) {
      if (!w.ready || w.win.isDestroyed()) continue;
      const s0 = w.parts[0].surface, v: WallView = { ...(s0.kind === 'window' ? { shape: (s0.width * (w.parts[0].matte ? 2 : 1)) / s0.height } : {}), sound, frameRate: this.deps.frameRate(), logo: this.deps.logo(), turned: this.deps.turned(), parts: w.parts.map(({ surface: s, at, matte, key }) => {
        const transparent = s.keying !== 'none';
        return {
          id: s.id + (key ? ':key' : ''), at, matte, key, transparent, straight: s.straight && s.keying === 'keyfill', corners: s.corners, tint: s.tint, delay: (s.delay ?? 0) / 1000,
          regions: s.regions.map(r => ({ x: r.x / s.width, y: r.y / s.height, w: r.w / s.width, h: r.h / s.height, view: this.deps.screenOff(r.screenID) ? undefined : this.deps.view(r.screenID, transparent), audible: !key && loud === s.id + '|' + r.screenID, w0: r.w, h0: r.h, name: t.names ? this.deps.view(r.screenID, false)?.name : undefined, test: t.on && (!t.screen || t.screen === r.screenID) ? t : undefined })),
        };
      }) };
      w.win.webContents.send('view', v);
    }
  }
  /** What the room hears, for the NDI feeds that carry it. */
  private mixer = new Mixer(p => { for (const w of this.wins.values()) if (w.ndi && w.parts[0].surface.sound) w.ndi.sound(48000, 2, p); });
  heard(source: string, piece: Float32Array) { this.mixer.add(source, piece); }
  /** An output page has loaded and wants its picture. */
  ready(wc: Electron.WebContents) { for (const w of this.wins.values()) if (w.win.webContents === wc) { w.ready = true; this.send(); } }
  /** The window an output is drawn in. */
  page(id: string) { return [...this.wins.values()].find(w => !w.win.isDestroyed() && w.parts.some(p => p.surface.id === id && !p.key))?.win.webContents; }
  has(wc: Electron.WebContents) { return [...this.wins.values()].some(w => !w.win.isDestroyed() && w.win.webContents === wc); }

  states(): SurfaceState[] { return this.deps.surfaces().map(s => ({ id: s.id, open: [...this.wins.values()].some(w => w.parts.some(p => p.surface.id === s.id)), notes: this.notes.get(s.id) ?? [] })); }
  /** What is sent where, for the log. */
  private record() {
    const on = this.states().filter(x => x.open || x.notes.length).map(x => { const s = this.deps.surfaces().find(y => y.id === x.id)!; return `${s.name} (${s.kind}${s.display && s.kind === 'display' ? ` ${this.called(s.display)}` : ''} ${s.width}x${s.height}, ${s.fps} fps${s.keying === 'none' ? '' : `, ${s.keying}`}${s.delay ? `, ${Math.round(s.delay)} ms late` : ''})${x.open ? '' : ' not open'}${x.notes.length ? `: ${x.notes.join('; ')}` : ''}`; });
    noteChange(`Displays: ${this.displays().map(d => `${d.name} ${d.width}x${d.height} ${d.hz} Hz`).join(', ')}. Outputs: ${on.join(', ') || 'none'}${this.advice.rate ? '. The main display runs at a rate that does not suit them' : ''}`);
  }
  closeAll() { for (const [id, w] of [...this.wins]) this.shut(id, w); }
}

const pixels = (d: Display) => ({ width: Math.round(d.size.width * d.scaleFactor), height: Math.round(d.size.height * d.scaleFactor) });
