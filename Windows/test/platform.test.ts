import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import * as M from '../src/core/model.ts';
import { GUIDE } from '../src/core/guide.ts';
import { command, copies, forMac, safeName, safePath } from '../src/core/platform.ts';
import { walls, type Spot } from '../src/core/wall.ts';
import { resolveIn, Store } from '../src/main/store.ts';
import { askNames, askSpaces } from '../src/main/spaces.ts';
import { round } from '../src/main/syncwork.ts';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'mac-'));
test('a Mac uses Command for shortcuts and Option to copy', () => {
  const k = { ctrlKey: false, metaKey: false, altKey: false };
  assert.ok(command({ ...k, metaKey: true }, true) && !command({ ...k, ctrlKey: true }, true) && command({ ...k, ctrlKey: true }, false) && !command({ ...k, metaKey: true }, false));
  assert.ok(copies({ ...k, altKey: true }, true) && !copies({ ...k, ctrlKey: true }, true) && copies({ ...k, ctrlKey: true }, false));
  assert.doesNotMatch(forMac(GUIDE), /Ctrl|\bAlt\b|from Windows/); assert.match(forMac('and holding Ctrl copies them'), /Option/);
});
test('names that only a Mac would take are changed', () => {
  assert.equal(safeName('What? 1:2 "x".'), 'What- 1-2 -x-'); assert.equal(safeName('Está'.normalize('NFD')), 'Está'.normalize('NFC')); assert.equal(safeName('con.mp4'), '_con.mp4'); assert.equal(safePath('a:b/c?.png'), 'a-b/c-.png'); assert.equal(safePath('Loops/plain one.mp4'), 'Loops/plain one.mp4');
});
test('each display gets its own window where a window cannot cross displays', () => {
  const d = (id: number, x: number): Spot => ({ id, x, y: 0, width: 1920, height: 1080, scale: 1 });
  assert.equal(walls([d(1, 0), d(2, 1920)], [[1, 2]]).length, 1); assert.equal(walls([d(1, 0), d(2, 1920)], [[1, 2]], true).length, 2);
});
test('a file is found however its accents are written, and renaming a song never deletes it', () => {
  const dir = tmp(), nfd = 'Está.png'.normalize('NFD'); fs.writeFileSync(path.join(dir, nfd), 'x');
  assert.ok(resolveIn(dir, 'C:/Users/x/Media/' + nfd.normalize('NFC'))); assert.ok(resolveIn(dir, 'C:/Users/x/Media/' + nfd));
  const s = new Store(path.join(dir, 'lib')), p = M.presentation({ name: 'Está?' }); s.update(p); s.saveNow();
  s.update({ ...s.presentations.find(x => x.id === p.id)!, name: 'Está-' }); s.saveNow(); s.close();
  assert.ok(new Store(path.join(dir, 'lib')).presentations.some(x => x.id === p.id)); fs.rmSync(dir, { recursive: true });
});
test('hidden twins a Mac leaves on a share are not songs', () => {
  const dir = tmp(), s = new Store(dir); s.saveNow(); s.close(); const f = fs.readdirSync(path.join(dir, 'Presentations'))[0];
  fs.writeFileSync(path.join(dir, 'Presentations', '._' + f), Buffer.from([0, 5, 22, 7])); const t = new Store(dir); assert.equal(t.unread, 0);
  const b = t.backupNow(); t.restoreBackup(b.name); assert.equal(t.presentations.length, s.presentations.length); fs.rmSync(dir, { recursive: true });
});
test('media named on a Mac reaches a Windows computer', { skip: process.platform === 'win32' }, () => {
  const dir = tmp(), hub = path.join(dir, 'hub'), s = new Store(path.join(dir, 'mac')), f = path.join(s.mediaDir, 'Loop 16:9?.mp4'); fs.writeFileSync(f, 'loop');
  s.editShow({ media: [...s.show.media, M.mediaFromFile(f)!] }); s.saveNow();
  const t = round({ hub, root: s.root, host: 'Mac', base: path.join(dir, 'base.json'), mediaDir: s.mediaDir, mine: { show: s.show, presentations: s.presentations } }); assert.ok('done' in t, JSON.stringify(t).slice(0, 200));
  assert.deepEqual(fs.readdirSync(path.join(hub, 'Media')), ['Loop 16-9-.mp4']); assert.ok((t as any).done.result.show.media.some((m: M.MediaRef) => m.path.endsWith('/Media/Loop 16-9-.mp4'))); assert.ok(fs.existsSync(f), 'the first one stays');
  const add = path.join(dir, 'a:b.png'); fs.writeFileSync(add, 'x'); assert.equal(path.basename(s.addMedia(add)), 'a-b.png'); fs.rmSync(dir, { recursive: true });
});
test('a Mac says whether its displays have separate Spaces', { skip: process.platform !== 'darwin' }, async t => {
  const r = askSpaces((await import('koffi')).default as never); t.diagnostic(`separate: ${r}`);
  // The same question, asked by the Mac's own scripting.
  assert.equal(String(r), execFileSync('/usr/bin/osascript', ['-l', 'JavaScript', '-e', "ObjC.import('AppKit'); $.NSScreen.screensHaveSeparateSpaces"], { encoding: 'utf8' }).trim());
});
test('a Mac gives its display a lasting name', { skip: process.platform !== 'darwin' }, async () => {
  const koffi = (await import('koffi')).default as any, main = koffi.load('/System/Library/Frameworks/CoreGraphics.framework/CoreGraphics').func('uint32_t CGMainDisplayID()')(), name = askNames(koffi);
  assert.match(name(main) ?? '', /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/); assert.equal(name(main), name(main)); assert.equal(name(0xfffffff0), undefined);
});
