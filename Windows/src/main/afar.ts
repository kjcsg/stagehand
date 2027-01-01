// Lets the web page see and change how this computer's outputs are set up, through the shared folder. The computer
// writes down what it has, the page leaves what it should have, and the computer takes that when nothing is showing.
// It is off until the person at the computer turns it on, and only outputs go this way.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { DisplayInfo, Place, ScreenSetup, Surface, SurfaceState } from '../core/api.ts';
import type * as M from '../core/model.ts';
import { surfacesOf } from '../core/setup.ts';
import { writeWhole } from './store.ts';
import { uuid } from '../core/model.ts';

export const PLACES = 'Computers';
/** How long nothing has to have been showing. A service has moments with an empty screen. */
const QUIET = 120_000, FORMAT = 1, LARGEST = 2 << 20, SAFE = /^[\w-]{8,64}$/;
export interface Wish { format: number; rev: string; from: string; at: number; surfaces: Surface[]; screens: ScreenSetup[] }
export const setupOf = (s: M.ScreenConfig): ScreenSetup => ({ id: s.id, name: s.name, role: s.role, width: s.width, height: s.height, ...(s.mediaFit ? { mediaFit: s.mediaFit } : {}), ...(s.stageLayoutID ? { stageLayoutID: s.stageLayoutID } : {}) });
const revOf = (surfaces: Surface[], screens: ScreenSetup[]) => createHash('sha1').update(JSON.stringify([surfaces, screens])).digest('hex');
const placeFile = (hub: string, device: string) => path.join(hub, PLACES, `${device}.json`), wishFile = (hub: string, device: string) => path.join(hub, PLACES, `${device}.asked.json`);
async function read(file: string) { try { if ((await fs.promises.stat(file)).size > LARGEST) return undefined; const v = JSON.parse(await fs.promises.readFile(file, 'utf8')); return v && v.format === FORMAT ? v : undefined; } catch { return undefined; } }

/** Never holds the app up, which has screens to run, while a share is slow. */
async function put(file: string, text: string) { const t = `${file}.${uuid()}.part`; try { await fs.promises.writeFile(t, text); await fs.promises.rename(t, file); } catch (e) { await fs.promises.rm(t, { force: true }).catch(() => {}); throw e; } }

/** What a screen shows, as it came from outside. */
function screensOf(v: unknown): Partial<M.ScreenConfig>[] {
  return (Array.isArray(v) ? v : []).filter(x => x && typeof x.id === 'string').map(x => ({ id: x.id, role: x.role === 'stage' ? 'stage' : 'audience', mediaFit: ['fit', 'blur', 'fill', 'stretch'].includes(x.mediaFit) ? x.mediaFit : undefined, stageLayoutID: typeof x.stageLayoutID === 'string' ? x.stageLayoutID : undefined }));
}

