import { MAC } from '../core/platform.ts';
import { mayRecord } from './mac.ts';
import { bring, look, onDisk, openFile, openFolder, place, type ProSource } from './pro.ts';
import { app, BrowserWindow, crashReporter, dialog, ipcMain, Menu, screen, session, shell } from 'electron';
import fs from 'node:fs';
import { Afar } from './afar.ts';
import os from 'node:os';
import path from 'node:path';
import * as M from '../core/model.ts';
import { type LiveState, Live } from '../core/live.ts';
import { screenView } from '../core/view.ts';
import { connect, settle, without } from '../core/outs.ts';
import { importFile, IMPORT_EXTENSIONS } from '../core/import.ts';
import type { AppState, CommandName, Commands, Patch, Prefs, Surface } from '../core/api.ts';
import { asWindows, readSetup, shareable, type Setup } from '../core/setup.ts';
import { safeName } from '../core/platform.ts';
import { libraryIn, settingsIn } from './places.ts';
import { LOCK, otherHolder, Store, writeWhole } from './store.ts';
import { nameKey } from '../core/displays.ts';
import { Outputs } from './outputs.ts';
import { TEST_PICTURE, type TestPicture } from '../core/api.ts';
import { frameRate } from '../core/framerate.ts';
import { mixOf } from '../core/mix.ts';
import { mediaIn, unlisted, unused, filesIn, isOutside, moved } from '../core/files.ts';
import { copyLibrary, copyTarget } from './copy.ts';
import { releasePage, Updater } from './updates.ts';
import { registerScheme, serveMedia } from './media.ts';
import { openZip } from './zip.ts';
import { Stills } from './stills.ts';
import { Turner } from './turn.ts';
import { endLog, note, startLog } from './log.ts';
import { called, keep, still, type Kept } from '../core/again.ts';
import { SongWindow } from './songsites.ts';
import { bringPlan, plans, planTypes } from './planning.ts';
import { ndiProblem } from './ndi.ts';
import { Bibles } from './bibles.ts';
import { Feeds } from './feeds.ts';
import { Sync, hubIn } from './sync.ts';
import { sameFolder, SYNC_MARK, wasFor } from './history.ts';
import { swap } from '../core/merge.ts';
import { addRoom, enter, fitting, lookFor, nameOf, openRoom, roomFolder, startFrom, withLibrary, withShared, type Rooms } from './rooms.ts';
import { Plugins, question, type Offer } from './plugins.ts';
import { catalog, status } from '../core/status.ts';
import { Reach } from './reach.ts';
import { AI, folderFor } from './ai/ai.ts';
import { filesFor, seeOutput, seeWindow, useWindow } from './ai/full.ts';
import { wordsOf, WORD_FILES } from './words.ts';
import { secret, secretsSet, setSecret, type SecretName } from './secrets.ts';

interface Settings extends Rooms { outputs?: Record<string, { kind: 'none' | 'window' | 'display'; id: number; name: string; width: number; height: number }>; window?: Electron.Rectangle; maximized?: boolean; /** Another setup's outputs are in test windows, and these are this computer's own. */ trial?: { name: string; reach: boolean; surfaces: Surface[]; screensOff: string[] } }

const TEST = process.env.SCREENS_TEST === '1';
app.setPath('userData', process.env.SCREENS_USERDATA || settingsIn(app.getPath('appData'), fs.existsSync));
registerScheme();
// Crash records are kept on this computer and never sent.
/** The app stopped last time without closing. Set before the rest of this file has run, so it stands up here. */
let fell = false;
const LOGS = path.join(app.getPath('userData'), 'logs');
app.setPath('crashDumps', path.join(LOGS, 'crashes')); crashReporter.start({ uploadToServer: false });
// This has to be said before anything starts, so it is read ahead of the rest.
try { if (JSON.parse(fs.readFileSync(path.join(app.getPath('userData'), 'settings.json'), 'utf8')).prefs?.decode === 'processor') app.commandLine.appendSwitch('disable-accelerated-video-decode'); } catch { /* first launch */ }
if (!app.requestSingleInstanceLock()) app.quit();
else { opened(); void app.whenReady().then(start); }

const settingsFile = () => path.join(app.getPath('userData'), 'settings.json');
const PREFS: Prefs = { videoVolume: 1, musicVolume: 1 };
let settings: Settings = { surfaces: [], screensOff: [], prefs: PREFS };
const feeds = new Feeds();
let store: Store, live: Live, outputs: Outputs, win: BrowserWindow | undefined, bibles: Bibles, reach: Reach, sync: Sync, afar: Afar, ai: AI, stills: Stills, turner: Turner, plugins: Plugins, updater: Updater, updating = false, synced = false, quitting = false, goingTo: string | undefined, test: TestPicture = TEST_PICTURE;

function saveSettings() {
  try { fs.mkdirSync(app.getPath('userData'), { recursive: true }); writeWhole(settingsFile(), JSON.stringify(settings, null, 2)); } catch { /* the choice lasts until the app closes */ }
}
const defaultLibrary = () => libraryIn(app.getPath('documents'), fs.existsSync);

/** The library folder for this launch. One that isn't there (a share offline, a drive unplugged) is asked about, never replaced by an empty one. */
async function chooseAtLaunch(): Promise<string | undefined> {
  if (process.env.CUESCREENS_LIBRARY) return process.env.CUESCREENS_LIBRARY;
  while (settings.library && !fs.existsSync(settings.library)) {
    const { response } = await dialog.showMessageBox({
      type: 'warning', message: "Your library isn't where it was", buttons: ['Try Again', 'Choose Another Folder…', `Use ${defaultLibrary()}`, 'Quit'], cancelId: 3, noLink: true,
      detail: `It's set to ${settings.library}, and that folder can't be reached. It may be on a network share that's offline or a drive that's unplugged.`,
    });
    if (response === 1) { const f = await pickFolder(), r = f && withLibrary(settings, f); if (r) enter(settings, r.id, settings.library); else if (f) settings.library = f; saveSettings(); }
    if (response === 2) { const r = withLibrary(settings, defaultLibrary()); if (r) enter(settings, r.id, settings.library); else delete settings.library; saveSettings(); }
    if (response === 3) return undefined;
  }
  return settings.library ?? defaultLibrary();
}
/** A Mac's file window has no title, only a line above the files. */
const asks = (title: string) => ({ title, message: title });
async function pickFolder() {
  const o: Electron.OpenDialogOptions = { ...asks('Choose the library folder'), properties: ['openDirectory', 'createDirectory'] };
  const r = await (win ? dialog.showOpenDialog(win, o) : dialog.showOpenDialog(o));
  return r.canceled ? undefined : r.filePaths[0];
}

