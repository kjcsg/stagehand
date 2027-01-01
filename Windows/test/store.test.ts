import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as M from '../src/core/model.ts';
import { Store, otherHolder } from '../src/main/store.ts';

const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'screens-'));
const files = (r: string) => fs.readdirSync(path.join(r, 'Presentations')).sort();
const bin = async (f: string) => fs.rmSync(f);

test('a new library starts with the starter songs and reads back the same', () => {
  const root = temp(), a = new Store(root), b = new Store(root);
  assert.equal(a.presentations.length, 5); assert.deepEqual(b.show, a.show); assert.deepEqual(b.presentations, a.presentations);
});

test('names are safe on Windows, never clash, and renaming moves the file', () => {
  const root = temp(), s = new Store(root);
  for (const name of ['What? A "Song": Yes/No', 'CON', 'amazing grace', 'Dots...']) s.update(M.presentation({ name }));
  s.saveNow();
  for (const f of ['What- A -Song-- Yes-No.json', '_CON.json', 'amazing grace 2.json', 'Dots.json']) assert.ok(files(root).includes(f), f);
  const p = s.presentations.find(x => x.name === 'Doxology')!;
  s.update({ ...p, name: 'Praise God' }); s.saveNow();
  assert.ok(files(root).includes('Praise God.json')); assert.ok(!files(root).includes('Doxology.json'));
});

test('damaged files are kept, never written over', () => {
  const root = temp(); new Store(root);
  fs.writeFileSync(path.join(root, 'show.json'), '{"themes": [');
  fs.writeFileSync(path.join(root, 'Presentations', 'Sermon.json'), 'oops');
  const s = new Store(root);
  assert.equal(s.problems.length, 2);
  assert.ok(fs.readdirSync(root).some(f => f.startsWith('show.unreadable-')));
  assert.equal(fs.readFileSync(path.join(root, 'Presentations', 'Sermon.json'), 'utf8'), 'oops');
  // A new presentation by that name must not take the damaged file's place.
  s.update(M.presentation({ name: 'Sermon' })); s.saveNow();
  assert.equal(fs.readFileSync(path.join(root, 'Presentations', 'Sermon.json'), 'utf8'), 'oops');
});

test('undo and redo cover edits and deletes, and leave the live look alone', async () => {
  const root = temp(), s = new Store(root), p = s.presentations[0], items = s.show.playlists[0].items.length;
  s.delete(p.id, bin);
  assert.equal(s.show.playlists[0].items.length, items - 1); assert.equal(files(root).length, 4);
  s.editShow({ lookID: s.show.looks[1].id }, false);
  s.undo(); s.saveNow();
  assert.equal(files(root).length, 5); assert.equal(s.show.playlists[0].items.length, items); assert.equal(s.show.lookID, s.show.looks[1].id);
  s.redo(); s.saveNow();
  assert.equal(files(root).length, 4);
});

test('a library opened without saving is never touched', () => {
  const root = temp(); new Store(root);
  const before = files(root).map(f => fs.statSync(path.join(root, 'Presentations', f)).mtimeMs), s = new Store(root, true);
  s.update({ ...s.presentations[0], name: 'Changed' }); s.saveNow(); s.lock(); s.close();
  assert.deepEqual(files(root).map(f => fs.statSync(path.join(root, 'Presentations', f)).mtimeMs), before);
  assert.ok(!fs.existsSync(path.join(root, '.cuescreens-open')));
});

test('the lock says who has it', () => {
  const root = temp(), s = new Store(root), lock = path.join(root, '.cuescreens-open');
  s.lock(); assert.equal(otherHolder(root), undefined); s.close(); assert.ok(!fs.existsSync(lock));
  fs.writeFileSync(lock, JSON.stringify({ host: 'Booth Mac', pid: 1, at: Date.now() / 1000 })); assert.equal(otherHolder(root), 'Booth Mac');
  fs.writeFileSync(lock, JSON.stringify({ host: 'Booth Mac', pid: 1, at: Date.now() / 1000 - 600 })); assert.equal(otherHolder(root), undefined);
});

test('media from a Mac library is found in this one', async () => {
  const root = temp(), s = new Store(root), f = path.join(root, 'loop.mp4');
  fs.mkdirSync(path.join(s.mediaDir, 'Loops')); fs.writeFileSync(path.join(s.mediaDir, 'Loops', 'sky.mp4'), 'x'); fs.writeFileSync(f, 'y');
  assert.equal(await s.resolveMedia('/Users/booth/Documents/CueScreens/Media/Loops/sky.mp4'), path.join(s.mediaDir, 'Loops', 'sky.mp4'));
  assert.equal(await s.resolveMedia('/Users/booth/Media/../../show.json'), undefined);
  const a = s.addMedia(f); assert.equal(a, path.join(s.mediaDir, 'loop.mp4')); assert.equal(s.addMedia(f), a); assert.equal(s.addMedia(a), a);
  fs.writeFileSync(f, 'z'); assert.equal(s.addMedia(f), path.join(s.mediaDir, 'loop 2.mp4'));
});

test('a backup made by hand comes back, and the library before it is kept', () => {
  const s = new Store(temp()), n = s.presentations.length, b = s.backupNow();
  s.update(M.presentation({ name: 'Later' })); s.editShow({ timers: [] });
  s.restoreBackup(b.name);
  assert.equal(s.presentations.length, n); assert.ok(s.show.timers.length);
  assert.ok(s.backups().some(x => x.name.includes('before restore')));
  s.undo(); assert.ok(s.presentations.some(p => p.name === 'Later'));
  s.close();
});
