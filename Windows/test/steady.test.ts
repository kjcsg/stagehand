import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Steady } from '../src/core/steady.ts';

/** Plays frames that the page hears of early or late, and gives how many refreshes each stayed up. */
function held(hz: number, fps: number, late: (i: number) => number, seconds = 10) {
  const s = new Steady(), tick = 1000 / hz, out: number[] = []; let i = 0, up = 0, shown = 0;
  for (let n = 0; n < seconds * hz; n++) {
    const now = n * tick + Math.sin(n) * 0.3;
    // Frame i is due at the first refresh after its time, and is heard of some refreshes around that.
    for (; ;) { const at = Math.ceil((i * hz) / fps - 1e-6); if (at + late(i) > n) break; s.add(at * tick); i++; }
    const { show } = s.at(now); if (show !== undefined) { assert.ok(show > shown, 'frames stay in order'); out.push(up); up = 0; shown = show; } up++;
  }
  return { held: [...new Set(out.slice(5))].sort(), missed: i - shown };
}
const uneven = (i: number) => [0, -1, 0, 1, 0, 0, 1, -1][i % 8];

test('frames heard of early or late all stay up equally long', () => {
  assert.deepEqual(held(60, 30, uneven).held, [2]);
  assert.deepEqual(held(30, 30, uneven).held, [1]);
  assert.deepEqual(held(60, 60, uneven).held, [1]);
  assert.deepEqual(held(120, 30, uneven).held, [4]);
});
test('24 frames a second go 2, 3, 2, 3 as they must', () => assert.deepEqual(held(60, 24, uneven).held, [2, 3]));
test('nothing piles up', () => {
  assert.ok(held(60, 30, uneven).missed <= 2);
  const s = new Steady(); for (let i = 0; i < 50; i++) s.add(1e9 + i); const r = s.at(0); assert.equal(r.show, undefined); assert.equal(r.drop.length, 44);
});