async function start() {
  try { settings = { ...settings, ...JSON.parse(fs.readFileSync(settingsFile(), 'utf8')) }; settings.prefs = { ...PREFS, ...settings.prefs }; } catch { /* first launch */ }
  if (settings.open && !process.env.CUESCREENS_LIBRARY) { enter(settings, settings.open, settings.library ?? defaultLibrary()); saveSettings(); }
  const root = await chooseAtLaunch();
  if (!root) return app.quit();
  let readOnly = false;
  const holder = otherHolder(root);
  if (holder && !TEST) {
    const { response } = await dialog.showMessageBox({
      type: 'warning', message: `This library is open on ${holder}`, buttons: ['Open Without Saving', 'Open Anyway', 'Quit'], cancelId: 2, noLink: true,
      detail: "If both save, one will write over the other's changes.",
    });
    if (response === 2) return app.quit();
    readOnly = response === 0;
  }
  try { store = new Store(root, readOnly); } catch (e) {
    dialog.showErrorBox("The library couldn't be opened", `${root}\n\n${(e as Error).message}`);
    delete settings.library; saveSettings();
    return app.quit();
  }
  store.lock();
  // Before the library was noted beside the shared folder, it was the one this computer opens, unless the library was changed since.
  const before = settings.prefs.sync;
  if (before && !before.library && !process.env.CUESCREENS_LIBRARY) {
    if (wasFor(path.join(app.getPath('userData'), 'sync-base.json'), store.presentations)) settings.prefs.sync = { ...before, library: root };
    else {
      delete settings.prefs.sync;
      if (!TEST) void dialog.showMessageBox({ type: 'info', message: 'Syncing is off for this library', detail: `The shared folder ${before.folder} was used with another library, and the two would have been mixed. If it is this library's, choose it again in Settings, Sync.`, buttons: ['OK'] });
    }
    saveSettings();
  }
  if (!process.env.CUESCREENS_LIBRARY && !settings.room) { openRoom(settings); saveSettings(); }
  if (settings.outputs) {
    // The first version kept one display for each screen.
    for (const [screenID, o] of Object.entries(settings.outputs)) {
      const s = store.show.screens.find(x => x.id === screenID);
      if (!s || o.kind === 'none') continue;
      const width = o.width ?? s.width, height = o.height ?? s.height;
      settings.surfaces.push({ id: M.uuid(), name: s.name, kind: o.kind, on: true, width, height, fps: 60, keying: 'none', regions: [{ screenID, x: 0, y: 0, w: width, h: height }], ...(o.kind === 'display' ? { display: { id: o.id, name: o.name, width, height } } : {}) });
    }
    delete settings.outputs; saveSettings();
  }
  arrange();
  // Nothing else in a window may be asked for: notifications, location and the like.
  const may = (what: string) => ['local-fonts', 'speaker-selection', 'midi', 'media'].includes(what);
  session.defaultSession.setPermissionRequestHandler((_, what, allow, about) => {
    const types = 'mediaTypes' in about ? about.mediaTypes : undefined;
    if (what === 'media') void mayRecord(types?.length ? types : undefined).then(allow, () => allow(false)); else allow(may(what));
  });
  session.defaultSession.setPermissionCheckHandler((_, what) => may(what));
  updater = new Updater(update => push({ update }));
  stills = new Stills(path.join(app.getPath('userData'), 'stills'), find);
  turner = new Turner({ dir: path.join(app.getPath('userData'), 'playable'), page: path.join(__dirname, 'turn.html'), preload: path.join(__dirname, 'preload.cjs'), find, told: turning => { const n = now?.made.length; now = turning; if (turning.made.length !== (n ?? 0)) outputs.send(); push({ turning }); } });
  let now: AppState['turning']; turnings = () => now;
  serveMedia(find, f => turner.copyOf(f), id => stills.file(id));
  setTimeout(lookForTurns, 4000);
  M.useSections(store.show.sections);

  live = new Live({
    get show() { return store.show; }, get presentations() { return store.presentations; },
    setLook: id => store.editShow({ lookID: id }, false),
    setArrangement: (pid, aid) => { const p = store.presentations.find(x => x.id === pid); if (p) store.update({ ...p, arrangementID: aid }, false); },
  });
  outputs = new Outputs({
    names: () => settings.prefs.displayNames ?? {}, preload: path.join(__dirname, 'preload.cjs'), page: path.join(__dirname, 'output.html'), operator: () => (win?.isDestroyed() ? undefined : win),
    surfaces: () => settings.surfaces, screenOff: id => settings.screensOff.includes(id), view: (id, clear) => screenView(store, live.state, id, clear), sound, changed: () => push({}),
    test: () => test, frameRate: () => !!settings.prefs.frameRate, logo: () => store.show.logo?.path, turned: () => turnings()?.made ?? [],
  });
  outputs.on = settings.prefs.outputsAtLaunch !== false;
  if (!settings.prefs.device) { settings.prefs.device = M.uuid(); saveSettings(); }
  bibles = new Bibles({ chosen: () => settings.prefs.onlineBibles ?? [], device: () => settings.prefs.device! });
  reach = new Reach({
    store, live, control: () => settings.prefs.control ?? {}, page: n => fs.readFileSync(path.join(__dirname, `${n}.html`), 'utf8'), changed: () => push({}), say: t => push({ say: t }),
    scripture: ref => bibles.scripture(settings.prefs.bible ?? 'KJV', ref, false),
    midi: (port, bytes) => { if (!settings.prefs.control?.midi?.on || !win || win.isDestroyed()) return false; win.webContents.send('midi', { port, bytes }); return true; },
    plugin: (id, action, values) => plugins.act(id, action, values), quiet: () => !!settings.trial && !settings.trial.reach,
  });
  plugins = new Plugins({
    folder: path.join(app.getPath('userData'), 'plugins'), pages: __dirname, live: () => status(store, live.state, Date.now()), library: () => catalog(store, Date.now()),
    run: words => reach.run(words, 'Plugin'), say: t => push({ say: t }), changed: () => push({ plugins: plugins.list() }),
  });

  // Many changes in one action are sent once.
  let waiting = false;
  live.onChange = () => { keeper.changed(); if (waiting) return; waiting = true; setImmediate(() => { waiting = false; outputs.send(); plugins.live(); push({ live: live.state }); }); };
  store.onChange = c => {
    clearTimeout(later); later = setTimeout(lookForTurns, 3000);
    if ('presentation' in c) { if (c.old) live.presentationChanged(c.old, c.presentation); push({ presentation: c.presentation }); }
    else if ('all' in c) push({ presentations: store.presentations });
    else if ('deleted' in c) { if (live.state.focus?.presentationID === c.deleted) live.setFocus(undefined); push({ deleted: c.deleted }); }
    else {
      M.useSections(c.show.sections);
      if (c.old.playlists !== c.show.playlists) live.playlistsChanged(c.old.playlists, c.show.playlists);
      if (c.old.media !== c.show.media) live.mediaEdited(c.show.media);
      if (c.old.screens !== c.show.screens && !arranging) { arrange(); outputs.sync(); }
      push({ show: c.show });
    }
    if (!stepping) outputs.send();
    ai?.libraryChanged();
  };
  store.onProblem = () => push({});
  setInterval(() => live.tick(), 200);
  for (const e of ['display-added', 'display-removed', 'display-metrics-changed'] as const) screen.on(e as 'display-added', () => setTimeout(() => { outputs.sync(); push({}); }, 300));

  sync = new Sync({
    store: () => store, hub: () => shared()?.folder, auto: () => !!shared()?.auto, changed: () => push({}),
    busy: () => showing(),
    done: at => { if (settings.prefs.sync) { settings.prefs = { ...settings.prefs, sync: { ...settings.prefs.sync, at } }; saveSettings(); } },
    rename: ids => { live.setFocus(undefined); settings.surfaces = swap(settings.surfaces, ids); settings.screensOff = swap(settings.screensOff, ids); saveSettings(); },
  });
  afar = new Afar({
    hub: () => (shared()?.outputs && !store.readOnly ? shared()!.folder : undefined), device: () => settings.prefs.device ?? '', name: os.hostname(), busy: () => showing(),
    now: () => ({ surfaces: settings.surfaces, screens: store.show.screens, displays: outputs.displays(), states: outputs.states() }),
    use: (surfaces, screens, from) => {
      note('Outputs changed from the web page'); setSurfaces(surfaces); const by = new Map(screens.map(x => [x.id, x]));
      store.editShow({ screens: store.show.screens.map(x => { const w = by.get(x.id); return w ? { ...x, role: w.role ?? x.role, mediaFit: w.mediaFit, stageLayoutID: w.stageLayoutID } : x; }) }, false);
      push({ say: `${from} changed this computer's outputs from the web page.` }); if (shared()?.auto) void sync.run();
    },
  });
  // Another place's outputs, opened here to look at, aren't this computer's.
  setInterval(() => { if (!settings.trial) void afar.look(); }, 5000);
  ai = new AI({
    store, live, prefs: () => settings.prefs.ai ?? {}, secret, folder: folderFor(app.getPath('userData')), version: app.getVersion(), bin: f => shell.trashItem(f), changed: s => push({ ai: s }),
    scripture: (id, ref) => bibles.scripture(id ?? settings.prefs.bible ?? 'KJV', ref, false), bibles: () => bibles.list(), full: (stop, within) => ({
      state: () => commands.state() as AppState, commands: Object.keys(commands), types: () => fs.readFileSync(path.join(__dirname, 'types.txt'), 'utf8'),
      // What a command changes in the library is one step to undo, with the rest of the answer.
      command: (name, args) => within(() => (commands[name as CommandName] as (...a: unknown[]) => unknown)(...args)),
      see: id => (id ? seeOutput(outputs.page(id)) : seeWindow(win!)), use: steps => useWindow(win!, steps, stop()),
      files: filesFor({ settings: app.getPath('userData'), library: () => store.root, media: () => store.mediaDir, trash: f => shell.trashItem(f), stop }),
    }),
  });
  keeper.start(fell);
  const learned = outputs.learned(settings.surfaces); if (learned) { settings.surfaces = learned; saveSettings(); }
  handleCommands();
  openOperator();
  reach.server.apply();
  // A room that was just joined has nothing in it until then.
  if (shared()?.auto && !shared()!.at) void sync.run();
}

