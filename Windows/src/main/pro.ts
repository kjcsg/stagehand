// Brings a whole ProPresenter library over, or one of the files it exports (.proPlaylist, .proTheme, .probundle).
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { setImmediate as rest } from 'node:timers/promises';
import * as Catch from '../core/catchup.ts';
import type { ProFound, ProPart, ProResult } from '../core/api.ts';
import { mediaIn } from '../core/files.ts';
import { importFile, type FindMedia } from '../core/import.ts';
import * as M from '../core/model.ts';
import * as P from '../core/propresenter.ts';
import type { Store } from './store.ts';
import { openZip } from './zip.ts';

interface Item { /** Its place in the library, with / between folders. */ name: string; read(): Promise<Uint8Array>; writeTo(to: string): Promise<void>; size: number; /** Where it is, if it is a file of its own. */ path?: string }
export interface ProSource { name: string; whole: boolean; items: Item[]; find: FindMedia; media(p: string): Item | undefined; close(): void }

const plain = (s: string) => { let p = s; try { p = decodeURIComponent(s); } catch { /* as written */ } return p.replace(/^file:\/{2,3}(?=[A-Za-z]:|\/)/i, '').replace(/\\/g, '/'); };
const last = (s: string) => s.slice(s.lastIndexOf('/') + 1);
const ZIPPED = 'pro-export:/';

export const onDisk = (root: string, name: string): Item => { const file = path.join(root, name); return { name: name.replace(/\\/g, '/'), path: file, get size() { return fs.statSync(file).size; }, read: () => fs.promises.readFile(file), writeTo: to => fs.promises.copyFile(file, to) }; };
/** Every file under a folder. Many folders are listed at once, as a backup may be on a slow drive, and nothing here may hold up the screens. */
async function under(root: string, dir: string): Promise<string[]> {
  try {
    const list = await fs.promises.readdir(path.join(root, dir), { withFileTypes: true });
    return (await Promise.all(list.map(e => (e.isDirectory() ? under(root, path.join(dir, e.name)) : e.isFile() ? [path.join(dir, e.name)] : [])))).flat();
  } catch { return []; }
}

/** The library folder a chosen folder is in or holds: ProPresenter keeps Libraries, Playlists, Themes and Configuration side by side. */
export function libraryFolder(chosen: string): string | undefined {
  const is = (d: string) => ['Libraries', 'Playlists', 'Themes', 'Configuration'].filter(x => fs.existsSync(path.join(d, x))).length >= 2;
  return [chosen, path.join(chosen, 'ProPresenter'), path.dirname(chosen), path.dirname(path.dirname(chosen))].find(is);
}

export async function openFolder(chosen: string): Promise<ProSource> {
  const root = libraryFolder(chosen);
  if (!root) throw new Error("That isn't a ProPresenter library. Choose the folder that has Libraries, Playlists and Themes in it.");
  const [libraries, themes, media, playlists, settings] = await Promise.all(['Libraries', 'Themes', 'Media', 'Playlists', 'Configuration'].map(d => under(root, d)));
  const wanted = ['Library', 'Media', 'Audio'].map(f => path.join('Playlists', f)).concat(['Stage', 'Timers', 'Messages', 'Props', 'Macros', 'Labels', 'Groups', 'ClearGroups', 'CCLI'].map(f => path.join('Configuration', f)));
  const items = [...libraries.filter(f => /\.pro$/i.test(f)), ...themes.filter(f => path.basename(f) === 'Theme'), ...[...playlists, ...settings].filter(f => wanted.includes(f))].map(f => onDisk(root, f));
  const key = (f: string) => f.replace(/\\/g, '/').toLowerCase(), byPlace = new Map<string, string>(), byName = new Map<string, string>(), known = new Map<string, string | undefined>();
  for (const f of [...media, ...themes]) if (M.kindOfFile(f)) { byPlace.set(key(f), path.join(root, f)); const n = last(key(f)); if (!byName.has(n)) byName.set(n, path.join(root, f)); }
  const find: FindMedia = ({ absolute, relative }) => {
    const id = `${absolute}|${relative}`;
    if (known.has(id)) return known.get(id);
    // The copy in the library itself comes first, then one with the same name in it, then what's elsewhere on this computer.
    const a = absolute && plain(absolute), r = relative && plain(relative);
    let hit = (r && byPlace.get(key(r))) || byName.get(last(key(a || r || '')));
    if (!hit && a) try { if (fs.statSync(a).isFile()) hit = a; } catch { /* not on this computer */ }
    known.set(id, hit);
    return hit;
  };
  return { name: path.basename(root), whole: true, items, find, media: p => (fs.existsSync(p) ? { ...onDisk(path.dirname(p), path.basename(p)), size: fs.statSync(p).size } : undefined), close() {} };
}

