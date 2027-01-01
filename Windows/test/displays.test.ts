import { test } from 'node:test';
import assert from 'node:assert/strict';
import { choose, portOf, single, targets } from '../src/core/displays.ts';

const d = (id: number, port?: string, name = 'Card HDMI') => ({ id, name, width: 1920, height: 1080, ...(port ? { port } : {}) });
test('twins are told apart by their connector, whatever number they have', () => {
  const fill = d(1, 'a&1'), key = d(2, 'a&2'), now = [d(1, 'a&2'), d(2, 'a&1'), d(3, 'a&3', 'Stage')];
  assert.equal(choose(fill, now, [key])!.port, 'a&1'); assert.equal(choose(key, now, [fill])!.port, 'a&2');
  // The fill is unplugged: it waits, and doesn't go out on the key's connector.
  assert.equal(choose(fill, [d(1, 'a&2')], [key]), undefined); assert.equal(choose(key, [d(1, 'a&2')], [fill])!.port, 'a&2');
  // Moved to a connector nothing else uses, or chosen before connectors were known.
  assert.equal(choose(fill, [d(9, 'a&7'), d(2, 'a&2')], [key])!.id, 9); assert.equal(choose(d(1), now)!.id, 1); assert.equal(choose(d(8), [d(5, 'x')])!.id, 5); assert.equal(choose(d(8), now), undefined);
  // Something else is on that connector now.
  assert.equal(choose(fill, [d(4, 'a&1', 'Projector')]), undefined);
});
test('what Windows says about its displays is read', () => {
  const paths = Buffer.alloc(144), modes = Buffer.alloc(128);
  paths.writeUInt32LE(1, 12); paths.writeUInt32LE(77, 20); paths.writeUInt32LE(4352, 28); paths.writeUInt32LE(0xffffffff, 72 + 12);
  modes.writeUInt32LE(2, 0); modes.writeUInt32LE(1, 64); modes.writeUInt32LE(1920, 80); modes.writeUInt32LE(1080, 84); modes.writeInt32LE(-1920, 92); modes.writeInt32LE(40, 96);
  const [t, ...more] = targets(paths, modes, 2, 2); assert.equal(more.length, 0); assert.deepEqual([t.id, t.x, t.y, t.w, t.h, t.adapter[0]], [4352, -1920, 40, 1920, 1080, 77]);
  assert.equal(portOf('\\\\?\\DISPLAY#BMD0001#5&2F3A1b&0&UID4352#{e6f07b5f-ee97-4a90-b076-33f57bf4eaa7}'), '5&2f3a1b&0&uid4352'); assert.equal(portOf(''), undefined);
});
test('a name two displays share is not used to tell them apart', () => {
  assert.deepEqual([...single([[1, 'a'], [2, 'b'], [3, undefined]])], [[1, 'a'], [2, 'b']]);
  assert.deepEqual([...single([[1, 'a'], [2, 'a'], [3, 'c']])], [[3, 'c']]);
});
