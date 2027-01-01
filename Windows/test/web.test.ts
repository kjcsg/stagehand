import assert from 'node:assert/strict';
import fs from 'node:fs';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { merge } from '../src/core/merge.ts';
import * as M from '../src/core/model.ts';
import { historyOf, writeHistory } from '../src/main/history.ts';
import { Store } from '../src/main/store.ts';
import { round } from '../src/main/syncwork.ts';
import { People } from '../src/web/people.ts';
import { Room } from '../src/web/room.ts';
import { serve } from '../src/web/server.ts';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'web-'));
/** A room's own computer, and its shared folder. */
function computer(dir: string, name: string) {
  const store = new Store(path.join(dir, 'pc', name)), hub = path.join(dir, 'share', name, 'Stagehand sync'), base = historyOf(path.join(dir, 'h'), store.root); fs.mkdirSync(path.dirname(hub), { recursive: true });
  const sync = () => { store.saveNow(); const sent = { show: store.show, presentations: store.presentations }, t = round({ hub, host: name, base, root: store.root, mediaDir: store.mediaDir, mine: structuredClone(sent) }); assert.ok('done' in t, JSON.stringify(t).slice(0, 200)); const o = t.done; store.take(merge(sent, sent, o.result!, 'x')); store.saveNow(); writeHistory(base, store.root, { base: o.result!, stamp: o.stamp }); };
  sync(); return { store, hub, sync };
}
const titles = (l: { title: string }[]) => l.map(i => i.title);
test('a service changed on the page reaches the computer, together with what was changed there', async () => {
  const dir = tmp(), pc = computer(dir, 'Blue Hall'), r = new Room(pc.hub), id = r.overview().services[0].id, was = titles(r.service(id).items), item = (t: string) => r.service(id).items.find(i => i.title === t)!.id; assert.equal(r.name, 'Blue Hall'); assert.equal(r.overview().songs.length, 5);
  assert.deepEqual(was, ['Pre-service', 'Welcome', 'Worship', 'Holy, Holy, Holy', 'Amazing Grace', 'Message', 'Sermon', 'Response', 'Doxology']);
  await r.change({ do: 'move', service: id, item: item('Amazing Grace'), after: item('Worship') }); await r.change({ do: 'add', service: id, heading: 'Offering', after: item('Sermon') }); const dox = item('Doxology'); await r.change({ do: 'remove', service: id, item: dox });
  await r.change({ do: 'move', service: id, item: item('Welcome') }); await r.change({ do: 'heading', service: id, item: item('Message'), text: 'Teaching' });
  // Meanwhile somebody works on the same service at the computer.
  pc.store.editShow({ playlists: pc.store.show.playlists.map(p => (p.id === id ? { ...p, items: [...p.items, M.header('Lunch')] } : p)) }); pc.sync(); pc.sync();
  const now = ['Welcome', 'Pre-service', 'Worship', 'Amazing Grace', 'Holy, Holy, Holy', 'Teaching', 'Sermon', 'Offering', 'Response', 'Lunch'], got = pc.store.show.playlists[0].items.map(i => i.kind.header?._0 ?? pc.store.presentations.find(p => p.id === i.kind.presentation?._0)!.name);
  assert.deepEqual([...got].sort(), [...now].sort()); assert.deepEqual(got.filter(x => x !== 'Lunch'), now.slice(0, -1)); assert.deepEqual(titles(r.service(id).items), got);
  await r.change({ do: 'restore', service: id, item: dox }); assert.equal(titles(r.service(id).items)[titles(r.service(id).items).indexOf('Response') + 1], 'Doxology'); await assert.rejects(r.change({ do: 'restore', service: id, item: dox }), /can't be put back/);
  const made = await r.change({ do: 'new', name: ' Next\nweek ', date: '2030-01-06', like: id }), copy = r.service(made.service); assert.equal(copy.name, 'Next week'); assert.deepEqual(titles(copy.items), titles(r.service(id).items)); assert.ok(copy.items.every(i => !r.service(id).items.some(x => x.id === i.id)));
  pc.sync(); assert.equal(pc.store.show.playlists.length, 2); assert.equal(pc.store.presentations.length, 5); assert.ok(!fs.existsSync(path.join(pc.hub, 'sync.lock')));
  assert.deepEqual(r.find('wretch SAVED'), [pc.store.presentations.find(p => p.name === 'Amazing Grace')!.id]); assert.deepEqual(r.find(' '), []); assert.ok(r.song(pc.store.presentations.find(p => p.name === 'Amazing Grace')!.id).slides[0].text.startsWith('Amazing grace'));
  fs.rmSync(dir, { recursive: true });
});
test('a room that is busy, broken or newer is left alone', async () => {
  const dir = tmp(), pc = computer(dir, 'Blue Hall'), r = new Room(pc.hub), id = r.overview().services[0].id, lock = path.join(pc.hub, 'sync.lock'), rev = r.version();
  fs.writeFileSync(lock, JSON.stringify({ host: 'Hall PC', pid: 1 })); await assert.rejects(r.change({ do: 'add', service: id, heading: 'x' }, 300), /Hall PC is syncing/); const waits = r.change({ do: 'add', service: id, heading: 'Waited' }); setTimeout(() => fs.rmSync(lock), 500); await waits; assert.ok(titles(r.service(id).items).includes('Waited')); assert.notEqual(r.version(), rev);
  for (const c of [{ do: 'add', service: id, presentation: 'none' }, { do: 'add', service: id, heading: ' ' }, { do: 'move', service: id, item: 'none' }, { do: 'name', service: 'none', name: 'x' }, { do: 'new', name: 'x', date: 'soon' }, { do: 'drop', service: id, item: r.service(id).items[0].id }]) await assert.rejects(r.change(c as never)); assert.ok(!fs.existsSync(lock));
  const song = path.join(pc.hub, 'Presentations', 'Sermon.json'), good = fs.readFileSync(song); fs.writeFileSync(song, '{ half'); await assert.rejects(r.change({ do: 'add', service: id, heading: 'x' }), /couldn't be read/); assert.equal(fs.readFileSync(song, 'utf8'), '{ half'); fs.writeFileSync(song, good);
  const note = path.join(pc.hub, 'sync.json'), n = JSON.parse(fs.readFileSync(note, 'utf8')); fs.writeFileSync(note, JSON.stringify({ ...n, format: 99 })); await assert.rejects(r.change({ do: 'add', service: id, heading: 'x' }), /newer version/);
  fs.renameSync(pc.hub, pc.hub + '2'); await assert.rejects(r.change({ do: 'add', service: id, heading: 'x' }), /reached/); assert.ok(!fs.existsSync(pc.hub), 'nothing is started there'); fs.rmSync(dir, { recursive: true });
});
test('people sign in, and only reach their own rooms', async () => {
  const dir = tmp(); computer(dir, 'Blue Hall'); computer(dir, 'Green Room'); const data = path.join(dir, 'data'), said: string[] = [], { server, people } = serve({ rooms: path.join(dir, 'share'), data, page: '<p>page', log: t => said.push(t) }); await new Promise<void>(r => server.listen(0, '127.0.0.1', r)); const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const ask = async (p: string, body?: object, cookie = '', more: Record<string, string> = {}) => { const r = await fetch(base + p, { method: body ? 'POST' : 'GET', body: body && JSON.stringify(body), headers: { ...(body ? { 'content-type': 'application/json' } : {}), cookie, ...more } }); return { code: r.status, set: r.headers.get('set-cookie') ?? '', j: (await r.json().catch(() => undefined)) as any }; }, jar = (r: { set: string }) => r.set.split(';')[0];
  assert.ok(said[0].includes(people.code)); assert.deepEqual((await ask('/api/me')).j, { fresh: true }); assert.equal((await ask('/api/first', { code: 'wrong', name: 'Ann', password: 'long enough' })).code, 401); assert.equal((await ask('/api/first', { code: people.code, name: 'Ann', password: 'short' })).code, 400);
  const first = await ask('/api/first', { code: people.code, name: 'Ann', password: 'long enough' }), ann = jar(first); assert.match(first.set, /HttpOnly; SameSite=Strict/); assert.deepEqual(first.j.rooms.map((r: any) => r.name), ['Blue Hall', 'Green Room']); assert.equal((await ask('/api/first', { code: people.code, name: 'Eve', password: 'long enough' })).code, 403);
  const [blue, green] = first.j.rooms.map((r: any) => r.id); assert.equal((await ask('/api/people', { name: 'Bob', password: 'bobs password', rooms: [green] }, ann)).code, 200); assert.equal((await ask('/api/people', { name: 'bob', password: 'bobs password', rooms: [] }, ann)).code, 400);
  const bob = jar(await ask('/api/in', { name: 'BOB', password: 'bobs password' })); assert.deepEqual((await ask('/api/me', undefined, bob)).j.rooms.map((r: any) => r.name), ['Green Room']);
  const id = (await ask(`/api/room/${green}`, undefined, bob)).j.services[0].id; assert.equal((await ask(`/api/room/${green}/change`, { do: 'add', service: id, heading: 'Hi' }, bob)).code, 200);
  for (const p of [`/api/room/${blue}`, `/api/room/${blue}/version`, `/api/room/${blue}/find?q=grace`, `/api/room/${blue}/service/x`]) assert.equal((await ask(p, undefined, bob)).code, 404); assert.equal((await ask(`/api/room/${blue}/change`, { do: 'new', name: 'x', date: '2030-01-01' }, bob)).code, 404); assert.equal((await ask('/api/people', undefined, bob)).code, 403); assert.equal((await ask(`/api/room/${green}`)).code, 401);
  // A page from somewhere else can't use somebody's sign-in.
  assert.equal((await ask(`/api/room/${green}/change`, { do: 'add', service: id, heading: 'x' }, bob, { origin: 'http://elsewhere.example' })).code, 403); assert.equal((await ask(`/api/room/${green}/change`, { do: 'add', service: id, heading: 'x' }, bob, { 'content-type': 'text/plain' })).code, 403); assert.equal((await ask('/api/room/%E0%A4%A')).code, 401); assert.equal((await ask('/api/room/%E0%A4%A', undefined, bob)).code, 400);
  const list = (await ask('/api/people', undefined, ann)).j, bobs = list.people.find((p: any) => p.name === 'Bob').id; assert.ok(!JSON.stringify(list).includes('hash')); assert.equal((await ask(`/api/people/${list.me}`, { admin: false }, ann)).code, 400); await ask(`/api/people/${bobs}`, { password: 'another password' }, ann); assert.equal((await ask(`/api/room/${green}`, undefined, bob)).code, 401, 'a new password signs out'); await ask(`/api/people/${bobs}`, { remove: true }, ann); assert.equal((await ask('/api/in', { name: 'Bob', password: 'another password' })).code, 401);
  const kept = fs.readFileSync(path.join(data, 'people.json'), 'utf8'); assert.ok(!kept.includes('long enough') && !kept.includes(ann.split('=')[1])); assert.equal(new People(data).who(ann.split('=')[1])?.name, 'Ann', 'still signed in after a restart');
  for (let i = 0; i < 5; i++) await ask('/api/in', { name: 'Ann', password: 'nope nope' }); assert.equal((await ask('/api/in', { name: 'Ann', password: 'long enough' })).code, 429); await ask('/api/out', {}, ann); assert.equal((await ask('/api/people', undefined, ann)).code, 401);
  server.closeAllConnections(); server.close(); fs.rmSync(dir, { recursive: true });
});