/** Keeps what is live in a file, and offers it again after the app went down. An hour later the service is over. */
const keeper = (() => {
  const file = () => path.join(app.getPath('userData'), 'live.json'), gone = () => { try { fs.rmSync(file(), { force: true }); } catch { /* it is written over */ } };
  let t: ReturnType<typeof setTimeout> | undefined, offer: { s: Partial<LiveState>; what: string; at: number } | undefined, closed = false;
  const write = () => { t = undefined; if (closed) return; const k = keep(live.state, store.root, Date.now()); if (k) fs.writeFile(file(), JSON.stringify(k), () => { if (closed) gone(); }); else if (!offer) gone(); };
  return {
    start(fell: boolean) {
      if (!fell) return gone();
      try {
        const k = JSON.parse(fs.readFileSync(file(), 'utf8')) as Kept, s = sameFolder(k.library, store.root) && Date.now() - k.at < 3600_000 ? still(k, store) : undefined;
        if (s) offer = { s, what: called(s, store), at: k.at };
      } catch { /* nothing was live, or the file broke off */ }
      if (!offer) gone();
    },
    changed() { if (offer && keep(live.state, '', 0)) { offer = undefined; push({}); } t ??= setTimeout(write, 300); },
    answer(yes: boolean) { const o = offer; offer = undefined; if (yes && o) { note('Put back what was live'); live.resume(o.s); } else gone(); push({}); },
    offer: () => offer && { what: offer.what, at: offer.at },
    close() { closed = true; clearTimeout(t); gone(); },
  };
})();

/** Something is on this computer's outputs, or heard from it. */
const showing = () => { const l = live.state; return outputs.states().some(o => o.open) && !!(l.slide || l.media || l.announcement || l.audio); };

/** The shared folder, if it was chosen for the library that is open. Syncing any other would mix the two. */
const shared = () => { const y = settings.prefs.sync; return y?.library && sameFolder(y.library, store.root) ? y : undefined; };

/** An undo or redo, which can change several presentations. The screens see only how it ends. */
let stepping = false;
function through(f: () => void) { stepping = true; try { live.through(f); } finally { stepping = false; } outputs.send(); }

/** Keeps the library's screens matching what this computer sends out. */
let arranging = false;
function arrange() {
  if (arranging) return;
  const was = store.show, r = settle(was, settings.surfaces), changed = JSON.stringify(r.screens) !== JSON.stringify(was.screens) || r.copies.length > 0;
  if (JSON.stringify(r.surfaces) !== JSON.stringify(settings.surfaces)) { settings.surfaces = r.surfaces; saveSettings(); }
  const links = connect({ ...was, screens: r.screens });
  if (!changed && !links) return;
  arranging = true;
  try {
    // Words kept to a screen that is now two show on both.
    if (r.copies.length) for (const p of store.presentations) {
      const more = (e: M.SlideElement) => ({ ...e, screenIDs: [...new Set([...e.screenIDs!, ...r.copies.filter(([a]) => e.screenIDs!.includes(a)).map(([, b]) => b)])] });
      if (p.groups.some(g => g.slides.some(s => s.elements.some(e => e.screenIDs?.some(id => r.copies.some(([a]) => a === id)))))) store.update({ ...p, groups: p.groups.map(g => ({ ...g, slides: g.slides.map(s => ({ ...s, elements: s.elements.map(e => (e.screenIDs?.length ? more(e) : e)) })) })) }, false);
    }
    store.editShow({ screens: r.screens, ...(links ? { stageLayouts: links } : {}), ...(r.copies.length ? { looks: r.looks } : {}) }, false);
  } finally { arranging = false; }
}

const sound = () => ({ video: settings.prefs.videoVolume, music: settings.prefs.musicVolume, device: settings.prefs.soundDevice, mix: mixOf(settings.prefs, settings.surfaces, outputs.on, 'video') });

function push(p: Patch) {
  if (!win || win.isDestroyed()) return;
  win.webContents.send('patch', { ...p, ...around() } satisfies Patch);
}
const around = () => ({
  displays: outputs.displays(), surfaces: settings.surfaces, surfaceStates: outputs.states(), advice: outputs.advice, screensOff: settings.screensOff, outputsOn: outputs.on, audible: outputs.audible, ndi: settings.surfaces.some(s => s.kind === 'ndi') ? ndiProblem() : '', prefs: shared() ? settings.prefs : { ...settings.prefs, sync: undefined }, test, control: reach.server.state(), sync: sync?.state ?? { doing: '', notes: [] }, keys: secretsSet(), heard: reach.heard, canUndo: store.canUndo, canRedo: store.canRedo,
  again: keeper.offer(), trial: settings.trial && { name: settings.trial.name, reach: settings.trial.reach }, rooms: rooms(), library: { path: store.root, readOnly: store.readOnly, problems: store.problems, unsaved: store.unsaved },
});

/** The rooms to choose from. A library given from outside belongs to none of them. */
function rooms() {
  if (process.env.CUESCREENS_LIBRARY) return { now: '', list: [] };
  const now = openRoom(settings);
  return { now: now.id, list: settings.rooms!.map(r => ({ id: r.id, name: r.name, library: r === now ? store.root : r.kept!.library, shared: (r === now ? shared() : r.kept!.prefs.sync)?.folder })) };
}
function change(f: () => void) { if (process.env.CUESCREENS_LIBRARY) throw new Error('This library was opened on its own, without rooms.'); f(); saveSettings(); push({}); }
/** Opens another room by starting again. This one is synced and closed first, with its own shared folder, and the change is made at the next start. */
let setupFile: Setup | undefined;
const setupNow = (): Setup => ({ stagehandSetup: 1, name: rooms().list.find(r => r.id === settings.room)?.name ?? 'Stagehand', saved: new Date().toISOString(), surfaces: settings.trial?.surfaces ?? settings.surfaces, screensOff: settings.trial?.screensOff ?? settings.screensOff, prefs: shareable(settings.prefs), plugins: plugins.list().map(p => ({ id: p.id, name: p.name, values: p.values })) });
/** The outputs are this computer's alone, so the library keeps its screens and looks as they are. */
function putOutputs(surfaces: Surface[], screensOff: string[]) { settings.surfaces = surfaces; settings.screensOff = screensOff; saveSettings(); arrange(); outputs.sync(); push({}); }
function setSurfaces(s: Surface[]) {
  const ids = (l: Surface[]) => l.flatMap(o => o.regions.map(r => r.screenID)), now = new Set(ids(s)), gone = ids(settings.surfaces).filter(id => !now.has(id));
  settings.surfaces = s; saveSettings();
  // Closing one of another place's test windows takes nothing out of the library.
  if (gone.length && !settings.trial) { arranging = true; try { store.editShow(without(store.show, gone), false); } finally { arranging = false; } }
  arrange(); outputs.sync(); push({});
}
function endTrial() { const t = settings.trial; if (!t) return; delete settings.trial; putOutputs(t.surfaces, t.screensOff); }
function goTo(id: string) { if (id === settings.room || !settings.rooms?.some(r => r.id === id && r.kept)) return; endTrial(); goingTo = id; win?.close(); }

