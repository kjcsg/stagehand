import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { starterShow } from '../src/core/defaults.ts';
import { bring, look, openFile, openFolder } from '../src/main/pro.ts';
import { Store } from '../src/main/store.ts';
import * as M from '../src/core/model.ts';
import { PB } from '../src/core/protobuf.ts';
import { things } from '../src/core/propresenter.ts';

// A small writer for the kind of file ProPresenter keeps: [field, value] pairs, nested lists being messages.
type V = number | bigint | string | Buffer | F[] | { d: number } | { f: number };
type F = [number, V];
const vint = (n: bigint) => { const o: number[] = []; do { o.push(Number(n & 127n) | (n > 127n ? 128 : 0)); n >>= 7n; } while (n); return Buffer.from(o); };
const pb = (fs: F[]): Buffer => Buffer.concat(fs.map(([n, v]) => {
  const tag = (w: number) => vint(BigInt(n * 8 + w));
  if (typeof v === 'number' || typeof v === 'bigint') return Buffer.concat([tag(0), vint(BigInt(v))]);
  if (typeof v === 'object' && 'd' in v) { const b = Buffer.alloc(8); b.writeDoubleLE(v.d); return Buffer.concat([tag(1), b]); }
  if (typeof v === 'object' && 'f' in v) { const b = Buffer.alloc(4); b.writeFloatLE(v.f); return Buffer.concat([tag(5), b]); }
  const b = typeof v === 'string' ? Buffer.from(v) : Buffer.isBuffer(v) ? v : pb(v as F[]);
  return Buffer.concat([tag(2), vint(BigInt(b.length)), b]);
}));
const id = (n: number) => `0000000${n}-1111-4222-8333-444444444444`, uid = (n: number): F => [1, [[1, id(n)]]];
const color = (r: number, g: number, b: number): F[] => [[1, { f: r }], [2, { f: g }], [3, { f: b }], [4, { f: 1 }]];
const box = (x: number, y: number, w: number, h: number): F => [3, [[1, [[1, { d: x }], [2, { d: y }]]], [2, [[1, { d: w }], [2, { d: h }]]]]];
const words = (t: string, fit?: number, high = 1): F => [13, [...(fit ? [[7, fit] as F] : []), [3, [[1, [[1, 'Georgia'], [2, { d: 100 }], [9, 'Georgia']]], [2, 1], [6, [[5, { d: high }]]]]], [5, `{\\rtf1\\ansi{\\fonttbl\\f0 Georgia;}\\f0\\fs200 ${t}}`], [6, 1]]];
const picture = (file: string): F => [5, [[2, [[1, `file:///C:/Users/someone/${encodeURIComponent(file)}`], [4, [[2, `Media/Assets/${file}`]]]]]]];
const fill = (file: string): F => [9, [[3, (picture(file)[1] as F[])], [4, 1]]];
const canvas = (els: F[][], w = 1920, h = 1080): F[] => [...els.map((e): F => [1, e]), [6, [[1, { d: w }], [2, { d: h }]]], [7, [[1, id(9)]]]];
const song = (n: number, name: string, slide: F[], actions: F[] = []): Buffer => pb([[2, [[1, id(n)]]], [3, name], [12, [[1, [uid(5), [2, 'Verse']]], [2, [[1, 'cue']]]]], [13, [[1, [[1, 'cue']]], [12, 1], [10, [[9, 11], [23, [[2, [[1, slide]]]]]]], ...actions]], [11, [uid(6), [2, 'Short']]]]);

