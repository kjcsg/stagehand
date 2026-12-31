import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as M from '../src/core/model.ts';
import { MARK } from '../src/core/keep.ts';
import { Store } from '../src/main/store.ts';

const source = path.resolve(import.meta.dirname, '../../Sources/CueScreens/Model');
/** The names of everything the Mac app stores, by type, read from its own source. */
function mac() {
  const out: Record<string, Set<string>> = {};
  for (const f of fs.readdirSync(source)) {
    const open: [string, number][] = []; let depth = 0;
    for (const l of fs.readFileSync(path.join(source, f), 'utf8').split('\n')) {
      const t = /^\s*(?:struct|enum|class) (\w+)/.exec(l), v = /^\s*(?:var|let) (\w+)\s*(?::|=)/.exec(l), top = open.at(-1);
      if (v && top && depth === top[1] + 1 && !/\{/.test(l)) (out[top[0]] ??= new Set()).add(v[1]);
      if (t) open.push([t[1], depth]);
      depth += (l.match(/\{/g) ?? []).length - (l.match(/\}/g) ?? []).length; while (open.length && depth <= open.at(-1)![1]) open.pop();
    }
  }
  return out;
}
const KIND: Record<string, string> = { slides: 'Slide', groups: 'SlideGroup', arrangements: 'Arrangement', elements: 'SlideElement', style: 'TextStyle', textStyle: 'TextStyle', adjust: 'MediaAdjust', media: 'MediaRef', background: 'MediaRef', audio: 'MediaRef', logo: 'MediaRef', themes: 'Theme', playlists: 'Playlist', stageLayouts: 'StageLayout', ccli: 'CCLIInfo', looks: 'Look', screens: 'ScreenConfig' };
/** What the Mac app would write back: only what its types have. */
function macSaves(v: any, type: string | undefined, types: Record<string, Set<string>>): any {
  if (Array.isArray(v)) return v.map(x => macSaves(x, type, types));
  if (!v || typeof v !== 'object') return v;
  const has = type && !('r' in v) ? types[type] : undefined, out: any = {};
  for (const k of Object.keys(v)) if (!has || has.has(k)) out[k] = macSaves(v[k], type === 'Look' && k === 'screens' ? 'ScreenLook' : k === 'items' ? (type === 'StageLayout' ? 'StageItem' : 'PlaylistItem') : KIND[k], types);
  return out;
}

test('nothing is lost when the Mac app saves the library', () => {
  const types = mac(); assert.ok(types.ShowConfig?.has('themes') && types.Slide?.has('elements') && !types.MediaAdjust?.has('crop'));
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'keep-')), a = new Store(root), file = (_: Store, id: string) => fs.readdirSync(path.join(root, 'Presentations')).map(x => path.join(root, 'Presentations', x)).find(x => JSON.parse(fs.readFileSync(x, 'utf8')).id === id)!;
  const loop: M.MediaRef = { id: M.uuid(), path: 'C:/loop.mp4', kind: 'video', loop: true, muted: false, name: 'Loop', folder: 'Motion', duration: 9, thumbAt: 2, markers: [{ id: M.uuid(), at: 1, name: 'One', color: M.WHITE, actions: [] }], adjust: { crop: { l: 0.1, t: 0, r: 0, b: 0 }, playback: 'count', playCount: 3, hue: 20 } };
  const p = structuredClone(a.presentations[0]), s = p.groups[0].slides[0], el = s.elements[0];
  Object.assign(p, { folder: 'Sunday', slideshow: { seconds: 5 } }); Object.assign(s, { media: loop, themeID: a.show.themes[0].id, afterMedia: true, layerMedia: { L1: loop } }); Object.assign(el, { layerID: 'L1', screenIDs: ['x'] });
  a.update(p);
  a.editShow({ media: [loop], layers: [{ id: 'L1', name: 'Band' } as M.LayerDef], folders: ['Sunday'], labels: [{ name: 'Verse', color: M.WHITE }], noBackgrounds: true, looks: a.show.looks.map(l => ({ ...l, screens: l.screens.map(x => (typeof x === 'string' ? x : { ...x, layers: [...x.layers, 'L1'] })) })),
    themes: a.show.themes.map((t, i) => (i ? t : { ...t, folder: 'Mine', elements: [M.element({ text: 'x', style: { ...M.textStyle(), underline: true } })] })),
    playlists: a.show.playlists.map(l => ({ ...l, folder: '2027' })), stageLayouts: a.show.stageLayouts.map(l => ({ ...l, folder: 'Band', shape: { w: 1, h: 2 }, items: l.items.map(i => ({ ...i, more: { underline: true } })) })) });
  a.saveNow(); const show = structuredClone(a.show), song = structuredClone(a.presentations.find(x => x.id === p.id)!); a.close();

  const f = file(a, p.id), sf = path.join(root, 'show.json'), read = (x: string) => JSON.parse(fs.readFileSync(x, 'utf8')); assert.equal(read(f)[MARK], 1);
  const macShow = macSaves(read(sf), 'ShowConfig', types), macSong = macSaves(read(f), 'Presentation', types);
  // It keeps only its own layers, and writes each look's outputs in any order.
  for (const l of macShow.looks) { const pairs: any[] = []; for (let i = 0; i < l.screens.length; i += 2) pairs.unshift(l.screens[i], { ...l.screens[i + 1], layers: l.screens[i + 1].layers.filter((x: string) => x !== 'L1') }); l.screens = pairs; }
  const looks = (x: M.ShowConfig) => x.looks.map(l => Object.fromEntries(l.screens.flatMap((y, i) => (typeof y === 'string' ? [[y, l.screens[i + 1]]] : []))));
  assert.ok(!macShow.layers && !macSong.folder && !macSong.groups[0].slides[0].layerMedia && !macShow.media[0].adjust.crop);
  fs.writeFileSync(sf, JSON.stringify(macShow)); fs.writeFileSync(f, JSON.stringify(macSong));
  const b = new Store(root); assert.deepEqual(looks(b.show), looks(show)); assert.deepEqual(M.stableJSON({ ...b.show, looks: [] }), M.stableJSON({ ...show, looks: [] })); assert.deepEqual(M.stableJSON(b.presentations.find(x => x.id === p.id)), M.stableJSON(song)); b.close(); assert.equal(read(f)[MARK], 1, 'saved whole again');

  // What was changed or deleted on the Mac stays that way.
  macSong.name = 'Renamed on the Mac'; macSong.groups[0].slides[0].elements = []; macShow.media = []; macShow.playlists = [];
  fs.writeFileSync(sf, JSON.stringify(macShow)); fs.writeFileSync(f, JSON.stringify(macSong));
  const c = new Store(root), q = c.presentations.find(x => x.id === p.id)!; assert.equal(q.name, 'Renamed on the Mac'); assert.equal(q.folder, 'Sunday'); assert.equal(q.groups[0].slides[0].elements.length, 0); assert.equal(c.show.media.length, 0); assert.equal(c.show.playlists.length, 0); assert.equal(c.show.layers?.length, 1);
  // Taken away here is not brought back later.
  c.update({ ...q, folder: undefined }); c.saveNow(); const again = macSaves(read(file(c, p.id)), 'Presentation', types); c.close(); fs.writeFileSync(file(c, p.id), JSON.stringify(again));
  assert.equal(new Store(root).presentations.find(x => x.id === p.id)!.folder, undefined); fs.rmSync(root, { recursive: true });
});