function openOperator() {
  const area = screen.getPrimaryDisplay().workAreaSize, b = settings.window;
  const seen = b && screen.getAllDisplays().some(d => b.x + 80 < d.bounds.x + d.bounds.width && b.x + b.width > d.bounds.x + 80 && b.y + 40 < d.bounds.y + d.bounds.height && b.y >= d.bounds.y - 10);
  win = new BrowserWindow({
    ...(seen ? b : { width: Math.min(1500, area.width), height: Math.min(920, area.height) }), minWidth: 1000, minHeight: 620, title: 'Stagehand', backgroundColor: '#14171b', show: false,
    icon: path.join(__dirname, 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), backgroundThrottling: false, contextIsolation: true, nodeIntegration: false, sandbox: true, autoplayPolicy: 'no-user-gesture-required' },
  });
  menu();
  const w = win;
  w.once('ready-to-show', () => { if (settings.maximized) w.maximize(); w.show(); outputs.sync(); push({}); plugins.start(); carryLights(); lookForUpdate(); });
  w.on('moved', () => { outputs.sync(); push({}); });
  w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  w.webContents.on('will-navigate', e => e.preventDefault());
  w.webContents.on('render-process-gone', () => { if (!quitting) setTimeout(() => { if (!w.isDestroyed()) w.reload(); }, 200); });
  w.on('close', e => {
    // Closing this window takes the screens down, so it is asked when they are up.
    if (!quitting && !TEST && outputs.states().some(o => o.open)) {
      const r = dialog.showMessageBoxSync(w, { type: 'question', message: goingTo ? `Open ${settings.rooms?.find(r => r.id === goingTo)?.name}?` : updating ? 'Update Stagehand now?' : 'Close Stagehand?', detail: goingTo || updating ? 'The screens will go dark while Stagehand starts again.' : 'The screens will go dark.', buttons: [goingTo ? 'Open' : updating ? 'Update' : 'Close', 'Cancel'], defaultId: 1, cancelId: 1, noLink: true });
      if (r === 1) { goingTo = undefined; updating = false; return e.preventDefault(); }
    }
    settings.window = w.getNormalBounds(); settings.maximized = w.isMaximized(); saveSettings();
    store.saveNow();
    if (store.unsaved && !store.readOnly && !TEST) {
      const r = dialog.showMessageBoxSync(w, { type: 'warning', message: "Some changes couldn't be saved", detail: `${store.problems.at(-1) ?? ''}\n\nClosing now loses them.`, buttons: ['Keep Open', 'Close Anyway'], defaultId: 0, cancelId: 0, noLink: true });
      if (r === 0) { goingTo = undefined; updating = false; return e.preventDefault(); }
    }
    // The day's last changes go out before it closes, if the shared folder answers.
    if (!synced && sync.owing) {
      e.preventDefault(); w.hide(); outputs.closeAll();
      void Promise.race([sync.run().catch(() => {}), new Promise(r => setTimeout(r, 45_000))]).then(() => { synced = true; if (!w.isDestroyed()) w.close(); });
      return;
    }
    quitting = true;
  });
  w.on('closed', () => { if (goingTo) { settings.open = goingTo; saveSettings(); if (updater.state?.closing) updating = true; else app.relaunch(); } win = undefined; outputs.closeAll(); plugins.close(); app.quit(); });
  void w.loadFile(path.join(__dirname, 'operator.html'));
}
/** How the last update went, then one look for the next. */
function lookForUpdate() {
  const r = updater.last(); if (r) setTimeout(() => push({ say: r.why ? `Version ${r.version} couldn't be put in, so this is still ${app.getVersion()}. ${r.why}` : `Stagehand is now version ${app.getVersion()}.` }), 1500);
  if (settings.prefs.checkUpdates !== false && (!TEST || process.env.SCREENS_UPDATES_API)) setTimeout(() => void updater.check(!!settings.prefs.testVersions), 4000);
}
app.on('second-instance', () => { if (win?.isMinimized()) win.restore(); win?.focus(); });
app.on('window-all-closed', () => app.quit());
// Quitting closes every window at once, the screens first on a Mac. This one is asked before any of them.
function opened() {
  fell = startLog(LOGS);
  note(`${fell ? 'The app stopped last time without closing. ' : ''}Opened: Stagehand ${app.getVersion()}, ${process.platform} ${os.release()} ${process.arch}, ${os.cpus()[0]?.model}, ${Math.round(os.totalmem() / 2 ** 30)} GB`);
  process.on('uncaughtExceptionMonitor', e => note(`Error: ${e.stack ?? e}`)); process.on('unhandledRejection', e => note(`Error, not waited for: ${(e as Error)?.stack ?? e}`));
  app.on('render-process-gone', (_, c, d) => note(`A window stopped: ${path.basename(c.getURL().split('?')[0])}, ${d.reason} ${d.exitCode}`));
  app.on('child-process-gone', (_, d) => note(`A helper stopped: ${d.type} ${d.name ?? ''}, ${d.reason} ${d.exitCode}`));
  void app.whenReady().then(() => app.getGPUInfo('basic')).then(g => note(`Graphics: ${JSON.stringify((g as { gpuDevice?: unknown }).gpuDevice)}`), () => {});
}
app.on('before-quit', e => { if (!quitting && win && !win.isDestroyed() && outputs?.states().some(o => o.open)) { e.preventDefault(); win.close(); } });
app.on('will-quit', () => { ai?.close(); turner?.close(); feeds.close(); reach?.server.stop(); store?.close(); keeper.close(); if (updating || updater?.state?.closing) updater.leave(updating); endLog(); });

