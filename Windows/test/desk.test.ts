import assert from 'node:assert/strict';
import fs from 'node:fs';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import test from 'node:test';
import { Bible } from '../src/core/bible.ts';
import { merge } from '../src/core/merge.ts';
import * as M from '../src/core/model.ts';
import { Stills } from '../src/main/stills.ts';
import { Store } from '../src/main/store.ts';
import { round } from '../src/main/syncwork.ts';
import { historyOf, writeHistory } from '../src/main/history.ts';
import { Desk, inMedia, type Word } from '../src/web/desk.ts';
import { Room } from '../src/web/room.ts';
import { serve } from '../src/web/server.ts';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'desk-')), PNG = fs.readFileSync(path.join(import.meta.dirname, '../assets/icon.png'));
function computer(dir: string) {
  const store = new Store(path.join(dir, 'pc')), hub = path.join(dir, 'share', 'Blue Hall', 'Stagehand sync'), base = historyOf(path.join(dir, 'h'), store.root); fs.mkdirSync(path.dirname(hub), { recursive: true });
  const sync = () => { store.saveNow(); const sent = { show: store.show, presentations: store.presentations }, t = round({ hub, host: 'pc', base, root: store.root, mediaDir: store.mediaDir, mine: structuredClone(sent) }); assert.ok('done' in t, JSON.stringify(t).slice(0, 200)); const o = t.done; store.take(merge(sent, sent, o.result!, 'pc')); writeHistory(base, store.root, { base: o.result!, stamp: o.stamp }); return o; };
  sync(); return { store, hub, sync };
}
function desk(dir: string, room: Room, name = 'Ann') {
  const d = new Desk(room, { person: { id: name, name }, rooms: () => [{ id: room.id, name: room.name }], prefs: path.join(dir, 'prefs', `${name}.json`), stills: new Stills(path.join(dir, 'stills'), async () => undefined), version: '0', kjv: () => new Bible({ abbreviation: 'KJV', books: [] }) }), words: Word[] = []; let seq = 0;
  const off = d.listen(w => words.push(w), -1, true), ask = async (name: string, ...args: unknown[]) => { const [r] = await d.ask({ seq: ++seq, seen: words.at(-1)!.n, calls: [[name, args]] }) as any[]; if ('no' in r) throw new Error(r.no); return r.ok; };
  return { d, words, off, ask, state: () => d.ask({ seq: ++seq, seen: d.word, calls: [['state', []]] }).then((r: any) => r[0].ok) };
}
const song = (l: M.Presentation[], name: string) => l.find(p => p.name === name)!;