interface Deps {
  /** The shared folder, while this is turned on. */ hub: () => string | undefined; device: () => string; name: string;
  now: () => { surfaces: Surface[]; screens: M.ScreenConfig[]; displays: DisplayInfo[]; states: SurfaceState[] };
  /** Something is on the outputs. */ busy: () => boolean;
  use: (surfaces: Surface[], screens: Partial<M.ScreenConfig>[], from: string) => void;
}
export class Afar {
  private d: Deps; private quiet: number; private busyAt = -Infinity; private at?: string; private wrote = ''; private when = 0; private news?: Place['news']; private looking?: Promise<void>;
  constructor(d: Deps, quiet = QUIET) { this.d = d; this.quiet = quiet; }
  /** Takes a change that was left, and writes down what is here when that is news. */
  look(): Promise<void> { return (this.looking ??= this.go().catch(() => { /* out of reach; it is tried again */ }).finally(() => { this.looking = undefined; })); }
  private async go() {
    const hub = this.d.hub(), device = this.d.device(); if (this.d.busy()) this.busyAt = Date.now();
    if (this.at && this.at !== hub) { const was = this.at; this.at = undefined; this.wrote = ''; for (const f of [placeFile(was, device), wishFile(was, device)]) await fs.promises.rm(f, { force: true }); }
    if (!hub || !SAFE.test(device)) return;
    // Nothing is made in a folder that has gone, as a share that dropped out looks the same.
    await fs.promises.access(path.join(hub, 'sync.json')); this.at = hub;
    const wish = await read(wishFile(hub, device)) as Wish | undefined, say = (text: string, bad = false) => { this.news = { at: Date.now(), text, ...(bad ? { bad } : {}) }; };
    if (wish && Date.now() - this.busyAt > this.quiet && !this.d.busy()) {
      // Gone before it is used: one that brings the app down isn't met again at the next start.
      await fs.promises.rm(wishFile(hub, device)); const now = this.d.now(), surfaces = surfacesOf(wish.surfaces), from = String(wish.from ?? '').slice(0, 60) || 'the web page';
      if (this.d.hub() !== hub || this.d.busy()) { this.busyAt = Date.now(); say(`Something went on the screens just as the change ${from} sent came in, so it wasn't used.`, true); return; }
      if (wish.rev !== revOf(now.surfaces, now.screens.map(setupOf))) say(`The change ${from} sent wasn't used, because the outputs were changed at the computer first.`, true);
      else if (!surfaces.length) say(`The change ${from} sent had no outputs in it, so it wasn't used.`, true);
      else try { this.d.use(surfaces, screensOf(wish.screens), from); say(`The computer took the change ${from} sent.`); } catch (e) { say(`The change ${from} sent couldn't be used: ${(e as Error).message}`, true); }
    }
    const now = this.d.now(), screens = now.screens.map(setupOf), what = { format: FORMAT, device, name: this.d.name, rev: revOf(now.surfaces, screens), surfaces: now.surfaces, screens, displays: now.displays, states: now.states, ...(this.news ? { news: this.news } : {}) }, text = JSON.stringify(what);
    if (text === this.wrote && Date.now() - this.when < 240_000) return;
    await fs.promises.mkdir(path.join(hub, PLACES), { recursive: true }); await put(placeFile(hub, device), JSON.stringify({ ...what, at: Date.now() })); this.wrote = text; this.when = Date.now();
  }
}

// MARK: The page's side

/** The computers that let their outputs be changed, and a word that changes when any of this does. */
export function places(hub: string): { key: string; read: () => Place[] } {
  const dir = path.join(hub, PLACES); let files: string[] = []; try { files = fs.readdirSync(dir).filter(f => /^[\w-]+(\.asked)?\.json$/.test(f)); } catch { /* none */ }
  const key = files.map(f => { try { const s = fs.statSync(path.join(dir, f)); return s.size > LARGEST ? '' : `${f} ${s.mtimeMs}`; } catch { return ''; } }).join('|'), one = (f: string) => { try { const v = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); return v?.format === FORMAT ? v : undefined; } catch { return undefined; } };
  return { key, read: () => files.filter(f => !f.endsWith('.asked.json')).slice(0, 30).flatMap(f => { const { format: _, ...p } = one(f) ?? {}, w = one(f.replace(/\.json$/, '.asked.json')) as Wish | undefined; return p.device === f.slice(0, -5) && Array.isArray(p.surfaces) && Array.isArray(p.screens) ? [{ ...p, ...(w ? { asked: { at: w.at, from: w.from, rev: w.rev, surfaces: surfacesOf(w.surfaces), screens: w.screens } } : {}) } as Place] : []; }).sort((a, b) => a.name.localeCompare(b.name)) };
}
/** Leaves a change for a computer. Nothing is left where nobody will take it. */
export function wish(hub: string, device: string, w: Omit<Wish, 'format' | 'at'>) {
  if (!SAFE.test(device) || !fs.existsSync(placeFile(hub, device))) throw new Error("That computer doesn't let its outputs be changed from here any more.");
  if (!surfacesOf(w.surfaces).length) throw new Error('There has to be one output.');
  writeWhole(wishFile(hub, device), JSON.stringify({ format: FORMAT, ...w, at: Date.now() }));
}
export function unwish(hub: string, device: string) { if (SAFE.test(device)) fs.rmSync(wishFile(hub, device), { force: true }); }
