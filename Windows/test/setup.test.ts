import assert from 'node:assert/strict';
import { test } from 'node:test';
import { asWindows, readSetup, shareable } from '../src/core/setup.ts';

const region = (screenID: string, x = 0, w = 1920) => ({ screenID, name: screenID, x, y: 0, w, h: 1080 });
const old = { surfaces: [{ id: 'A', name: 'Projectors', kind: 'display', on: true, width: 1920, height: 1080, fps: 60, keying: 'keyfill', regions: [region('s1')], display: { id: 5, name: 'One', width: 1920, height: 1080 }, keyDisplay: { id: 6, name: 'Two', width: 1920, height: 1080 }, tint: { brightness: 1 } }, { id: 'B', name: 'Wall', kind: 'ndi', on: true, width: 2304, height: 960, fps: 60, keying: 'alpha', regions: [region('s2', 0, 1152), region('s3', 1152, 1152)], delay: 250, sound: true }], screensOff: ['s3'], prefs: { videoVolume: 0.5, musicVolume: 1, device: 'D', sync: { folder: 'X:\\shared', auto: true }, ai: { full: true }, control: { onyx: { host: '192.0.2.1' } } }, rooms: [{ id: 'r', name: 'Blue Hall' }], room: 'r' };

test('a setup is read from a file, and from the settings of an earlier version', () => {
  const s = readSetup(JSON.stringify(old), 'file'); assert.equal(s.name, 'Blue Hall'); assert.deepEqual(s.surfaces, old.surfaces); assert.deepEqual(s.screensOff, ['s3']); assert.equal(s.prefs.sync, undefined); assert.equal(s.prefs.ai, undefined); assert.equal(s.prefs.videoVolume, 0.5);
  assert.deepEqual(readSetup(JSON.stringify(s), 'file'), s);
  for (const bad of ['nonsense', '{}', '[]', '{"surfaces":[]}', '{"stagehandSetup":1,"surfaces":[{"id":"x"}]}', JSON.stringify({ ...s, stagehandSetup: 2 })]) assert.throws(() => readSetup(bad, 'file'));
  assert.equal(shareable(old.prefs as never).sync, undefined);
});
test('on another computer every output is a window of the same shape', () => {
  const [a, b] = asWindows(readSetup(JSON.stringify(old), '').surfaces);
  assert.deepEqual([a.kind, a.keying, a.display, a.keyDisplay, a.tint], ['window', 'keyfill', undefined, undefined, undefined]);
  assert.deepEqual([b.kind, b.keying, b.width, b.height, b.regions.length, b.delay, b.sound], ['window', 'none', 2304, 960, 2, 250, undefined]);
});
