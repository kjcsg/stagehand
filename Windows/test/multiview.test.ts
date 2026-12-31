import assert from 'node:assert/strict';
import test from 'node:test';
import * as M from '../src/core/model.ts';
import { fitted, GRID, gridLines, level, lined, scaled } from '../src/core/arrange.ts';
import { starterShow } from '../src/core/defaults.ts';

const screens = ([['Left', 1920, 1080], ['Center', 1920, 1080], ['Right', 1920, 1080], ['LED', 2304, 960], ['Wall L', 1152, 960], ['Wall R', 1152, 960], ['Stage', 1920, 1080]] as const).map(([name, width, height]) => ({ id: name, name, role: 'audience', width, height })) as M.ScreenConfig[];
const WHOLE = { x: 0, y: 0, w: 1920, h: 1080 };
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
  const n = fitted(l, screens, WHOLE); n.items.slice(0, 7).forEach((i, k) => near(shape(i.box), screens[k].width / screens[k].height)); assert.deepEqual(n.items[7], clock); assert.deepEqual(n.extras![7], l.extras![7]);
  screens.forEach((_, k) => { assert.equal(n.extras![k].box.x, n.items[k].box.x); assert.equal(n.extras![k].box.y, n.items[k].box.y + n.items[k].box.h + 4); }); const boxes = [...n.items.map(i => i.box), ...n.extras!.map(e => e.box)]; for (const b of boxes) assert.ok(b.y + b.h <= 1080);
  assert.deepEqual(fitted(n, screens, WHOLE), n, 'a second time changes nothing');
  apart([...n.items.map(i => i.box), ...n.extras!.slice(0, 7).map(e => e.box)]);
});
test('fit keeps the rows, brings back what is off the screen, and fills the room above the clocks', () => {
  const [left, center, , , wl, wr, stage] = screens, put = (c: M.ScreenConfig, x: number, y: number, w = 400) => M.stageItem({ kind: 'screen', screenID: c.id, box: { x, y, w, h: 250 } });
  const l: M.StageLayout = { id: 'l', name: 'mine', background: M.BLACK, items: [put(left, 200, 30), put(center, 700, 30), put(wl, -180, 340), put(wr, 500, 350), put(stage, 900, 330), M.stageItem({ kind: 'clock', box: { x: 12, y: 912, w: 620, h: 156 } })], extras: [M.element({ text: 'Wall L', box: { x: 40, y: 600, w: 300, h: 40 } })] };
  const n = fitted(l, screens, WHOLE), b = n.items.slice(0, 5).map(i => i.box); apart([...b, n.items[5].box, ...n.extras!.map(e => e.box)]); for (const q of b) assert.ok(q.x >= 0 && q.y >= 0 && q.x + q.w <= 1920 && q.y + q.h < 912);
  assert.equal(b[0].y, b[1].y); assert.equal(b[2].y, b[4].y); assert.ok(b[2].x < b[3].x && b[3].x < b[4].x && b[0].y < b[2].y); near((b[0].x + b[1].x + b[1].w) / 2, 960, 2); near((b[2].x + b[4].x + b[4].w) / 2, 960, 2); assert.ok(b[0].h > 350, String(b[0].h));
  assert.equal(n.extras![0].box.x, b[2].x); assert.deepEqual(fitted(n, screens, WHOLE), n);
});
test('several things are lined up, spaced and scaled together', () => {
  const l = [{ id: 'a', box: { x: 0, y: 0, w: 100, h: 50 } }, { id: 'b', box: { x: 150, y: 80, w: 200, h: 50 } }, { id: 'c', box: { x: 700, y: 300, w: 100, h: 100 } }], xs = (q: typeof l) => q.map(t => t.box.x);
  assert.deepEqual(xs(lined(l, 'left')), [0, 0, 0]); assert.deepEqual(xs(lined(l, 'right')), [700, 600, 700]); assert.deepEqual(xs(lined(l, 'center', WHOLE)), [910, 860, 910]); assert.deepEqual(xs(lined(l, 'across')), [0, 300, 700]);
  assert.deepEqual(scaled(l, 0, 0, 2)[1].box, { x: 300, y: 160, w: 400, h: 100 });
});
test('middles that are level show, with the screen and with others', () => {
  const b = { x: 860, y: 100, w: 200, h: 100 }, v = level(b, [{ x: 0, y: 50, w: 300, h: 200 }], 16 / 9); assert.deepEqual(v.x, [{ at: 960, center: true }]); assert.deepEqual(v.y, [{ at: 150, center: true }]); assert.equal(v.dots.length, 2);
  assert.deepEqual(level({ ...b, x: 801, y: 107 }, [{ x: 0, y: 50, w: 300, h: 200 }], 16 / 9), { x: [], y: [], dots: [] });
});
test('the grid covers a screen of any shape evenly', () => {
  assert.deepEqual(gridLines({ ...GRID, across: 3, down: 2 }, 16 / 9), { x: [640, 1280], y: [540] }); assert.deepEqual(gridLines({ ...GRID, across: 2, down: 4 }, 1.2).y, [140, 540, 940]);
  const g = gridLines({ ...GRID, kind: 'squares', size: 100 }, 16 / 9); assert.ok(g.x.includes(960) && g.x[0] === 60 && g.x.at(-1) === 1860 && g.y.includes(540));
});
