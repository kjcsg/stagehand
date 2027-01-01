import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import type { Surface } from '../src/core/api.ts';
import { addRoom, enter, fitting, lookFor, nameOf, openRoom, roomFolder, withLibrary, withShared, type Rooms } from '../src/main/rooms.ts';

const surface = (id: string): Surface => ({ id, name: id, kind: 'display', on: true, width: 1, height: 1, fps: 60, keying: 'none', regions: [{ screenID: `${id}-screen`, x: 0, y: 0, w: 1, h: 1 }] });
const sync = (folder: string, library: string) => ({ folder, auto: true, library });
test('what a computer had before rooms becomes its first one, as it was', () => {
  const s: Rooms = { library: '/blue', surfaces: [surface('a')], screensOff: ['x'], prefs: { videoVolume: 1, musicVolume: 0.5, sync: sync('/share/Blue Hall/Church Screens sync', '/blue') } }, was = structuredClone(s);
  assert.equal(openRoom(s).name, 'Blue Hall'); const { rooms, room, ...rest } = s; assert.deepEqual(rest, was); assert.equal(rooms!.length, 1); assert.equal(openRoom(s).id, room);
  assert.equal(openRoom({ surfaces: [], screensOff: [], prefs: { videoVolume: 1, musicVolume: 1 } }).name, 'Main room');
});
test('opening a room changes its library, shared folder and outputs together, and back', () => {
  const s: Rooms = { surfaces: [surface('a')], screensOff: ['x'], prefs: { videoVolume: 1, musicVolume: 0.5, soundDevice: 'd', sync: sync('/share/Main', '/docs/Stagehand'), copyFolder: '/copy' } }, one = openRoom(s), two = addRoom(s, 'Yellow', { library: '/yellow', prefs: { sync: sync('/share/Yellow', '/yellow') } });
  assert.equal(withLibrary(s, '/yellow'), two); assert.equal(withShared(s, '/share/Yellow'), two); assert.equal(addRoom(s, 'yellow', { library: '/y2' }).name, 'yellow 2');
  s.open = two.id; enter(s, two.id, '/docs/Stagehand');
  assert.deepEqual([s.library, s.room, s.open, s.surfaces, s.screensOff], ['/yellow', two.id, undefined, [], []]); assert.deepEqual(s.prefs, { videoVolume: 1, musicVolume: 0.5, soundDevice: 'd', sync: sync('/share/Yellow', '/yellow') });
  s.prefs.musicVolume = 0.2; enter(s, one.id, '/yellow'); assert.equal(s.library, '/docs/Stagehand'); assert.deepEqual(s.surfaces, [surface('a')]); assert.deepEqual(s.screensOff, ['x']);
  assert.deepEqual(s.prefs, { videoVolume: 1, musicVolume: 0.2, soundDevice: 'd', sync: sync('/share/Main', '/docs/Stagehand'), copyFolder: '/copy' });
  const same = structuredClone(s); enter(s, 'gone', '/x'); assert.deepEqual(s, same, 'one that is no longer there changes nothing');
});
test('shared rooms are found a few folders down', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rooms-')), put = (...p: string[]) => { const d = path.join(dir, ...p); fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, 'sync.json'), '{}'); fs.writeFileSync(path.join(d, 'show.json'), '{}'); return d; };
  const y = put('Stagehand', 'Yellow', 'Stagehand sync'), c = put('Blue Hall', 'Church Screens sync'); put('a', 'b', 'c', 'd'); fs.mkdirSync(path.join(dir, 'Backups'));
  assert.deepEqual(await lookFor(dir), { rooms: [{ folder: c, name: 'Blue Hall' }, { folder: y, name: 'Yellow' }], all: true }); assert.deepEqual((await lookFor(y)).rooms, [{ folder: y, name: 'Yellow' }]); assert.equal((await lookFor(dir, 1)).all, false);
  await assert.rejects(lookFor(path.join(dir, 'gone'))); assert.equal(nameOf(path.join(dir, 'Green')), 'Green');
  const a = roomFolder(dir, 'Yellow: 1'), b = roomFolder(dir, 'Yellow: 1'); assert.equal(path.basename(a), 'Yellow- 1'); assert.equal(path.basename(b), 'Yellow- 1 2');
  fs.writeFileSync(path.join(a, 'show.json'), JSON.stringify({ screens: [{ id: 'a-screen' }] })); assert.deepEqual(fitting([surface('a'), surface('b')], a).map(o => o.id), ['a']); assert.deepEqual(fitting([surface('a')], b), []);
  fs.rmSync(dir, { recursive: true });
});