function menu() {
  const send = (what: string) => () => win?.webContents.send('patch', { menu: what });
  const set: Electron.MenuItemConstructorOptions = { label: 'Settings…', accelerator: 'CmdOrCtrl+,', click: send('settings') }, gap: Electron.MenuItemConstructorOptions = { type: 'separator' };
  const bar = Menu.buildFromTemplate([
    // A Mac has the app's own menu first, and one for its windows last.
    ...(MAC ? [{ label: app.name, submenu: [{ role: 'about' }, gap, set, gap, { role: 'services' }, gap, { role: 'hide' }, { role: 'hideOthers' }, { role: 'unhide' }, gap, { role: 'quit' }] } as Electron.MenuItemConstructorOptions] : []),
    { label: '&File', submenu: [
      { label: 'New Song…', accelerator: 'CmdOrCtrl+N', click: send('new') }, { label: 'Import Songs…', accelerator: 'CmdOrCtrl+I', click: send('import') }, { label: 'Import from ProPresenter…', click: send('pro') }, { label: 'Add Scripture…', accelerator: 'CmdOrCtrl+B', click: send('bible') },
      { type: 'separator' }, { label: 'AI…', click: send('ai') }, ...(MAC ? [] : [set]), { label: 'Rooms…', click: send('rooms') }, { label: 'Change Library Folder…', click: () => void chooseLibrary() }, { label: 'Show Library Folder', click: () => void shell.openPath(store.root) },
      ...(MAC ? [] : [gap, { role: 'quit', label: 'Exit' } as Electron.MenuItemConstructorOptions])] },
    { label: '&Edit', submenu: [
      // In a text box these undo typing; elsewhere they undo changes to the library. The window decides.
      { label: 'Undo', accelerator: 'CmdOrCtrl+Z', registerAccelerator: false, click: send('undo') }, { label: 'Redo', accelerator: MAC ? 'Shift+Cmd+Z' : 'Ctrl+Y', registerAccelerator: false, click: send('redo') },
      { type: 'separator' }, { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' }] },
    { label: '&Outputs', submenu: [{ label: 'Set Up Outputs…', click: send('screens') }, { label: 'Looks and Layers…', click: send('looks') }, { label: 'Stage Layouts…', click: send('stage') }, { label: 'Turn Outputs On or Off', accelerator: 'CmdOrCtrl+Shift+O', click: () => { outputs.on = !outputs.on; outputs.sync(); push({}); } }] },
    { label: '&View', submenu: [{ role: 'zoomIn' }, { role: 'zoomOut' }, { role: 'resetZoom' }, { type: 'separator' }, { role: 'toggleDevTools' }] },
    ...(MAC ? [{ role: 'window', submenu: [{ role: 'minimize' }, { role: 'zoom' }, gap, { role: 'front' }] } as Electron.MenuItemConstructorOptions] : []),
  ]);
  // Opening one of these, or taking hold of the title bar, closes whatever menu is open in the window.
  for (const i of bar.items) i.submenu?.on('menu-will-show', send('close'));
  Menu.setApplicationMenu(bar);
  if (process.platform === 'win32') for (const m of [0x00a1, 0x00a4]) win?.hookWindowMessage(m, send('close'));
  win?.on('will-move', send('close'));
}

/** A room for a library that is already somewhere. */
const roomOf = (library: string) => { const surfaces = fitting(settings.surfaces, library), ids = new Set(surfaces.flatMap(o => o.regions.map(r => r.screenID))); return addRoom(settings, nameOf(library) ?? 'Room', { library, surfaces: structuredClone(surfaces), screensOff: settings.screensOff.filter(id => ids.has(id)) }).id; };
async function chooseLibrary() {
  if (process.env.CUESCREENS_LIBRARY) return;
  const f = await pickFolder();
  if (!f || sameFolder(f, store.root)) return;
  const r = withLibrary(settings, f); if (r) return goTo(r.id);
  const has = fs.existsSync(path.join(f, 'show.json')) || fs.existsSync(path.join(f, 'Presentations')), empty = !fs.readdirSync(f).some(x => !x.startsWith('.'));
  const target = has || empty ? f : path.join(f, 'Stagehand');
  const { response } = await dialog.showMessageBox(win!, {
    type: 'question', message: has ? 'Open this library?' : 'Start a new library here?', detail: `${target}\n\nStagehand will restart. It opens as a room of its own. ${openRoom(settings).name} stays as it is, with its library${shared() ? ', shared folder' : ''} and outputs, and you can go back to it from the room's name at the top.`, buttons: ['Restart', 'Cancel'], cancelId: 1, noLink: true,
  });
  if (response) return;
  if (!fs.existsSync(target)) fs.mkdirSync(target, { recursive: true });
  const at = roomOf(target); saveSettings(); goTo(at);
}

/** Where a presentation's media may be on this computer: as written, beside its ProPresenter library, or in this user's folders. */
function findMedia(from: string) {
  return ({ absolute, relative }: { absolute?: string; relative?: string }) => {
    const tries: string[] = [];
    if (absolute) {
      let p = absolute;
      try { p = decodeURIComponent(absolute.replace(/^file:\/{2,3}(?=[A-Za-z]:|\/)/i, '')); } catch { /* as written */ }
      tries.push(p);
    }
    if (relative) {
      for (let d = path.dirname(from); d !== path.dirname(d); d = path.dirname(d)) if (path.basename(d) === 'Libraries') { tries.push(path.join(path.dirname(d), relative)); break; }
      for (const base of ['documents', 'home', 'videos', 'pictures', 'desktop', 'downloads'] as const) tries.push(path.join(app.getPath(base), relative));
      tries.push(path.join(app.getPath('documents'), 'ProPresenter', relative));
    }
    return tries.find(t => { try { return fs.statSync(t).isFile(); } catch { return false; } });
  };
}

/** Files in the extra folders to look in, by name. Read once for each choice of folders, and never so that the screens wait for it. */
let extra: { of: string; files: Promise<Map<string, string>> } | undefined;
async function namesIn(folders: string[]) {
  const files = new Map<string, string>();
  for (const root of folders) {
    let level = [root];
    while (level.length && files.size < 100_000) {
      const next: string[] = [];
      for (let i = 0; i < level.length; i += 16) for (const [dir, list] of await Promise.all(level.slice(i, i + 16).map(async d => [d, await fs.promises.readdir(d, { withFileTypes: true }).catch(() => [] as fs.Dirent[])] as const)))
        for (const e of list) { const f = path.join(dir, e.name); if (e.isDirectory()) next.push(f); else if (M.kindOfFile(e.name) && !hidden(e.name) && !files.has(key(e.name))) files.set(key(e.name), f); }
      level = next;
    }
  }
  return files;
}
async function find(p: string): Promise<string | undefined> {
  const here = await store.resolveMedia(p), folders = settings.prefs.searchFolders ?? [];
  if (here || !folders.length) return here;
  const of = folders.join('|');
  if (extra?.of !== of) extra = { of, files: namesIn(folders) };
  const hit = (await extra.files).get(key(p.split(/[\\/]/).pop()!));
  return hit && (await fs.promises.access(hit).then(() => hit, () => undefined));
}
/** What `f` gives for each, a few at a time. */
async function each<T, R>(l: T[], f: (x: T) => Promise<R>, n = 16) { const out: R[] = []; for (let i = 0; i < l.length; i += n) out.push(...(await Promise.all(l.slice(i, i + n).map(f)))); return out; }
/** Files that something here uses and that aren't in the library's Media folder. */
async function far() {
  const l = filesIn(everything()).filter(p => isOutside(store.mediaDir, p)), at = await each(l, find);
  return l.flatMap((p, i) => (at[i] && isOutside(store.mediaDir, at[i]!) ? [{ p, file: at[i]! }] : []));
}
/** A Mac leaves a hidden twin (._name) beside each file it puts on a share or a drive that isn't its own kind. */
const hidden = (f: string) => path.basename(f).startsWith('.');
const key = (name: string) => name.normalize('NFC').toLowerCase();
let later: NodeJS.Timeout | undefined, turnings: () => AppState['turning'] = () => undefined;
const lookForTurns = () => { if (!quitting) turner.look(filesIn(everything())); };
const everything = () => [store.show, store.presentations];
function spare() {
  // A song that couldn't be read may use anything, so nothing is called unused until it can be.
  if (store.readOnly) throw new Error("This library was opened without saving, so it can't be cleaned up here.");
  if (store.problems.length) throw new Error("Part of the library couldn't be read, so it isn't safe to clean up.");
  let all: string[] = [];
  try { all = (fs.readdirSync(store.mediaDir, { recursive: true }) as string[]).filter(f => M.kindOfFile(f) && !hidden(f) && fs.statSync(path.join(store.mediaDir, f)).isFile()); } catch { /* no media yet */ }
  return unused(all, everything());
}

/** New media with the settings chosen for it. */
function started(m: M.MediaRef): M.MediaRef {
  const v = m.kind === 'video' ? settings.prefs.newVideo : undefined, fit = v?.fit ?? (m.kind === 'image' ? settings.prefs.newImage?.fit : undefined);
  const adjust = { ...(fit && fit !== 'fill' ? { scaling: fit } : {}), ...(v?.end ? { end: v.end } : {}) };
  return { ...m, ...(v?.end ? { loop: v.end === 'loop' } : {}), ...(v?.muted ? { muted: true } : {}), ...(Object.keys(adjust).length ? { adjust } : {}) };
}

let pro: ProSource | undefined;
function addPaths(paths: string[]) {
  const added: string[] = [], failed: string[] = [], media: M.MediaRef[] = [], files: string[] = [];
  for (const p of paths) {
    try {
      if (fs.statSync(p).isDirectory()) files.push(...(fs.readdirSync(p, { recursive: true }) as string[]).filter(f => /\.(pro|pro6)$/i.test(f) && !hidden(f)).map(f => path.join(p, f))); else files.push(p);
    } catch (e) { failed.push(`${path.basename(p)}: ${(e as Error).message}`); }
  }
  for (const f of files) {
    try {
      if (M.kindOfFile(f)) { const m = started(M.mediaFromFile(store.addMedia(f))!); media.push(m); continue; }
      if (fs.statSync(f).size > 50_000_000) throw new Error('is too large to be a song');
      const p = importFile(path.basename(f), fs.readFileSync(f), path.basename(path.dirname(f)), findMedia(f));
      // A file from a ProPresenter library folder keeps that folder.
      if (settings.prefs.importFolder) p.folder = settings.prefs.importFolder;
      if (settings.prefs.keepFolders !== false && path.basename(path.dirname(path.dirname(f))) === 'Libraries') p.folder = path.basename(path.dirname(f));
      if (!p.groups.some(g => g.slides.length)) throw new Error('has no slides in it');
      // The same file again makes a second copy rather than writing over edits.
      if (store.presentations.some(x => x.id === p.id)) p.id = M.uuid();
      store.update(p);
      added.push(p.id);
    } catch (e) { failed.push(`${path.basename(f)}: ${(e as Error).message}`); }
  }
  const folders = [...new Set(added.map(id => store.presentations.find(x => x.id === id)?.folder).filter((f): f is string => !!f && !(store.show.folders ?? []).includes(f)))];
  if (folders.length) store.editShow({ folders: [...(store.show.folders ?? []), ...folders] });
  const fresh = media.filter(m => !store.show.media.some(x => x.path === m.path));
  if (fresh.length) store.editShow({ media: [...store.show.media, ...fresh] });
  return { added, failed, media };
}

/** What was downloaded in the song window. A bundle or a zip can hold several songs, and their media. */
async function takeSong(file: string): Promise<string> {
  if (store.readOnly) throw new Error('this library was opened without saving');
  const before = new Set(store.presentations.map(p => p.id)), failed: string[] = [];
  if (/\.(zip|probundle)$/i.test(file)) {
    const zip = openZip(file), dir = path.dirname(file), inside = zip.entries.filter(e => !hidden(e.name) && !e.name.startsWith('__MACOSX/'));
    const pro = inside.some(e => /\.pro$/i.test(e.name)), rest = inside.filter(e => /\.(pro6|txt|cho|chordpro|chopro|crd|xml|probundle)$/i.test(e.name) && e.size < 200_000_000).slice(0, 200);
    try {
      if (!pro && !rest.length) throw new Error('there is no song in it that can be read');
      for (const [i, e] of rest.entries()) { const d = path.join(dir, String(i)), to = path.join(d, path.posix.basename(e.name).replace(/[<>:"|?*\\]/g, '-')); fs.mkdirSync(d); await e.writeTo(to); if (/\.probundle$/i.test(to)) await fromBundle(to); else failed.push(...addPaths([to]).failed); }
    } finally { zip.close(); }
    if (pro) await fromBundle(file);
  } else failed.push(...addPaths([file]).failed);
  const added = store.presentations.filter(p => !before.has(p.id));
  if (!added.length) throw new Error(failed[0] ?? 'it is in the library already');
  push({ arrived: { added: added.map(p => p.id), failed } });
  return `Added ${added.slice(0, 3).map(p => p.name).join(', ')}${added.length > 3 ? ` and ${added.length - 3} more` : ''} to the library.`;
}
async function fromBundle(file: string) { const s = await openFile(file); try { await bring(s, ['presentations'], true, store, () => {}); } finally { s.close(); } }
/** Lighting was part of the app before it was a plugin. A computer that used it gets the plugin, with its address. */
function carryLights(over = false) {
  const c = settings.prefs.control, o = c?.onyx; if (!o?.host || o.carried) return;
  try { plugins.carry('onyx', { host: o.host, port: o.port || 2323 }, over); settings.prefs = { ...settings.prefs, control: { ...c, onyx: { ...o, carried: true } } }; saveSettings(); note('Onyx is a plugin now, with the address it had'); push({}); }
  catch (e) { note(`The Onyx plugin couldn't be added: ${(e as Error).message}`); push({ say: `The Onyx plugin couldn't be added, so the lights won't answer: ${(e as Error).message}` }); }
}
/** Adds a plugin once the person has read what it may do and agreed. */
async function addPlugin(o: Offer, listed: boolean, folder = false) {
  try {
    const q = question(o, listed);
    if (q && (await dialog.showMessageBox(win!, { type: 'question', message: q.message, detail: q.detail, buttons: [q.button, 'Cancel'], defaultId: 1, cancelId: 1, noLink: true })).response) return undefined;
    plugins.take(o, folder); return o.spec.name;
  } finally { o.done(); }
}
const songWindow = new SongWindow(takeSong);

type Table = { [K in CommandName]: (...a: Parameters<Commands[K]>) => ReturnType<Commands[K]> | Promise<ReturnType<Commands[K]>> };
let commands: Table;
function handleCommands() {
  const mine = (wc: Electron.WebContents) => wc === win?.webContents;
  const c: Table = {
    state: () => ({ show: store.show, presentations: store.presentations, live: live.state, version: app.getVersion(), ai: ai.state, turning: turnings(), plugins: plugins.list(), update: updater.state, ...around() }) as AppState,
    perform: a => live.perform(a),
    focus: f => live.setFocus(f),
    update: p => { store.update(p); live.edited(p.id); },
    moveSlides: (changed, moves) => store.within('slides:' + Date.now(), () => changed.forEach((p, i) => { store.update(p); live.edited(p.id); if (!i) live.slidesMoved(moves); })),
    remove: id => store.delete(id, f => shell.trashItem(f)),
    editShow: patch => store.editShow(patch),
    undo: () => through(() => store.undo()), redo: () => through(() => store.redo()),
    playback: x => live.playback(x),
    mediaLength: (p, n) => live.mediaLength(p, n), musicClock: x => live.musicClock(x), pauseAudio: audioPaused => live.pauseAudio(audioPaused),
    setSurfaces, placeAsk: () => { throw new Error('That is for the web page.'); }, placeStop: () => {},
    setScreenOn: (id, on) => { settings.screensOff = [...settings.screensOff.filter(x => x !== id), ...(on ? [] : [id])]; saveSettings(); outputs.sync(); push({}); },
    nameDisplay: (id, name) => {
      const d = outputs.displays().find(x => x.id === id), { [d ? nameKey(d) : '']: _, ...rest } = settings.prefs.displayNames ?? {}; if (!d) return;
      settings.prefs = { ...settings.prefs, displayNames: name.trim() ? { ...rest, [nameKey(d)]: name.trim() } : rest }; saveSettings(); outputs.sync(); push({});
    },
    showDisplayNames: () => outputs.showNames(), putBack: yes => keeper.answer(!!yes),
    displaySettings: () => void shell.openExternal(MAC ? 'x-apple.systempreferences:com.apple.Displays-Settings.extension' : 'ms-settings:display-advanced'),
    setPrefs: p => { settings.prefs = { ...settings.prefs, ...p }; saveSettings(); outputs.send(); if (p.control) reach.server.apply(); push({}); },
    setupSave: async () => {
      const now = setupNow(), r = await dialog.showSaveDialog(win!, { ...asks("Save this computer's setup"), defaultPath: path.join(app.getPath('documents'), `${safeName(`Stagehand setup, ${now.name}, ${new Date().toLocaleDateString('en-CA')}`)}.json`), filters: [{ name: 'Stagehand setup', extensions: ['json'] }] });
      if (r.canceled || !r.filePath) return undefined; writeWhole(r.filePath, JSON.stringify(now, null, 2)); return path.basename(r.filePath);
    },
    setupOpen: async () => {
      const r = await dialog.showOpenDialog(win!, { ...asks('Choose a setup'), properties: ['openFile'], filters: [{ name: 'Stagehand setup', extensions: ['json'] }] }); if (r.canceled) return undefined;
      if (fs.statSync(r.filePaths[0]).size > 20e6) throw new Error("That file isn't a Stagehand setup.");
      const f = setupFile = readSetup(fs.readFileSync(r.filePaths[0], 'utf8'), path.parse(r.filePaths[0]).name), has = new Set(store.show.screens.map(x => x.id)), mine = new Set(plugins.list().map(p => p.id));
      return { name: f.name, saved: f.saved, outputs: f.surfaces.map(o => o.name), here: !!f.prefs.device && f.prefs.device === settings.prefs.device, unknown: f.surfaces.flatMap(o => o.regions.filter(x => !has.has(x.screenID)).map(x => x.name ?? o.name)), plugins: f.plugins.filter(p => mine.has(p.id)).map(p => p.name) };
    },
    setupUse: how => {
      const f = setupFile, has = new Set(store.show.screens.map(x => x.id)); if (!f || settings.trial) throw new Error('Choose a setup first.');
      if (f.surfaces.some(o => o.regions.some(x => !has.has(x.screenID)))) throw new Error("This library doesn't have those outputs.");
      // Names follow the library, so bringing an old file in renames nothing there.
      const named = (l: Surface[]) => l.map(o => { const regions = o.regions.map(x => ({ ...x, name: store.show.screens.find(y => y.id === x.screenID)!.name })); return { ...o, regions, name: regions.length === 1 ? regions[0].name : o.name }; });
      if (how === 'windows') { settings.trial = { name: f.name, reach: false, surfaces: settings.surfaces, screensOff: settings.screensOff }; putOutputs(named(asWindows(f.surfaces)), f.screensOff); outputs.on = true; outputs.sync(); push({}); setupFile = undefined; return `${f.name} is open in test windows.`; }
      const kept = path.join(app.getPath('userData'), `setup before ${new Date().toISOString().replace(/[:.]/g, '-')}.json`); writeWhole(kept, JSON.stringify(setupNow(), null, 2));
      const { device: _, ...prefs } = f.prefs; settings.prefs = { ...settings.prefs, ...prefs }; putOutputs(named(f.surfaces), f.screensOff); reach.server.apply(); carryLights(true);
      for (const p of f.plugins) if (plugins.list().some(x => x.id === p.id)) plugins.setValues(p.id, p.values);
      setupFile = undefined; return `This computer has the setup of ${f.name}. What it had is in ${kept}.`;
    },
    setupEnd: () => endTrial(), setupReach: on => { if (settings.trial) { settings.trial.reach = !!on; saveSettings(); push({}); } },
    backups: () => store.backups(), backupNow: () => store.backupNow(),
    restore: name => { store.restoreBackup(name); outputs.sync(); },
    showFile: async p => { const f = await find(p); if (f) shell.showItemInFolder(f); },
    setTest: t => { test = t; outputs.send(); push({}); },
    checkUpdates: () => updater.check(!!settings.prefs.testVersions),
    updateGet: () => { void updater.get(); }, updateCancel: () => updater.cancel(), updateWhenClosing: on => updater.whenClosing(!!on),
    updateNow: () => { if (updater.state?.step === 'ready') { updating = true; win?.close(); } },
    openRelease: p => { const u = releasePage(p); if (u) void shell.openExternal(u); },
    syncChoose: async () => {
      const r = await dialog.showOpenDialog(win!, { ...asks('Choose the shared folder'), properties: ['openDirectory', 'createDirectory'] });
      if (r.canceled) return;
      const folder = hubIn(r.filePaths[0]), other = withShared(settings, folder); sync.check(folder);
      if (other) throw new Error(`${other.name} uses that folder. Each room needs a shared folder of its own.`);
      const has = fs.existsSync(path.join(folder, 'sync.json')), { response } = await dialog.showMessageBox(win!, { type: 'question', buttons: [has ? 'Join it' : 'Start it', 'Cancel'], cancelId: 1, noLink: true, message: has ? `Join “${nameOf(folder) ?? 'the library'}”, which is shared there?` : 'Start a shared library there?',
        detail: has ? `${folder}\n\nWhat is there and what is here are put together, on both. Only join it if this is the same room. This library is backed up first.` : `${folder}\n\nThis library is copied there. Then choose the same folder on the other computers.` });
      if (response) return;
      if (shared()?.folder !== folder) sync.forget();
      if (!store.readOnly) store.backupNow('before syncing');
      settings.prefs = { ...settings.prefs, sync: { folder, auto: settings.prefs.sync?.auto ?? true, library: store.root } };
      if (!process.env.CUESCREENS_LIBRARY) { const room = openRoom(settings); if (!room.named) room.name = nameOf(folder) ?? room.name; }
      saveSettings(); push({});
      void sync.run();
    },
    syncNow: sure => sync.run(sure), syncKeep: () => sync.keepAll(), syncStop: () => { const { sync: _, ...rest } = settings.prefs; settings.prefs = rest; saveSettings(); sync.forget(); push({}); },
    songWindow: site => songWindow.open(site, win), songSignOut: () => songWindow.signOut(),
    findSong: (site, words) => { const host = { songselect: 'songselect.ccli.com', multitracks: 'multitracks.com', hymnary: 'hymnary.org' }[site]; if (host) void shell.openExternal(`https://www.google.com/search?q=${encodeURIComponent(`site:${host} ${words}`.trim())}`); },
    planTypes: () => planTypes(), plans: t => plans(t), planImport: async (t, p) => { const r = await bringPlan(store, t, p); live.setFocus(undefined); return r; },
    frameRate: async p => {
      const file = await find(p);
      if (!file) return undefined;
      const f = await fs.promises.open(file);
      try { return await frameRate(async (at, n) => { const b = Buffer.alloc(n), r = await f.read(b, 0, n, at); return b.subarray(0, r.bytesRead); }, (await f.stat()).size); } catch { return undefined; } finally { await f.close(); }
    },
    missingMedia: async () => { extra = undefined; const l = filesIn(everything()), at = await each(l, find); return l.filter((_, i) => !at[i]).sort(); },
    still: (p, at) => stills.look(p, at), keepStill: (id, b) => stills.keep(id, b),
    farMedia: async () => (await far()).map(x => x.p).sort(),
    bringMedia: async () => {
      if (store.readOnly) throw new Error("This library was opened without saving, so nothing can be added to it.");
      const to = new Map<string, string>(), failed: string[] = [], l = await far(); let copied = 0;
      try {
        for (const [i, { p, file }] of l.entries()) {
          push({ importing: `Copying media ${i + 1} of ${l.length}: ${path.basename(file)}` });
          try { const r = await place(onDisk(path.dirname(file), path.basename(file)), path.basename(file), store.mediaDir); to.set(p, r.file.replace(/\\/g, '/')); if (r.fresh) copied++; }
          catch (e) { failed.push(`${path.basename(file)}: ${(e as NodeJS.ErrnoException).code === 'ENOSPC' ? 'the drive is full' : (e as Error).message}`); if ((e as NodeJS.ErrnoException).code === 'ENOSPC') break; }
        }
      } finally { push({ importing: '' }); }
      // Taken from the library as it is by now: it may have been worked on meanwhile.
      if (to.size) { const show = moved(store.show, to), patch = Object.fromEntries(Object.entries(show).filter(([k, v]) => v !== store.show[k as keyof M.ShowConfig])); store.addAll(store.presentations.flatMap(x => { const n = moved(x, to); return n === x ? [] : [n]; }), patch); }
      return { copied, failed };
    },
    addSearchFolder: async () => {
      const r = await dialog.showOpenDialog(win!, { ...asks('Choose a folder to look for media in'), properties: ['openDirectory'] });
      if (!r.canceled) { settings.prefs = { ...settings.prefs, searchFolders: [...new Set([...(settings.prefs.searchFolders ?? []), r.filePaths[0]])] }; saveSettings(); push({}); }
    },
    copyLibrary: async ask => {
      let to = settings.prefs.copyFolder;
      if (ask || !to) {
        const r = await dialog.showOpenDialog(win!, { ...asks('Choose where to keep the copy'), properties: ['openDirectory', 'createDirectory'] });
        if (r.canceled) return undefined;
        to = copyTarget(r.filePaths[0]);
      }
      store.saveNow();
      const done = await copyLibrary(store.root, to, [LOCK, SYNC_MARK]);
      settings.prefs = { ...settings.prefs, copyFolder: to, copiedAt: Date.now() }; saveSettings(); push({});
      return done;
    },
    unusedMedia: () => { const files = spare(); return { files, bytes: files.reduce((n, f) => n + fs.statSync(path.join(store.mediaDir, f)).size, 0) }; },
    // Checked again here, since something may have come into use since the list was shown.
    trashUnused: async files => { const now = new Set(spare()); let n = 0; for (const f of files) if (now.has(f)) { await shell.trashItem(path.join(store.mediaDir, f)); n++; } return n; },
    setOutputsOn: on => { outputs.on = on; outputs.sync(); push({}); },
    importSongs: async () => {
      const r = await dialog.showOpenDialog(win!, { ...asks('Import songs and presentations'), properties: ['openFile', 'multiSelections'], filters: [{ name: 'Songs and presentations', extensions: IMPORT_EXTENSIONS }] });
      return r.canceled ? undefined : addPaths(r.filePaths);
    },
    addMedia: async () => {
      const r = await dialog.showOpenDialog(win!, { ...asks('Add pictures, video or music'), properties: ['openFile', 'multiSelections'], filters: [{ name: 'Media', extensions: M.MEDIA_EXTENSIONS }] });
      return r.canceled ? [] : addPaths(r.filePaths).media;
    },
    proOpen: async what => {
      const r = await dialog.showOpenDialog(win!, what === 'folder' ? { ...asks("Choose ProPresenter's library folder, or a backup of it"), properties: ['openDirectory'], defaultPath: path.join(app.getPath('documents'), 'ProPresenter') } : { ...asks('Choose a file ProPresenter exported'), properties: ['openFile'], filters: [{ name: 'ProPresenter exports', extensions: ['proPlaylist', 'proTheme', 'probundle', 'pro'] }] });
      if (r.canceled) return undefined;
      pro?.close(); pro = undefined;
      pro = await (what === 'folder' ? openFolder(r.filePaths[0]) : openFile(r.filePaths[0]));
      return look(pro);
    },
    proImport: async (parts, copy, sizing) => {
      if (!pro) throw new Error('Choose what to import first.');
      if (store.readOnly) throw new Error("This library was opened without saving, so nothing can be added to it.");
      try { return await bring(pro, parts, copy, store, importing => push({ importing }), sizing); } finally { push({ importing: '' }); }
    },
    addFiles: paths => addPaths(paths),
    otherMedia: async () => {
      const files = await fs.promises.readdir(store.mediaDir, { recursive: true }).catch(() => [] as string[]);
      return unlisted(store.show.media, files.filter(f => !hidden(f)).map(f => path.join(store.mediaDir, f)), mediaIn(everything())).filter(f => ['image', 'video'].includes(M.kindOfFile(f) ?? '')).map(f => started(M.mediaFromFile(f.replace(/\\/g, '/'))!));
    },
    chooseLogo: async () => {
      const r = await dialog.showOpenDialog(win!, { ...asks('Choose a logo'), properties: ['openFile'], filters: [{ name: 'Pictures', extensions: M.MEDIA_EXTENSIONS.filter(x => M.kindOfFile(`a.${x}`) === 'image') }] });
      if (r.canceled) return;
      const m = M.mediaFromFile(store.addMedia(r.filePaths[0]));
      if (m) store.editShow({ logo: m, ...(store.show.media.some(x => x.path === m.path) ? {} : { media: [...store.show.media, m] }) });
    },
    scripture: (id, ref, numbers) => bibles.scripture(id, ref, numbers),
    ndiSources: () => feeds.sources(),
    bibles: () => bibles.list(), bibleShop: () => bibles.shop(), bibleOnline: () => bibles.online(), bibleDownload: b => bibles.download(b), bibleRemove: id => bibles.remove(id),
    setKey: (k, v) => { setSecret(k as SecretName, v); reach.server.apply(); push({}); },
    learn: on => { reach.learning = on; reach.heard = undefined; push({}); },
    aiSay: (t, f, s) => ai.say(t, f, s), aiStop: () => ai.stop(), aiNew: () => ai.fresh(), aiAnswer: (id, yes) => ai.answer(id, yes), aiUndo: () => ai.undo(), aiReady: () => ai.ready(), aiModels: () => ai.models(), aiSignIn: () => ai.signIn(),
    aiFiles: async () => { const r = await dialog.showOpenDialog(win!, { ...asks('Attach notes'), properties: ['openFile', 'multiSelections'], filters: [{ name: 'Documents', extensions: WORD_FILES }] }); return r.canceled ? [] : r.filePaths.map(wordsOf); },
    pluginAdd: async folder => {
      const r = await dialog.showOpenDialog(win!, folder ? { ...asks("Choose the plugin's folder"), properties: ['openDirectory'] } : { ...asks('Choose a plugin'), properties: ['openFile'], filters: [{ name: 'Plugins', extensions: ['zip'] }] });
      return r.canceled ? undefined : addPlugin(folder ? plugins.fromFolder(r.filePaths[0]) : await plugins.fromZip(r.filePaths[0]), false, folder);
    },
    pluginShop: () => plugins.shop(), pluginGet: async id => addPlugin(await plugins.fromShop(id), true),
    pluginOn: (id, on) => plugins.setOn(id, on), pluginSet: (id, v) => plugins.setValues(id, v), pluginPress: (id, button, value) => plugins.press(id, button, value), pluginRestart: id => plugins.restart(id), pluginRemove: id => plugins.remove(id),
    roomOpen: id => goTo(id),
    roomNew: name => change(() => { const n = name.trim(); if (!n) throw new Error('Type a name for the room.'); addRoom(settings, n, { library: roomFolder(app.getPath('documents'), n) }); }),
    roomRename: (id, name) => change(() => { const r = settings.rooms?.find(x => x.id === id); if (r && name.trim()) { r.name = name.trim(); r.named = true; } }),
    roomRemove: id => change(() => { if (id !== settings.room) settings.rooms = settings.rooms?.filter(r => r.id !== id); }),
    roomLook: async () => {
      const r = await dialog.showOpenDialog(win!, { ...asks('Choose the folder your shared rooms are in'), properties: ['openDirectory'] }); if (r.canceled) return undefined;
      const found = await lookFor(r.filePaths[0]), mine = shared()?.folder;
      return { all: found.all, rooms: found.rooms.map(x => ({ ...x, have: !!withShared(settings, x.folder) || (!!mine && sameFolder(mine, x.folder)) })) };
    },
    roomJoin: folder => change(() => {
      const mine = shared()?.folder; if (withShared(settings, folder) || (mine && sameFolder(mine, folder))) throw new Error('This computer already has that room.');
      if (!fs.existsSync(path.join(folder, 'sync.json'))) throw new Error("That shared folder can't be reached right now.");
      const name = nameOf(folder) ?? 'Room', library = roomFolder(app.getPath('documents'), name);
      try { startFrom(folder, library); } catch (e) { fs.rmSync(library, { recursive: true, force: true }); throw e; }
      addRoom(settings, name, { library, prefs: { sync: { folder, auto: true, library } } });
    }),
    roomFrom: async () => {
      const f = await pickFolder(); if (!f) return undefined;
      if (sameFolder(f, store.root) || withLibrary(settings, f)) throw new Error('This computer already has that room.');
      if (fs.existsSync(path.join(f, 'sync.json'))) throw new Error('That is a shared folder, not a library. Use Look for rooms instead.');
      if (!fs.existsSync(path.join(f, 'show.json'))) throw new Error('There is no library in that folder.');
      change(() => void roomOf(f)); return settings.rooms!.at(-1)!.name;
    },
    chooseLibrary: () => void chooseLibrary(),
    openLogFolder: () => void shell.openPath(LOGS),
    openLibraryFolder: () => void shell.openPath(store.root),
  };
  commands = c;
  ipcMain.handle('command', async (e, name: CommandName, args: unknown[]) => {
    if (!mine(e.sender) || !Object.hasOwn(c, name)) throw new Error('Not allowed');
    return (c[name] as (...a: unknown[]) => unknown)(...args);
  });
  ipcMain.on('ready', e => outputs.ready(e.sender));
  ipcMain.on('ended', (e, kind: string, id: string) => { if (mine(e.sender) || outputs.has(e.sender)) { if (kind === 'audio') live.audioEnded(id); else live.mediaEnded(id); } });
  ipcMain.on('feeds', e => { if (mine(e.sender) || outputs.has(e.sender)) feeds.attach(e.sender); });
  ipcMain.on('clock', (e, id: string, by: number) => { if ((mine(e.sender) || outputs.has(e.sender)) && Number.isFinite(by)) live.correct(String(id), by); });
  ipcMain.on('heard', (e, kind: string, piece: Float32Array) => { if ((mine(e.sender) || outputs.has(e.sender)) && piece instanceof Float32Array && piece.length === 2048) outputs.heard(`${e.sender.id} ${kind}`, piece); });
  ipcMain.on('midi', (e, name: string, bytes: number[]) => { if (mine(e.sender) && Array.isArray(bytes)) reach.midi(String(name), bytes.map(Number)); });
  ipcMain.on('key', (e, k: string) => { if (outputs.has(e.sender) && (k === 'next' || k === 'previous')) live.perform({ [k]: {} }); });
}
