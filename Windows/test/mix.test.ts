import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Mixer, mixOf, pin } from '../src/core/mix.ts';

test('corners go where they are put', () => {
  assert.equal(pin(undefined, 100, 100), undefined);
  assert.equal(pin([[0, 0], [0, 0], [0, 0], [0, 0]], 100, 100), undefined);
  const c: [number, number][] = [[0.1, 0.05], [-0.02, 0.1], [0, -0.2], [0.05, 0]], m = pin(c, 1920, 1080)!.slice(9, -1).split(',').map(Number);
  const at = (x: number, y: number) => { const w = m[3] * x + m[7] * y + 1; return [(m[0] * x + m[4] * y + m[12]) / w, (m[1] * x + m[5] * y + m[13]) / w]; };
  [[0, 0], [1, 0], [1, 1], [0, 1]].forEach(([x, y], i) => { const [a, b] = at(x * 1920, y * 1080); assert.ok(Math.abs(a - (x + c[i][0]) * 1920) < 0.01 && Math.abs(b - (y + c[i][1]) * 1080) < 0.01); });
  assert.equal(pin([[0, 0], [-0.9, 0.9], [0, 0], [0, 0]], 100, 100), undefined, 'inside out');
});
test('sound of two windows is added up, and one that stops is not waited for', () => {
  const out: Float32Array[] = [], m = new Mixer(p => out.push(p)), piece = (v: number) => new Float32Array(4).fill(v);
  m.add('a', piece(1), 0); m.add('b', piece(2), 1); assert.equal(out.length, 1);
  m.add('a', piece(1), 20); assert.equal(out.length, 2, 'joined in after the first'); assert.deepEqual([...out[1]], [3, 3, 3, 3]);
  m.add('a', piece(1), 400); assert.equal(out.length, 3); assert.equal(out[2][0], 1);
});
test('sound goes straight out unless something is asked of it', () => {
  const p = { videoVolume: 1, musicVolume: 1 }, o = (x: object) => [{ kind: 'ndi', on: true, ...x }] as never;
  assert.equal(mixOf(p, o({}), true, 'video'), undefined);
  assert.equal(mixOf(p, o({ sound: true }), false, 'video'), undefined);
  assert.equal(mixOf(p, o({ sound: true }), true, 'video')?.ndi, true);
  assert.equal(mixOf({ ...p, routes: { music: { left: 2, right: 3 } } }, [], true, 'music')?.left, 2);
  assert.equal(mixOf({ ...p, routes: { music: { left: 2, right: 3 } } }, [], true, 'video'), undefined);
});
