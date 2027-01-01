import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rateAdvice, walls } from '../src/core/wall.ts';

const out = (...hz: number[]) => hz.map(n => ({ name: 'Out', hz: n })), main = (hz: number) => ({ name: 'Desk', hz });
test('a main display whose rate does not suit the outputs is mentioned', () => {
  assert.match(rateAdvice(main(59), out(30, 30, 60))!, /59 Hz and outputs run at 30 and 60 Hz/);
  assert.match(rateAdvice(main(75), out(60))!, /an output runs at 60 Hz/);
  assert.ok(rateAdvice(main(30), out(60)));
});
test('rates that go together, and high ones, are not', () => {
  for (const [m, ...o] of [[60, 30, 60], [59, 59, 29], [120, 30, 59, 60], [144, 30, 60], [60], [0, 60], [60, 0]]) assert.equal(rateAdvice(main(m), out(...o)), undefined, `${m}: ${o}`);
  assert.equal(rateAdvice(undefined, out(60)), undefined);
});
test('an output that is off between others splits them, and one at the end does not', () => {
  const row = [1, 2, 3, 4].map((id, i) => ({ id, x: i * 1920, y: 0, width: 1920, height: 1080, scale: 1 })), without = (id: number) => walls(row.filter(d => d.id !== id), [[1, 2]]).length;
  assert.deepEqual([3, 4].map(without), [2, 1]);
});
