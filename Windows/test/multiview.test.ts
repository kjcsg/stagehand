import assert from 'node:assert/strict';
import test from 'node:test';
import * as M from '../src/core/model.ts';
import { starterShow } from '../src/core/defaults.ts';

const screens = ([['Left', 1920, 1080], ['Center', 1920, 1080], ['Right', 1920, 1080], ['LED', 2304, 960], ['Wall L', 1152, 960], ['Wall R', 1152, 960], ['Stage', 1920, 1080]] as const).map(([name, width, height]) => ({ id: name, name, role: 'audience', width, height })) as M.ScreenConfig[];
const shape = (b: M.Box) => b.w / b.h, near = (a: number, b: number, by = 0.02) => assert.ok(Math.abs(a - b) < by, `${a} is not ${b}`);
const apart = (l: M.Box[]) => l.forEach((a, i) => l.slice(i + 1).forEach(b => assert.ok(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y, JSON.stringify([a, b]))));
test('every output has its own shape in a new multiview, inside the space and apart', () => {
  for (const n of [1, 2, 3, 4, 5, 6, 7, 14]) {
    const s = Array.from({ length: n }, (_, i) => ({ ...screens[i % 7], id: 's' + i })), l = M.multiview(M.show({ ...starterShow(), screens: s })), on = l.items.filter(i => i.kind === 'screen');
    assert.equal(on.length, n); on.forEach((i, k) => near(shape(i.box), s[k].width / s[k].height)); const boxes = [...on.map(i => i.box), ...l.extras!.map(e => e.box)]; apart(boxes);
    for (const b of boxes) assert.ok(b.x >= 0 && b.y >= 0 && b.x + b.w <= 1920 && b.y + b.h <= 905, `${n} ${JSON.stringify(b)}`);
  }
});
test('an output is drawn in its own shape inside an old box, and keeps it when resized', () => {
  const old = { x: 12, y: 12, w: 616, h: 384 }, b = M.outputBox(old, screens[1]); near(shape(b), 16 / 9); assert.equal(b.w, 616); near(b.y + b.h / 2, 12 + 192);
  near(shape(M.keepShape(b, { ...b, w: 800 }, screens[1])), 16 / 9); assert.equal(Math.round(M.keepShape(b, { ...b, h: 450 }, screens[1]).w), 800); assert.deepEqual(M.keepShape(b, { ...b, x: 90 }, screens[1]), { ...b, x: 90 });
});
test('an old layout can be refitted, with its names, leaving the rest alone', () => {
  const at = (k: number) => ({ x: (k % 3) * 640 + 12, y: Math.floor(k / 3) * 300 + 12, w: 616, h: 234 }), clock = M.stageItem({ kind: 'clock', box: { x: 12, y: 912, w: 620, h: 156 } });
  const l: M.StageLayout = { id: 'l', name: 'old', background: M.BLACK, items: [...screens.map((c, k) => M.stageItem({ kind: 'screen', screenID: c.id, box: at(k) })), clock], extras: [...screens.map((c, k) => M.element({ text: c.name, box: { ...at(k), y: at(k).y + 238, h: 44 } })), M.element({ text: 'My note', box: { x: 700, y: 950, w: 300, h: 60 } })] };
  const n = M.rearranged(l, screens); n.items.slice(0, 7).forEach((i, k) => near(shape(i.box), screens[k].width / screens[k].height)); assert.deepEqual(n.items[7], clock); assert.deepEqual(n.extras![7], l.extras![7]);
  screens.forEach((_, k) => { assert.equal(n.extras![k].box.x, n.items[k].box.x); assert.equal(n.extras![k].box.y, n.items[k].box.y + n.items[k].box.h + 4); }); const boxes = [...n.items.map(i => i.box), ...n.extras!.map(e => e.box)]; for (const b of boxes) assert.ok(b.y + b.h <= 1080);
  apart([...n.items.map(i => i.box), ...n.extras!.slice(0, 7).map(e => e.box)]);
});
