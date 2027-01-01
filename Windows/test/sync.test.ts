import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as M from '../src/core/model.ts';
import { Store } from '../src/main/store.ts';
import { round, type Outcome } from '../src/main/syncwork.ts';
import { merge, swap } from '../src/core/merge.ts';
import { historyOf, readHistory, sameFolder, wasFor, SYNC_MARK, writeHistory } from '../src/main/history.ts';
import { copyLibrary } from '../src/main/copy.ts';

function place() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sync-')), hub = path.join(dir, 'hub');
  const pc = (host: string) => { const store = new Store(path.join(dir, host)), base = historyOf(path.join(dir, 'history'), store.root); return { store, base, go: (sure = false) => {
    store.saveNow(); const sent = { show: store.show, presentations: store.presentations }, t = round({ hub, host, base, root: store.root, mediaDir: store.mediaDir, mine: structuredClone(sent), sure });
    if ('done' in t) { const o = t.done as Outcome, ids = new Map(o.ids); store.take(merge(swap(sent, ids), swap(sent, ids), o.result!, 'x')); store.saveNow(); writeHistory(base, store.root, { base: o.result!, stamp: o.stamp }); }
    return t; } }; };
  return { dir, hub, pc };
}
const media = (s: Store, name: string, bytes: string) => { const f = path.join(s.mediaDir, name); fs.writeFileSync(f, bytes); s.editShow({ media: [...s.show.media, M.mediaFromFile(`X:\\${path.basename(s.root)}\\Media\\${name}`)!] }); }; // as another computer would write it
const done = (t: object) => { assert.ok('done' in t, JSON.stringify(t).slice(0, 300)); return (t as { done: Outcome }).done; };