export async function openFile(file: string): Promise<ProSource> {
  const ext = path.extname(file).toLowerCase();
  if (ext === '.pro') { const dir = path.dirname(file), root = libraryFolder(dir), near = root ? await openFolder(root) : undefined; return { name: path.basename(file), whole: false, items: [onDisk(dir, path.basename(file))], find: near?.find ?? (() => undefined), media: near?.media ?? (() => undefined), close() {} }; }
  const zip = openZip(file), items: Item[] = [], byName = new Map<string, Item>(), title = path.basename(file, path.extname(file));
  for (const e of zip.entries) {
    if (M.kindOfFile(e.name)) byName.set(last(e.name).toLowerCase(), { ...e, read: async () => e.read() }); else if (/\.pro$/i.test(e.name) || last(e.name) === 'Theme') items.push({ ...e, read: async () => e.read() }); else if (e.name === 'data') items.push({ ...e, name: 'Playlists/Library', read: async () => e.read() });
  }
  if (!items.length) { zip.close(); throw new Error(`${title} has no songs, services or themes in it.`); }
  const find: FindMedia = ({ absolute, relative }) => [absolute, relative].map(x => x && byName.get(last(plain(x)).toLowerCase())).filter(x => !!x).map(x => ZIPPED + last(x.name))[0];
  return { name: path.basename(file), whole: false, items, find, media: p => (p.startsWith(ZIPPED) ? byName.get(last(p).toLowerCase()) : undefined), close: () => zip.close() };
}

const one = (s: ProSource, name: string) => s.items.find(i => i.name === name)?.read();
const songs = (s: ProSource) => s.items.filter(i => /\.pro$/i.test(i.name));
const themeFiles = (s: ProSource) => s.items.filter(i => last(i.name) === 'Theme');
const themeName = (i: Item, s: ProSource) => i.name.split('/').at(-2) || s.name.replace(/\.[^.]+$/, '');
const quietly = <T>(f: () => T, or: T) => { try { return f(); } catch { return or; } };

/** What there is to bring over, for choosing from. */
export async function look(s: ProSource): Promise<ProFound> {
  const nothing: P.Library = { presentation: () => undefined, find: s.find }, count = async <T>(name: string, f: (d: Uint8Array) => T[]) => { const d = await one(s, name)?.catch(() => undefined); return d ? quietly(() => f(d).length, 0) : 0; };
  let themes = 0;
  for (const d of await Promise.all(themeFiles(s).map(i => i.read().catch(() => undefined)))) if (d) themes += quietly(() => P.readThemes(d, '', s.find).length, 0);
  const ccli = await one(s, 'Configuration/CCLI')?.catch(() => undefined);
  const parts: ProFound['parts'] = [
    ['presentations', songs(s).length], ['services', await count('Playlists/Library', d => P.readServices(d, nothing).services)], ['themes', themes],
    ['stage', await count('Configuration/Stage', d => P.readStage(d, []).layouts)], ['timers', await count('Configuration/Timers', P.readTimers)], ['messages', await count('Configuration/Messages', P.readMessages)], ['overlays', await count('Configuration/Props', d => P.readOverlays(d, s.find))],
    ['macros', await count('Configuration/Macros', d => P.readMacros(d, { show: { looks: [], macros: [], props: [], timers: [], stageLayouts: [], screens: [], audioPlaylists: [] }, find: s.find }).macros)],
    ['music', await count('Playlists/Audio', d => P.readMusic(d, s.find).lists)],
    ['colors', await count('Configuration/Labels', P.readLabels) + await count('Configuration/Groups', P.readSections)], ['media', await count('Playlists/Media', d => P.readMediaList(d, s.find).media)], ['license', quietly(() => (P.readCopyright(ccli ?? new Uint8Array()).license ? 1 : 0), 0)],
  ];
  return { name: s.name, whole: s.whole, parts: parts.filter(([, n]) => n > 0) };
}