test('two windows and the room\'s computer change different things, and all of it stays', async () => {
  const dir = tmp(), pc = computer(dir), room = new Room(pc.hub), a = desk(dir, room), b = desk(dir, room, 'Bob'), s = await a.state(), id = s.show.themes[0].id;
  await a.ask('editShow', { themes: s.show.themes.map((t: M.Theme) => (t.id === id ? { ...t, name: 'Wide' } : t)) }); await b.ask('update', { ...song(s.presentations, 'Doxology'), name: 'Old Hundredth' });
  pc.store.editShow({ stageLayouts: pc.store.show.stageLayouts.map(l => ({ ...l, name: 'Band' })) }); assert.ok(a.d.pending); await a.d.save(); pc.sync(); await b.d.save(); await a.d.save(); pc.sync();
  for (const l of [(await a.state()).show, (await b.state()).show, pc.store.show]) { assert.equal(l.themes[0].name, 'Wide'); assert.equal(l.stageLayouts[0].name, 'Band'); }
  for (const l of [(await a.state()).presentations, (await b.state()).presentations, pc.store.presentations]) { assert.equal(l.length, 5); assert.ok(song(l, 'Old Hundredth')); }
  assert.ok(!a.d.pending && !b.d.pending); assert.ok(a.words.some(w => w.patch?.presentation?.name === 'Old Hundredth')); assert.ok(!fs.existsSync(path.join(pc.hub, 'sync.lock')));
  // Nothing more to say, and nothing more to write.
  const rev = room.version(); await a.d.save(); await b.d.save(); assert.equal(room.version(), rev); a.d.close(); b.d.close(); pc.store.close(); fs.rmSync(dir, { recursive: true });
});
test('something asked before the page had heard of a change is put together with it', async () => {
  const dir = tmp(), pc = computer(dir), a = desk(dir, new Room(pc.hub)), s = await a.state(), seen = a.d.word, list = s.show.playlists as M.Playlist[];
  pc.store.editShow({ playlists: pc.store.show.playlists.map(p => ({ ...p, items: [...p.items, M.header('From the room')] })) }); const grace = song(pc.store.presentations, 'Amazing Grace'); pc.store.update({ ...grace, name: 'Grace' }); pc.sync(); await a.d.save();
  // The page still has the service and the song as they were.
  await a.d.ask({ seq: 900, seen, calls: [['editShow', [{ playlists: list.map(p => ({ ...p, items: [...p.items, M.header('From the phone')] })) }]], ['update', [{ ...grace, groups: grace.groups.slice(0, 2) }]]] });
  const now = await a.state(), heads = now.show.playlists[0].items.map((i: M.PlaylistItem) => i.kind.header?._0); assert.ok(heads.includes('From the room') && heads.includes('From the phone'), String(heads)); assert.equal(song(now.presentations, 'Grace').groups.length, 2); assert.equal(now.presentations.length, 5);
  a.d.close(); pc.store.close(); fs.rmSync(dir, { recursive: true });
});
test('the same asked twice is done once, undo is one person\'s own, and a busy folder is waited for', async () => {
  const dir = tmp(), pc = computer(dir), room = new Room(pc.hub), a = desk(dir, room), p = M.presentation({ name: 'New one' }), q = { seq: 50, seen: a.d.word, calls: [['update', [p]], ['undo', []], ['update', [{ ...p, name: 'Again' }]]] as [string, unknown[]][] };
  assert.equal(a.d.ask(q), a.d.ask(q)); await a.d.ask(q); assert.equal((await a.state()).presentations.length, 6);
  const lock = path.join(pc.hub, 'sync.lock'); fs.writeFileSync(lock, JSON.stringify({ host: 'pc', pid: 1 })); await a.d.save(300); assert.ok(a.d.pending); assert.match((await a.state()).library.problems[0], /aren't saved yet\. pc is syncing with this room/); fs.rmSync(lock); await a.d.save(); assert.ok(!a.d.pending); assert.deepEqual((await a.state()).library.problems, []); pc.sync(); assert.ok(song(pc.store.presentations, 'Again'));
  await a.ask('undo'); await a.d.save(); pc.sync(); assert.equal(pc.store.presentations.length, 5); await assert.rejects(a.ask('setSurfaces', []), /room's own computer/); await assert.rejects(a.ask('constructor'), /room's own computer/);
  // The look that is on, and the outputs, are the room's. What is put live here changes neither.
  const look = pc.store.show.lookID, other = pc.store.show.looks.find(l => l.id !== look)!; await a.ask('perform', { setLook: { _0: other.id } }); await a.ask('editShow', { screens: [] }); await a.d.save(); const o = pc.sync(); assert.equal(pc.store.show.lookID, look); assert.ok(o.result!.show.screens.length); assert.equal(JSON.parse(fs.readFileSync(path.join(pc.hub, 'show.json'), 'utf8')).lookID, look); assert.ok((await a.state()).show.screens.length);
  a.d.close(); pc.store.close(); fs.rmSync(dir, { recursive: true });
});
test('files: what is sent goes in once and is never written over, and only media is given', async () => {
  const dir = tmp(), pc = computer(dir), room = new Room(pc.hub), a = desk(dir, room), send = (name: string, b: Buffer) => a.d.take(name, Readable.from([b.subarray(0, 100), b.subarray(100)]) as AsyncIterable<Buffer>);
  const one = await send('../../IMG 1.png', PNG), two = await send('IMG 1.png', PNG), three = await send('IMG 1.png', Buffer.concat([PNG, Buffer.from('x')])); assert.equal(one.media[0].id, two.media[0].id); assert.deepEqual(fs.readdirSync(path.join(pc.hub, 'Media')).sort(), ['IMG 1 2.png', 'IMG 1.png']); assert.match(three.media[0].path, /IMG 1 2\.png$/);
  await assert.rejects(a.d.take('b.png', (async function* () { yield PNG; throw new Error('cut off'); })()), /cut off/); assert.equal(fs.readdirSync(path.join(pc.hub, 'Media')).length, 2); const t = await send('Made up.txt', Buffer.from('Verse 1\nLa la la\nLa la')); await a.d.save(); pc.sync(); assert.equal(song(pc.store.presentations, 'Made up').id, t.added[0]); assert.ok(fs.readFileSync((await pc.store.resolveMedia('C:\\elsewhere\\Media\\IMG 1.png')) ?? path.join(pc.hub, 'Media', 'IMG 1.png')).equals(PNG));
  fs.writeFileSync(path.join(pc.hub, 'secret.png'), 'x'); fs.writeFileSync(path.join(pc.hub, 'Media', 'notes.json'), 'x'); fs.symlinkSync('/etc/hostname', path.join(pc.hub, 'Media', 'link.png'));
  assert.ok(inMedia(pc.hub, 'C:\\Rooms\\Media\\IMG 1.png')); for (const p of [path.join(pc.hub, 'secret.png'), '/x/Media/../secret.png', '/x/Media/notes.json', '/x/Media/link.png', '/etc/hostname', '/x/Media/', 'x']) assert.equal(inMedia(pc.hub, p), undefined, p);
  a.d.close(); pc.store.close(); fs.rmSync(dir, { recursive: true });
});
test('only those who may change a room get its window', async () => {
  const dir = tmp(), pc = computer(dir), files = path.join(dir, 'files'); fs.mkdirSync(files); fs.writeFileSync(path.join(files, 'operator.js'), 'x'); fs.writeFileSync(path.join(files, 'KJV.json'), '{}'); const s = serve({ rooms: path.join(dir, 'share'), data: path.join(dir, 'data'), page: '', files, log() {} });
  await s.people.first(s.people.code, 'Ann', 'long enough', 'x'); await s.people.add({ name: 'Bob', password: 'long enough', rooms: [] }); await new Promise<void>(r => s.server.listen(0, '127.0.0.1', r)); const at = `http://127.0.0.1:${(s.server.address() as AddressInfo).port}`, id = new Room(pc.hub).id;
  const as = async (name: string) => ({ cookie: `stagehand=${await s.people.signIn(name, 'long enough', 'x')}` }), ann = await as('Ann'), bob = await as('Bob'), desk = `${at}/desk/${id}`, w = 'window=abcdefgh12', get = (u: string, headers = {}) => fetch(u, { headers }).then(r => { void r.body?.cancel(); return r.status; });
  assert.equal(await get(`${desk}/news?${w}`), 401); assert.equal(await get(`${desk}/news?${w}`, bob), 404); assert.equal(await get(`${at}/files/KJV.json`), 404); assert.equal(await get(`${at}/files/..%2f..%2fpeople.json`), 404); assert.equal(await get(`${at}/files/operator.js`), 200);
  await pc.store.saveNow(); fs.mkdirSync(path.join(pc.hub, 'Media'), { recursive: true }); fs.writeFileSync(path.join(pc.hub, 'Media', 'a.png'), PNG); const pic = `${desk}/file/${encodeURIComponent('/x/Media/a.png')}`; assert.equal(await get(pic), 401); assert.equal(await get(pic, bob), 404); assert.equal(await get(pic, ann), 200);
  const part = await fetch(pic, { headers: { ...ann, range: 'bytes=2-5' } }); assert.equal(part.status, 206); assert.ok(Buffer.from(await part.arrayBuffer()).equals(PNG.subarray(2, 6))); assert.match(part.headers.get('content-security-policy')!, /sandbox/); assert.equal(await get(pic, { ...ann, range: 'bytes=999999-' }), 416);
  const ask = (headers: Record<string, string>, body = JSON.stringify({ seq: 1, seen: 0, calls: [['undo', []]] })) => fetch(`${desk}/ask?${w}`, { method: 'POST', headers, body }).then(r => r.status);
  assert.equal(await ask({ ...ann, 'content-type': 'application/json' }), 410); const news = await fetch(`${desk}/news?${w}`, { headers: ann }); assert.equal(news.status, 200); assert.equal(await ask({ ...ann, 'content-type': 'application/json' }), 200);
  // A page from elsewhere can't send anything, and someone else with the window's number has nothing to do with it.
  assert.equal(await ask({ ...ann, 'content-type': 'text/plain' }), 403); assert.equal(await ask({ ...ann, 'content-type': 'application/json', origin: 'http://elsewhere.example' }), 403); assert.equal(await ask({ ...ann, 'content-type': 'application/json' }, '{"seq":"x"}'), 400); await s.people.set(s.people.list()[1].id, { rooms: [id] }); assert.equal(await ask({ ...bob, 'content-type': 'application/json' }), 410);
  void news.body?.cancel(); await s.close(); s.server.closeAllConnections(); s.server.close(); fs.rmSync(dir, { recursive: true });
});