const theme = pb([[3, [[1, canvas([[[1, [uid(1), box(100, 540, 1720, 400), [5, { d: 1 }], words('Words')]]], [[1, [uid(2), box(0, 500, 1920, 580), [5, { d: 1 }], [9, [[1, color(1, 0, 0)], [4, 1]]]]]], [[1, [uid(3), box(0, 0, 1920, 1080), [5, { d: 1 }], fill('back.png')]]]])], [2, 'Lower']]]]);
const list = pb([[3, [[2, 'PLAYLIST'], [12, [[1, [[2, 'SERVICES'], [12, [[1, [uid(1), [2, 'Sunday'], [13, [
  [1, [uid(2), [2, 'Worship'], [3, [[1, color(0, 0, 1)]]]]],
  [1, [uid(3), [2, 'Test Song'], [4, [[1, [[4, [[2, 'Libraries/Songs/Test Song.pro']]]]], [2, [[1, id(6)]]]]]]],
  [1, [uid(5), [2, 'Filled'], [8, [[1, [[1, id(6)], [2, 'Test Song'], [4, [[1, [[4, [[2, 'Libraries/Songs/Test Song.pro']]]]]]]]]]]]],
  [1, [uid(4), [2, 'Gone'], [4, [[1, [[4, [[2, 'Libraries/Songs/Gone.pro']]]]]]]]],
]]]]]]]]]]]]]);
const shape: F[] = [[1, [uid(2), box(0, 0, 1920, 200), [5, { d: 1 }], [9, [[1, color(0, 1, 0)], [4, 1]]]]]];
const macroAction: F = [10, [[9, 23], [40, [[1, [[1, [[1, id(7)]]]]]]]]];
const files: Record<string, Buffer> = {
  'Libraries/Songs/Test Song.pro': song(1, 'Test Song', canvas([[[1, [uid(1), box(0, 0, 1920, 1080), [5, { d: 1 }], words('Hello')]]], shape]), [macroAction]),
  'Themes/Church/Theme': theme, 'Playlists/Library': list, 'Media/Assets/back.png': Buffer.from('a picture'),
  'Configuration/Timers': pb([[3, [uid(1), [2, 'Sermon'], [4, 1], [10, [[1, [[1, { d: 1800 }]]]]]]]]),
  'Configuration/Stage': pb([[2, [uid(1), [2, 'Band'], [3, canvas([[[1, [uid(1), box(0, 0, 960, 540), [5, { d: 1 }], words('x')]], [6, [[10, [[1, 1]]]]]], [[1, [uid(2), box(960, 0, 960, 540), [5, { d: 1 }], words('x')]], [6, [[3, [[1, [[1, id(1)], [2, 'Sermon']]]]]]]], [[1, [uid(3), box(0, 540, 960, 540), [5, { d: 1 }], words('x')]], [6, [[5, []]]]]])]]]]),
  'Configuration/Macros': pb([[2, [uid(7), [2, 'Start'], [3, color(1, 1, 0)], [4, [[9, 3], [25, [[4, [[1, [[1, id(1)]]]]]]]]], [4, [[9, 5], [26, [[2, 5]]]]], [4, [[9, 18], [2, 'Look'], [37, [[1, [[2, 'nowhere']]]]]]]]]]),
};
files['Playlists/Audio'] = pb([[3, [[12, [[1, [uid(2), [2, 'Walk in'], [13, [[1, [uid(3), [2, 'One'], [5, [[10, [[9, 2], [20, [picture('one.mp3')]]]]]]]]]]]]]]]]]);
files['Media/Assets/one.mp3'] = Buffer.from('a tune');
// Everything but music and media, in ProPresenter's own numbers for its layers.
files['Configuration/ClearGroups'] = pb([[2, [uid(4), [2, 'All But Audio'], ...[7, 4, 5, 3].map((n): F => [3, [[2, n]]])]]]);
const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'pro-'));
function folder() { const d = temp(); for (const [n, b] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(d, n)), { recursive: true }); fs.writeFileSync(path.join(d, n), b); } return d; }
/** A zip with one file packed and the rest stored. */
function zip(list: Record<string, Buffer>): string {
  const parts: Buffer[] = [], dir: Buffer[] = []; let at = 0;
  Object.entries(list).forEach(([name, b], i) => {
    const m = i ? 0 : 8, data = m ? zlib.deflateRawSync(b) : b, n = Buffer.from(name), h = Buffer.alloc(30), c = Buffer.alloc(46);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(m, 8); h.writeUInt16LE(n.length, 26);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(m, 10); c.writeUInt32LE(data.length, 20); c.writeUInt32LE(b.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(at, 42);
    parts.push(h, n, data); dir.push(c, n); at += 30 + n.length + data.length;
  });
  const d = Buffer.concat(dir), e = Buffer.alloc(22), k = Object.keys(list).length;
  e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(k, 8); e.writeUInt16LE(k, 10); e.writeUInt32LE(d.length, 12); e.writeUInt32LE(at, 16);
  const f = path.join(temp(), 'Sunday.proPlaylist'); fs.writeFileSync(f, Buffer.concat([...parts, d, e])); return f;
}
const empty = () => { const s = new Store(temp()); s.editShow({ ...starterShow(), playlists: [], macros: [], timers: [], themes: [], stageLayouts: [] }); return s; };

test('a ProPresenter library comes over whole, and only once', async () => {
  const src = await openFolder(folder()), s = empty(), parts = (await look(src)).parts;
  assert.deepEqual(Object.fromEntries(parts), { presentations: 1, services: 1, themes: 1, stage: 1, timers: 1, macros: 1, music: 1 });
  const r = await bring(src, parts.map(([p]) => p), true, s, () => {}), p = s.presentations.find(x => x.id === id(1))!, show = s.show;
  assert.equal(p.name, 'Test Song'); assert.equal(p.folder, 'Songs');
  // The shape behind the words comes first, and the slide keeps its macro.
  assert.deepEqual(p.groups[0].slides[0].elements.map(e => e.kind), ['shape', 'text']);
  assert.deepEqual(p.groups[0].slides[0].actions, [{ macro: { _0: id(7) } }]);
  assert.deepEqual(show.playlists.map(l => [l.name, l.folder, l.items.map(i => Object.keys(i.kind)[0]), l.items[1].arrangementID]), [['Sunday', 'SERVICES', ['header', 'presentation', 'presentation', 'placeholder'], id(6)]]);
  const t = show.themes[0];
  assert.deepEqual([t.name, t.folder, t.textBox, t.text.font, t.text.uppercase, t.elements!.length], ['Lower', 'Church', { x: 100, y: 540, w: 1720, h: 400 }, 'Georgia', true, 1]);
  assert.equal(path.normalize(t.media!.path), path.join(s.mediaDir, 'back.png')); assert.equal(fs.readFileSync(t.media!.path, 'utf8'), 'a picture');
  assert.deepEqual(show.stageLayouts[0].items.map(i => i.kind).sort(), ['currentText', 'nextText', 'timer']);
  assert.deepEqual(show.stageLayouts[0].items.map(i => i.showChords && i.kind).filter(k => k === 'currentText' || k === 'nextText'), ['currentText']);
  assert.deepEqual((show.audioPlaylists as { name: string; tracks: { name: string }[] }[]).map(l => [l.name, l.tracks.map(t => t.name)]), [['Walk in', ['One']]]);
  assert.deepEqual(show.macros.find(m => m.name === 'All But Audio')!.actions.map(a => a.clear._0), ['messages', 'props', 'slide']);
  assert.deepEqual(show.timers.map(x => [x.name, x.kind, x.duration, x.allowsOverrun]), [['Sermon', 'countdown', 1800, true]]);
  assert.deepEqual(show.macros[0].actions, [{ startTimer: { _0: id(1) } }, { clear: { _0: 'slide' } }, { setLook: { _0: show.looks.find(l => l.name === 'nowhere')!.id } }]);
  assert.equal(r.copied, 2); assert.ok(r.notes.some(n => n.includes('Gone'))); assert.ok(r.notes.some(n => n.includes('nowhere'))); assert.ok(show.looks.some(l => l.name === 'nowhere'));
  s.update({ ...p, name: 'Renamed' });
  const again = await bring(src, parts.map(([x]) => x), true, s, () => {});
  assert.deepEqual(again.added, {}); assert.equal(s.presentations.find(x => x.id === id(1))!.name, 'Renamed');
  s.close();
});

test('importing again can bring text sizing, and leaves everything else and what was changed here', async () => {
  const dir = folder(), parts = ['presentations', 'themes', 'stage'] as const, fitted = canvas([[[1, [uid(1), box(0, 0, 1920, 1080), [5, { d: 1 }], words('Hello', 2, 0.8)]]], shape]);
  let src = await openFolder(dir); const s = empty(); await bring(src, [...parts], false, s, () => {});
  // As an early version left it.
  const old = (x: M.TextStyle) => ({ ...x, fit: undefined, shrinkToFit: true, lineHeight: undefined }), p = () => s.presentations.find(x => x.id === id(1))!, el = () => p().groups[0].slides[0].elements.find(e => e.style)!;
  s.update({ ...p(), name: 'Renamed', groups: p().groups.map(g => ({ ...g, slides: g.slides.map(x => ({ ...x, elements: x.elements.map(e => (e.style ? { ...e, text: 'Mine', style: { ...old(e.style), size: 40 } } : e)) })) })) });
  s.editShow({ themes: s.show.themes.map(t => ({ ...t, text: old(t.text) })), stageLayouts: s.show.stageLayouts.map(l => ({ ...l, items: l.items.map(i => M.withStageStyle(i, { fit: undefined, shrinkToFit: true })) })) });
  fs.writeFileSync(path.join(dir, 'Libraries/Songs/Test Song.pro'), song(1, 'Test Song', fitted)); src = await openFolder(dir);
  assert.equal((await bring(src, [...parts], false, s, () => {})).sized, 0); assert.equal(el().style!.lineHeight, undefined);
  const r = await bring(src, [...parts], false, s, () => {}, true);
  assert.deepEqual(r.added, {}); assert.equal(r.sized, 3); assert.deepEqual([p().name, el().text, el().style!.size, el().style!.lineHeight, M.fitOf(el().style!)], ['Renamed', 'Mine', 40, 0.8, 'down']);
  assert.equal(M.fitOf(s.show.themes[0].text), 'off'); assert.equal(M.fitOf(M.stageStyle(s.show.stageLayouts[0].items[0])), 'off');
  // One that was set here stays, and a second time finds nothing to do.
  s.editShow({ themes: s.show.themes.map(t => ({ ...t, text: { ...t.text, ...M.withFit('up') } })) });
  assert.equal((await bring(src, [...parts], false, s, () => {}, true)).sized, 0); assert.equal(M.fitOf(s.show.themes[0].text), 'up');
  s.undo(); s.undo(); assert.equal(el().style!.lineHeight, undefined); s.close();
});

test('an exported service brings its songs and pictures out of the one file', async () => {
  const src = await openFile(zip({ data: list, 'Test Song.pro': files['Libraries/Songs/Test Song.pro'], 'Church/Theme': theme, 'Church/Assets/back.png': Buffer.from('a picture') })), s = empty();
  assert.deepEqual((await look(src)).parts.map(([p]) => p), ['presentations', 'services', 'themes']);
  await bring(src, ['services', 'themes'], false, s, () => {});
  assert.equal(s.show.playlists[0].items[1].kind.presentation?._0, id(1)); const n = s.presentations.length;
  assert.equal(fs.readFileSync(s.show.themes[0].media!.path, 'utf8'), 'a picture');
  s.undo(); assert.equal(s.show.playlists.length, 0); assert.equal(s.presentations.length, n - 1);
  src.close(); s.close();
});

test('a file that is not a zip, or a folder that is not a library, says so', async () => {
  const f = path.join(temp(), 'x.proTheme'); fs.writeFileSync(f, 'nope');
  await assert.rejects(() => openFile(f), /damaged/); await assert.rejects(() => openFolder(temp()), /ProPresenter library/);
});

test('how words fit their box comes over', () => {
  const read = (fit?: number, high?: number) => things(new PB(pb(canvas([[[1, [uid(1), box(0, 0, 800, 400), [5, { d: 1 }], words('Hi', fit, high)]]]]))), () => undefined).things[0].el.style!;
  assert.deepEqual([undefined, 1, 2, 3, 4].map(n => M.fitOf(read(n))), ['off', 'box', 'down', 'up', 'both']); assert.equal(read(2, 0.8).lineHeight, 0.8); assert.equal(read(2).lineHeight, undefined);
});