const fresh = <T extends { id: string }>(now: T[], more: T[]) => { const ids = new Set(now.map(x => x.id)); return more.filter(x => !ids.has(x.id) && ids.add(x.id)); };
const named = (now: M.NamedColor[], more: M.NamedColor[]) => { const have = new Set(now.map(x => x.name.toLowerCase())); return [...now, ...more.filter(x => !have.has(x.name.toLowerCase()) && have.add(x.name.toLowerCase()))]; };

/** Adds the chosen parts to the library. What is in it already, by ProPresenter's own id, is left as it is. */
export async function bring(s: ProSource, parts: ProPart[], copy: boolean, store: Store, say: (what: string) => void, sizing = false): Promise<ProResult> {
  /** What is here already, as it is in the files, for its text sizing. */
  const seen = { presentations: new Map<string, M.Presentation>(), themes: new Map<string, M.Theme>(), props: new Map<string, M.Prop>(), stageLayouts: new Map<string, M.StageLayout>() };
  const on = (p: ProPart) => parts.includes(p), show = store.show, patch: Partial<M.ShowConfig> = {}, notes: string[] = [], added: ProResult['added'] = {}, lost = new Set<string>(), missing = new Set<string>(), waiting = new Set<string>();
  const find: FindMedia = c => { const hit = s.find(c); if (!hit && (c.absolute || c.relative)) missing.add(last(plain(c.absolute || c.relative!))); return hit; };
  const read = async <T>(name: string, f: (d: Uint8Array) => T, or: T): Promise<T> => { try { const d = await one(s, name); return d ? f(d) : or; } catch (e) { notes.push(`${last(name)} couldn't be read (${(e as Error).message}).`); return or; } };
  const add = <K extends 'themes' | 'playlists' | 'stageLayouts' | 'props' | 'messages' | 'timers' | 'macros'>(key: K, part: ProPart, more: M.ShowConfig[K]) => { if (sizing && key in seen) for (const x of more as { id: string }[]) (seen as Record<string, Map<string, unknown>>)[key].set(x.id, x); const now = show[key] as { id: string }[], n = fresh(now, more as { id: string }[]); if (n.length) { (patch as Record<string, unknown>)[key] = [...now, ...n]; added[part] = n.length; } };
  const folders = (key: 'folders' | 'serviceFolders' | 'mediaFolders' | 'themeFolders' | 'stageFolders', names: (string | undefined)[]) => { const now = show[key] ?? [], n = [...new Set(names)].filter((f): f is string => !!f && !now.includes(f)); if (n.length) patch[key] = [...now, ...n]; };
  say('Reading…');

  if (on('timers')) add('timers', 'timers', await read('Configuration/Timers', P.readTimers, []));
  if (on('messages')) add('messages', 'messages', await read('Configuration/Messages', P.readMessages, []));
  if (on('overlays')) add('props', 'overlays', await read('Configuration/Props', d => P.readOverlays(d, find), []));
  if (on('stage')) {
    const r = await read('Configuration/Stage', d => P.readStage(d, show.screens), { layouts: [], dropped: new Map<string, number>(), waiting: new Set<string>() });
    if (r.layouts.some(l => !show.stageLayouts.some(x => x.id === l.id))) r.waiting.forEach(w => waiting.add(w));
    add('stageLayouts', 'stage', r.layouts); folders('stageFolders', patch.stageLayouts?.map(l => l.folder) ?? []);
    if (patch.stageLayouts) for (const [what, n] of r.dropped) notes.push(`Stage layouts: ${what} left out (${n}).`);
  }
  if (on('themes')) {
    const all: M.Theme[] = [], seen = new Set<string>();
    for (const i of themeFiles(s)) try { all.push(...P.readThemes(await i.read(), themeName(i, s), find)); } catch (e) { notes.push(`The theme ${themeName(i, s)} couldn't be read (${(e as Error).message}).`); }
    // A theme copied inside ProPresenter can share its ids with the first; the copy gets its own, the same each time.
    for (const t of all) { if (seen.has(t.id)) { const h = createHash('sha1').update(`${t.folder}/${t.name}/${t.id}`).digest('hex').toUpperCase(); t.id = `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-A${h.slice(17, 20)}-${h.slice(20, 32)}`; } seen.add(t.id); }
    add('themes', 'themes', all); folders('themeFolders', patch.themes?.map(t => t.folder) ?? []);
  }
  if (on('music')) {
    const r = await read('Playlists/Audio', d => P.readMusic(d, find), { lists: [], missing: 0 }), now = M.audioLists(show), n = fresh(now, r.lists);
    if (n.length) { patch.audioPlaylists = [...now, ...n]; added.music = n.length; }
  }

  const clears = on('macros') || on('presentations') || on('services') ? await read('Configuration/ClearGroups', P.readClearGroups, []) : [];
  const known = () => ({ looks: patch.looks ?? show.looks, macros: patch.macros ?? show.macros, props: patch.props ?? show.props, timers: patch.timers ?? show.timers, stageLayouts: patch.stageLayouts ?? show.stageLayouts, screens: show.screens, audioPlaylists: patch.audioPlaylists ?? show.audioPlaylists });
  if (on('macros')) {
    // Its looks can't be read, so each one a macro switches to starts as a copy of the look in use, ready to be set up.
    const base = show.looks.find(l => l.id === show.lookID) ?? show.looks[0], news = base ? (await read('Configuration/Macros', P.lookNames, [])).filter(n => !show.looks.some(l => l.name.toLowerCase() === n.toLowerCase())) : [];
    if (news.length) { patch.looks = [...show.looks, ...news.map(name => ({ ...structuredClone(base), id: M.uuid(), name }))]; notes.push(`Looks: ProPresenter's own can't be brought over, so ${news.map(n => `“${n}”`).join(', ')} ${news.length === 1 ? 'was' : 'were'} made as ${news.length === 1 ? 'a copy' : 'copies'} of “${base.name}”. Set ${news.length === 1 ? 'it' : 'each'} up once under Outputs, Looks and Layers, and the macros that use ${news.length === 1 ? 'it' : 'them'} will work.`); }
    const r = await read('Configuration/Macros', d => P.readMacros(d, { show: known(), find, clears, waiting: w => waiting.add(w) }), { macros: [], lost: new Map<string, string[]>() });
    // Its clear groups were buttons of their own; here a button that does several things is a macro.
    add('macros', 'macros', [...r.macros, ...clears.filter(c => c.actions.length && !c.actions[0].clearAll).map((c): M.Macro => ({ id: c.id, name: c.name, color: c.color ?? M.hex('#B9605B')!, moment: false, actions: c.actions }))]);
    if (added.macros) for (const [what, names] of r.lost) notes.push(`Macros without their ${what} step: ${names.slice(0, 6).join(', ')}${names.length > 6 ? ` and ${names.length - 6} more` : ''}.`);
  }
  if (on('colors')) {
    const sections = named(show.sections ?? [], await read('Configuration/Groups', P.readSections, [])), labels = named(show.labels ?? [], await read('Configuration/Labels', P.readLabels, [])), n = sections.length - (show.sections?.length ?? 0) + labels.length - (show.labels?.length ?? 0);
    if (n) { patch.sections = sections; patch.labels = labels; added.colors = n; M.useSections(sections); }
  }
  if (on('license')) { const c = await read('Configuration/CCLI', P.readCopyright, {}); if (c.license && c.license !== show.copyright?.license) { patch.copyright = { ...show.copyright, ...c } as M.Copyright; added.license = 1; } }

  // Songs: also those a chosen service needs.
  const files = songs(s), here = new Map(store.presentations.map(p => [p.id, p])), made: M.Presentation[] = [], byPath = new Map<string, M.Presentation>(), short = (n: string) => n.replace(/^.*?Libraries\//i, '').toLowerCase();
  const slideActions = { show: known(), macros: known().macros, find, clears, lost: (w: string) => void lost.add(w), waiting: (w: string) => void waiting.add(w) };
  let ahead: Promise<Uint8Array>[] = [];
  if (on('presentations') || on('services')) for (const [i, f] of files.entries()) {
    if (i % 16 === 0) { say(`Reading presentation ${i + 1} of ${files.length}…`); await rest(); ahead = files.slice(i, i + 16).map(x => x.read()); for (const a of ahead) a.catch(() => {}); }
    try {
      const data = await ahead[i % 16], id = P.presentationID(data), had = id ? here.get(id) : undefined;
      if (had) { byPath.set(short(f.name), had); if (sizing) seen.presentations.set(had.id, importFile(last(f.name), data, '', () => undefined)); continue; }
      const folder = f.name.split('/').length > 2 ? f.name.split('/').at(-2)! : '', p = importFile(last(f.name), data, folder, find, a => P.readAction(a, slideActions));
      if (!p.groups.some(g => g.slides.length)) { notes.push(`${last(f.name)} has no slides, so it was left out.`); continue; }
      if (id) { p.id = id; here.set(id, p); }
      if (folder) p.folder = folder;
      byPath.set(short(f.name), p); made.push(p);
    } catch (e) { notes.push(`${last(f.name)}: ${(e as Error).message}`); }
  }
  let keep = made;
  if (on('services')) {
    const lib = { find, presentation: (x: string) => { const k = short(plain(x)); return byPath.get(k) ?? [...byPath].find(([n]) => last(n) === last(k))?.[1] ?? store.presentations.find(p => `${p.name}.pro`.toLowerCase() === last(k)); } };
    const r = await read('Playlists/Library', d => P.readServices(d, lib), { services: [], missing: [] });
    add('playlists', 'services', r.services); folders('serviceFolders', patch.playlists?.map(l => l.folder) ?? []);
    const names = [...new Set(r.missing)], n = r.missing.length;
    if (n && added.services) notes.push(`${n} ${n === 1 ? 'item in a service has' : 'items in services have'} no file here, so ${n === 1 ? 'its name is' : 'their names are'} kept as a placeholder: ${names.slice(0, 6).join(', ')}${names.length > 6 ? '…' : ''}`);
    if (!on('presentations')) { const used = new Set((patch.playlists ?? []).flatMap(l => l.items.map(i => i.kind.presentation?._0))); keep = made.filter(p => used.has(p.id)); }
  }
  folders('folders', keep.map(p => p.folder));
  if (keep.length) added.presentations = keep.length;
  if (on('media')) { const r = await read('Playlists/Media', d => P.readMediaList(d, find), { media: [], missing: 0 }), have = new Set(show.media.map(m => last(m.path).toLowerCase())), n = r.media.filter(m => !have.has(last(m.path).toLowerCase()) && have.add(last(m.path).toLowerCase())); if (n.length) { patch.media = [...show.media, ...n]; added.media = n.length; folders('mediaFolders', n.map(m => m.folder)); } }

  // Pictures and videos come last, and only the ones something uses.
  const mine = new Set(Object.values(show).flatMap(v => (Array.isArray(v) ? v : []))), news = Object.values(patch).flatMap(v => (Array.isArray(v) ? (v as unknown[]).filter(x => !mine.has(x)) : []));
  const used = [...mediaIn(news), ...mediaIn(keep)].filter(m => s.media(m.path)), paths = [...new Set(used.map(m => m.path))], moved = new Map<string, string>(); let copied = 0;
  if ((copy || !s.whole) && !store.readOnly) for (const [i, p] of paths.entries()) {
    const f = s.media(p)!;
    if (!path.relative(store.mediaDir, p).startsWith('..') && path.isAbsolute(p) && path.parse(p).root === path.parse(store.mediaDir).root) continue;
    say(`Copying media ${i + 1} of ${paths.length}: ${last(p)}`);
    try { const to = await place(f, last(p), store.mediaDir); moved.set(p, to.file.replace(/\\/g, '/')); if (to.fresh) copied++; } catch (e) { const why = (e as NodeJS.ErrnoException).code === 'ENOSPC' ? 'the drive is full' : (e as Error).message; notes.push(`${last(p)} wasn't copied (${why}).`); if (why === 'the drive is full') throw new Error('The drive is full, so nothing was brought over. The pictures already copied are in the library’s Media folder.'); }
  }
  for (const m of used) m.path = moved.get(m.path) ?? m.path;
  // Reading it all a second time adds nothing, so there is nothing to say about it.
  const some = Object.keys(added).length > 0;
  if (some && waiting.size) notes.push(`Name your outputs as they were in ProPresenter (${[...waiting].map(w => `“${w}”`).join(', ')}) and the stage layouts and macros that use them connect by themselves.`);
  if (some && missing.size) notes.push(`${missing.size} ${missing.size === 1 ? "picture, video or track wasn't" : "pictures, videos or tracks weren't"} found, so what used ${missing.size === 1 ? 'it' : 'them'} comes without: ${[...missing].slice(0, 5).join(', ')}${missing.size > 5 ? '…' : ''}`);
  if (some && lost.size) notes.push(`Some slides had actions this app can't do yet, which were left off: ${[...lost].slice(0, 8).join(', ')}.`);
  say('Saving…'); await rest();
  // Services were edited here while media was copying? They are added to what is there now.
  for (const k of ['themes', 'playlists', 'stageLayouts', 'props', 'messages', 'timers', 'macros', 'media', 'looks', 'audioPlaylists'] as const) if (patch[k]) { const now = (store.show[k] ?? []) as { id: string }[], was = new Set(((show[k] ?? []) as { id: string }[]).map(x => x.id)); (patch as Record<string, unknown>)[k] = [...now, ...(patch[k] as { id: string }[]).filter(x => !was.has(x.id))]; }
  for (const k of ['folders', 'serviceFolders', 'mediaFolders', 'themeFolders', 'stageFolders'] as const) if (patch[k]) patch[k] = [...new Set([...(store.show[k] ?? []), ...patch[k]!])];
  // Taken from the library as it is by now, and never from what this import has just added.
  const catchUp = <T extends { id: string }>(l: T[], from: Map<string, T>, f: (now: T, was: T) => T) => l.flatMap(x => { const w = from.get(x.id), n = w ? f(x, w) : x; return n === x ? [] : [n]; });
  const songsNow = catchUp(store.presentations, seen.presentations, Catch.presentation); let sized = songsNow.length;
  const put = <K extends 'themes' | 'props' | 'stageLayouts'>(k: K, n: { id: string }[]) => { if (!n.length) return; const to = new Map(n.map(x => [x.id, x])); sized += n.length; (patch as Record<string, unknown>)[k] = ((patch[k] ?? store.show[k]) as { id: string }[]).map(x => to.get(x.id) ?? x); };
  put('themes', catchUp(store.show.themes, seen.themes, Catch.theme)); put('props', catchUp(store.show.props, seen.props, Catch.overlay)); put('stageLayouts', catchUp(store.show.stageLayouts, seen.stageLayouts, Catch.stage));
  // With nothing to add there is no step to undo.
  if (keep.length || songsNow.length || Object.keys(patch).length) store.addAll([...keep, ...songsNow], patch);
  return { added, copied, notes, sized };
}

/** Copies a file into the library's media, unless one like it is there. */
export async function place(f: Item, name: string, dir: string): Promise<{ file: string; fresh: boolean }> {
  fs.mkdirSync(dir, { recursive: true });
  const ext = path.extname(name), base = path.basename(name, ext).replace(/[<>:"|?*\u0000-\u001f]/g, '-'), part = path.join(dir, `${M.uuid()}.part`);
  for (let n = 1; ; n++) {
    const to = path.join(dir, n === 1 ? base + ext : `${base} ${n}${ext}`);
    if (fs.existsSync(to)) { if (fs.statSync(to).size === f.size) return { file: to, fresh: false }; continue; }
    // Written under another name first, so a copy that stops part way is never taken for the whole file.
    try { await f.writeTo(part); fs.renameSync(part, to); } catch (e) { fs.rmSync(part, { force: true }); throw e; }
    return { file: to, fresh: true };
  }
}
