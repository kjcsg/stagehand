// The rooms this computer can open, such as a large hall and a small one. Each has a library, a shared folder and outputs
// of its own, and one is open at a time. What belongs to the open one is in the settings themselves, as it was before
// there were rooms; what belongs to the others is put by with them. Nothing about rooms is in a library.
import fs from 'node:fs';
import path from 'node:path';
import type { Prefs, RoomFound, Surface } from '../core/api.ts';
import { uuid } from '../core/model.ts';
import { safeName } from '../core/platform.ts';
import { sameFolder } from './history.ts';
import { BEFORE, NAME } from './places.ts';

/** The choices that are about one library. The rest, such as sound, keys and the remote, are this computer's. */
const ITS = ['sync', 'copyFolder', 'copiedAt', 'searchFolders', 'importFolder'] as const;
export interface Kept { library: string; surfaces: Surface[]; screensOff: string[]; prefs: Partial<Pick<Prefs, (typeof ITS)[number]>> }
export interface Room { id: string; name: string; /** Somebody typed its name. */ named?: boolean; /** What belongs to it, while another one is open. */ kept?: Kept }
/** The part of the settings that rooms are about. */
export interface Rooms { library?: string; surfaces: Surface[]; screensOff: string[]; prefs: Prefs; rooms?: Room[]; room?: string; /** The one to open at the next start. */ open?: string }

const SHARED = [`${NAME} sync`, `${BEFORE} sync`];
/** A shared folder is called after the folder it was made in. */
export const nameOf = (folder: string) => { const own = path.basename(folder); return (SHARED.includes(own) ? path.basename(path.dirname(folder)) : own) || undefined; };
export const MAIN = 'Main room';

/** The room that is open. The first time, what this computer already had becomes one. */
export function openRoom(s: Rooms): Room {
  const at = s.rooms?.find(r => r.id === s.room); if (at) return at;
  const room: Room = { id: uuid(), name: (s.prefs.sync && nameOf(s.prefs.sync.folder)) || MAIN };
  s.rooms = [...(s.rooms ?? []), room]; s.room = room.id; return room;
}
/** Puts by what belongs to the open room and takes out what belongs to another. Done at the start, before anything is opened. */
export function enter(s: Rooms, id: string, library: string) {
  const to = s.rooms?.find(r => r.id === id); delete s.open;
  if (!to?.kept) return;
  const from = openRoom(s), prefs: Kept['prefs'] = {}, rest: Prefs = { ...s.prefs };
  for (const k of ITS) { if (rest[k] !== undefined) (prefs as Record<string, unknown>)[k] = rest[k]; delete rest[k]; }
  from.kept = { library, surfaces: s.surfaces, screensOff: s.screensOff, prefs };
  s.library = to.kept.library; s.surfaces = to.kept.surfaces; s.screensOff = to.kept.screensOff; s.prefs = { ...rest, ...to.kept.prefs }; s.room = id; delete to.kept;
}
/** One that is put by and has this library. */
export const withLibrary = (s: Rooms, library: string) => s.rooms?.find(r => r.kept && sameFolder(r.kept.library, library));
export const withShared = (s: Rooms, folder: string) => s.rooms?.find(r => { const y = r.kept?.prefs.sync; return y && sameFolder(y.folder, folder); });

export function addRoom(s: Rooms, name: string, kept: Partial<Kept> & { library: string }): Room {
  openRoom(s);
  const free = (n: number): string => { const x = n === 1 ? name : `${name} ${n}`; return s.rooms!.some(r => r.name.toLowerCase() === x.toLowerCase()) ? free(n + 1) : x; };
  const room: Room = { id: uuid(), name: free(1), named: true, kept: { surfaces: [], screensOff: [], prefs: {}, ...kept } };
  s.rooms = [...s.rooms!, room]; return room;
}
/** A new folder for a room's library. */
export function roomFolder(docs: string, name: string) {
  const base = path.join(docs, `${NAME} Rooms`, safeName(name)); let to = base;
  for (let n = 2; fs.existsSync(to); n++) to = `${base} ${n}`;
  fs.mkdirSync(to, { recursive: true }); return to;
}
/** Starts a library from a shared one, without the starter songs, which would go out to every computer that has the room. Its songs and media come with the first sync. */
export function startFrom(shared: string, library: string) {
  const text = fs.readFileSync(path.join(shared, 'show.json'), 'utf8'); JSON.parse(text.replace(/^\ufeff/, ''));
  const kept = path.join('Kept (Windows)', 'show.json');
  if (fs.existsSync(path.join(shared, kept))) { fs.mkdirSync(path.dirname(path.join(library, kept)), { recursive: true }); fs.copyFileSync(path.join(shared, kept), path.join(library, kept)); }
  fs.writeFileSync(path.join(library, 'show.json'), text);
}
/** The outputs that send out this library's screens: the same library in another folder keeps them. */
export function fitting(surfaces: Surface[], library: string) {
  try { const ids = new Set(JSON.parse(fs.readFileSync(path.join(library, 'show.json'), 'utf8').replace(/^\ufeff/, '')).screens.map((x: { id: string }) => x.id)); return surfaces.filter(o => o.regions.length && o.regions.every(r => ids.has(r.screenID))); } catch { return []; }
}

const SKIP = /^(Presentations|Media|Deleted|Backups \(Windows\)|Kept \(Windows\)|node_modules|@eaDir|\$.*|\..*)$/i;
/** Every shared room in a folder, or up to three folders down. It gives up on a huge place rather than read it all. */
export async function lookFor(top: string, most = 3000, ms = 20_000): Promise<{ rooms: Omit<RoomFound, 'have'>[]; all: boolean }> {
  const rooms: Omit<RoomFound, 'have'>[] = [], end = Date.now() + ms; let level = [top], read = 0;
  for (let deep = 0; deep < 4 && level.length; deep++) {
    const next: string[] = [];
    for (let i = 0; i < level.length; i += 16) {
      if (read > most || Date.now() > end) return { rooms, all: false };
      await Promise.all(level.slice(i, i + 16).map(async d => {
        read++; let list: fs.Dirent[]; try { list = await fs.promises.readdir(d, { withFileTypes: true }); } catch (e) { if (d === top) throw e; return; }
        if (list.some(e => e.isFile() && e.name === 'sync.json') && list.some(e => e.isFile() && e.name === 'show.json')) rooms.push({ folder: d, name: nameOf(d) ?? MAIN });
        else next.push(...list.filter(e => e.isDirectory() && !SKIP.test(e.name)).map(e => path.join(d, e.name)));
      }));
    }
    level = next;
  }
  return { rooms: rooms.sort((a, b) => a.name.localeCompare(b.name)), all: true };
}