test('two computers keep in step, with their media', () => {
  const { dir, hub, pc } = place(), a = pc('A'), b = pc('B');
  media(a.store, 'loop.mp4', 'aaa'); media(a.store, 'same.png', 'from a'); media(b.store, 'same.png', 'other b');
  done(a.go()); const o = done(b.go()); assert.equal(o.copied.down, 2); assert.equal(o.copied.up, 1);
  assert.equal(b.store.presentations.length, a.store.presentations.length, 'the starter songs are not doubled');
  const shape = (s: Store) => s.presentations.map(p => [p.name, p.groups.length, ...p.groups.map(g => g.slides.length)]); assert.deepEqual(shape(b.store), shape(a.store)); assert.deepEqual(shape(b.store), shape(new Store(fs.mkdtempSync(path.join(dir, 'new-')))), 'nor their verses');
  done(a.go()); assert.equal(fs.readFileSync(path.join(a.store.mediaDir, 'same (B).png'), 'utf8'), 'other b'); assert.equal(fs.readFileSync(path.join(a.store.mediaDir, 'same.png'), 'utf8'), 'from a');
  assert.equal(a.store.show.media.length, 3); assert.equal(b.store.show.media.length, 3);
  const id = a.store.presentations[0].id; b.store.update({ ...b.store.presentations[0], name: 'Changed' }); done(b.go()); done(a.go()); assert.equal(a.store.presentations.find(p => p.id === id)?.name, 'Changed');
  // Nothing new writes nothing.
  const rev = fs.readFileSync(path.join(hub, 'sync.json'), 'utf8'); done(a.go()); done(b.go()); assert.equal(fs.readFileSync(path.join(hub, 'sync.json'), 'utf8'), rev);
  // The shared folder is a library any copy can open.
  const h = new Store(hub); assert.equal(h.presentations.length, a.store.presentations.length); assert.equal(h.unread, 0); fs.rmSync(dir, { recursive: true });
});
test('trouble with the shared folder never looks like a deletion', () => {
  const { dir, hub, pc } = place(), a = pc('A'); done(a.go()); const n = a.store.presentations.length, file = path.join(hub, 'Presentations', fs.readdirSync(path.join(hub, 'Presentations'))[0]), was = fs.readFileSync(file);
  fs.writeFileSync(file, '{ half'); assert.ok('failed' in a.go()); fs.writeFileSync(file, was);
  const show = path.join(hub, 'show.json'), had = fs.readFileSync(show); fs.writeFileSync(show, '{ half'); assert.ok('failed' in a.go()); assert.equal(fs.readFileSync(show, 'utf8'), '{ half', 'it is not started afresh'); fs.writeFileSync(show, had);
  fs.renameSync(hub, hub + '2'); assert.ok('failed' in a.go()); assert.ok(!fs.existsSync(hub), 'nothing new is started there'); fs.renameSync(hub + '2', hub);
  fs.writeFileSync(path.join(hub, 'sync.lock'), JSON.stringify({ host: 'B', pid: 1 })); assert.deepEqual(a.go(), { wait: 'B is syncing. This computer tries again in a moment.' });
  const old = new Date(Date.now() - 300_000); fs.utimesSync(path.join(hub, 'sync.lock'), old, old); done(a.go()); assert.ok(!fs.existsSync(path.join(hub, 'sync.lock')));
  assert.equal(a.store.presentations.length, n); fs.rmSync(dir, { recursive: true });
});
test('many deletions are asked about first', () => {
  const { dir, pc } = place(), a = pc('A'), b = pc('B'); for (let i = 0; i < 30; i++) a.store.update(M.presentation({ name: `Song ${i}` }));
  done(a.go()); done(b.go()); for (const p of b.store.presentations.filter(p => /^Song/.test(p.name))) b.store.delete(p.id, async () => {});
  assert.deepEqual(b.go(), { many: 30, here: true }, 'where they were deleted, before the shared library loses them'); done(b.go(true));
  assert.deepEqual(a.go(), { many: 30 }); assert.ok(a.store.presentations.length > 30); done(a.go(true)); assert.ok(a.store.presentations.length < 30);
  assert.equal(fs.readdirSync(path.join(a.store.root, 'Deleted')).length, 30); fs.rmSync(dir, { recursive: true });
});
test('another library opened on the same computer never empties the shared folder', () => {
  const { dir, hub, pc } = place(), blue = pc('blue'); for (let i = 0; i < 40; i++) blue.store.update(M.presentation({ name: `Blue ${i}` }));
  done(blue.go()); const there = () => fs.readdirSync(path.join(hub, 'Presentations')).filter(f => /^Blue/.test(f)).length; assert.equal(there(), 40);
  // Even pointed at the wrong shared folder, the other library has no history with it, so nothing there is taken for deleted.
  const yellow = pc('yellow'); assert.notEqual(yellow.base, blue.base); done(yellow.go()); assert.equal(there(), 40);
  // Nor when its folder is put where the first one was.
  const spare = pc('spare'); done(spare.go()); spare.store.close(); fs.rmSync(spare.store.root, { recursive: true }); const fresh = pc('spare'); assert.equal(fresh.base, spare.base); done(fresh.go()); assert.equal(there(), 40);
  fs.rmSync(dir, { recursive: true });
});
test('a history is only for the library it was written for', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'history-')), lib = path.join(dir, 'a'), file = historyOf(path.join(dir, 'h'), lib); fs.mkdirSync(lib);
  const h = { base: { show: {} as M.ShowConfig, presentations: [] }, stamp: { id: 'x', rev: 'y' } }; assert.equal(readHistory(file, lib), undefined);
  writeHistory(file, lib, h); assert.deepEqual(readHistory(file, lib), h); const older = fs.readFileSync(path.join(lib, SYNC_MARK));
  writeHistory(file, lib, h); assert.deepEqual(readHistory(file, lib), h); fs.writeFileSync(path.join(lib, SYNC_MARK), older); assert.equal(readHistory(file, lib), undefined, 'an older copy of the folder');
  assert.ok(sameFolder(lib + path.sep, lib)); assert.ok(!sameFolder(lib, lib + 'b')); assert.equal(historyOf('h', lib + path.sep), historyOf('h', lib));
  await copyLibrary(lib, path.join(dir, 'copy'), [SYNC_MARK]); assert.ok(!fs.existsSync(path.join(dir, 'copy', SYNC_MARK)), 'a copy starts afresh'); fs.rmSync(dir, { recursive: true });
});
test('a shared folder chosen before libraries were noted is only kept for the library it was used with', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'was-')), f = path.join(dir, 'sync-base.json'), l = (...n: number[]) => n.map(x => ({ id: `p${x}` })); assert.ok(wasFor(f, l(1)), 'it never synced');
  fs.writeFileSync(f, JSON.stringify({ base: { presentations: l(1, 2, 3, 4) } })); assert.ok(wasFor(f, l(1, 2, 3, 9))); assert.ok(!wasFor(f, l(1, 9))); assert.ok(!wasFor(f, [])); fs.rmSync(dir, { recursive: true });
});
