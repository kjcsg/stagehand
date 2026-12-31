import assert from 'node:assert/strict';
import test from 'node:test';
import * as M from '../src/core/model.ts';
import { changeElement, changeItem, changeTheme, covers, dark, elementAt, fromSeen, itemAt, plainAt, pulled, seenPlace, shapeOf, spread, themeAt, wound } from '../src/core/sizes.ts';
import { az, ordered } from '../src/core/sort.ts';
import { screenView } from '../src/core/view.ts';
import { Live } from '../src/core/live.ts';
import { starterShow } from '../src/core/defaults.ts';
import { hasOurs, putBack } from '../src/core/keep.ts';

const LED = shapeOf({ width: 1152, height: 960 });
test('screens of one shape share a place, and the canvas keeps its own', () => {
  assert.equal(LED, shapeOf({ width: 2304, height: 1920 }));
  const e = M.element({ text: 'Hi', box: { x: 0, y: 0, w: 1920, h: 1080 }, style: M.textStyle({ size: 100 }) }), n = changeElement(e, LED, { box: { x: 0, y: -260, w: 1920, h: 500 }, rotation: 90, style: { ...e.style!, size: 140, italic: true }, text: 'Bye' });
  assert.deepEqual(n.box, e.box); assert.equal(n.rotation, 0); assert.equal(n.style!.size, 100); assert.equal(n.style!.italic, true); assert.equal(n.text, 'Bye');
  const at = elementAt(n, LED); assert.equal(at.box.y, -260); assert.equal(at.rotation, 90); assert.equal(at.style!.size, 140); assert.equal(elementAt(n, '1.33'), n); assert.equal(elementAt(n, LED), at, 'the same answer each time');
  assert.equal(plainAt(n, LED).bySize, undefined);
  assert.deepEqual(spread({ x: 0, y: 0, w: 1920, h: 1080 }, 1.2), { x: 0, y: -260, w: 1920, h: 1600 });
  assert.equal(elementAt(M.element(JSON.parse(JSON.stringify(n))), LED).style!.size, 140);
});
test('stage items and themes too, and nothing is lost when the Mac app saves', () => {
  const i = changeItem(M.stageItem({ kind: 'groupName', size: 50 }), LED, { rotation: -90 }, { size: 80, color: M.BLACK }); assert.equal(i.size, 50); assert.equal(M.css(i.color), M.css(M.BLACK)); assert.equal(itemAt(i, LED).size, 80); assert.equal(itemAt(i, LED).rotation, -90);
  const t = changeTheme(M.theme({ name: 'Upper' }), LED, { textBox: { x: 40, y: -240, w: 1840, h: 440 }, text: { size: 150 } }), at = themeAt(t, LED); assert.equal(at.textBox.y, -240); assert.equal(at.text.size, 150); assert.notEqual(t.text.size, 150);
  assert.ok(hasOurs([t], 'themes')); const { bySize: _, ...mac } = t; assert.deepEqual(putBack([mac], [t], 'themes')[0], t);
});
test('the LED wall gets the place made for it, and the projectors do not', () => {
  const p = M.presentation({ name: 'x', groups: [M.group({ name: 'Verse', slides: [M.textSlide('Hello')] })] }), base = M.show({}), t = changeTheme(M.theme({ name: 'Upper' }), LED, { textBox: { x: 1, y: -200, w: 1900, h: 400 } });
  const show = M.show({ ...base, themes: [t], screens: [{ id: 'A', name: 'Center', role: 'audience', width: 1920, height: 1080 }, { id: 'B', name: 'LED', role: 'audience', width: 1152, height: 960 }], looks: [{ id: 'L', name: 'All', screens: ['A', { layers: ['media', 'slide'], songsWordsOnly: false }, 'B', { layers: ['media', 'slide'], songsWordsOnly: false }] }] }), lib = { show, presentations: [p] };
  const live = new Live({ ...lib, setLook: () => {}, setArrangement: () => {} }); live.perform({ triggerSlide: { presentation: p.id, index: 0 } });
  const box = (id: string) => screenView(lib, live.state, id)!.layers.find(l => l.slide)!.slide!.theme.textBox; assert.equal(box('B').y, -200); assert.deepEqual(box('A'), t.textBox);
});
test('turned boxes are where they look', () => {
  const b = { x: 100, y: 200, w: 500, h: 80 }; assert.deepEqual(covers(b, 90), { x: 310, y: -10, w: 80, h: 500 }); assert.deepEqual(fromSeen(seenPlace(b, -90), -90), b);
  for (const turn of [0, 30, 90, -135]) { const back = fromSeen(seenPlace(b, turn), turn); assert.ok(Math.abs(back.x - b.x) < 0.01 && Math.abs(back.y - b.y) < 0.01, String(turn)); }
  const n = pulled(b, 90, { l: 0, r: 100, t: 0, b: 0 }), c = covers(n, 90); assert.deepEqual([Math.round(c.x), Math.round(c.y), Math.round(c.w), Math.round(c.h)], [310, -10, 80, 600], 'its far side stays put');
  assert.deepEqual([wound(270), wound(-180), wound(180), wound(450)], [-90, 180, 180, 90]); assert.ok(dark(M.WHITE) && !dark(M.BLACK));
});
test('lists in every order', () => {
  const l = [{ n: 'Song 10', d: '2026-02-01' }, { n: 'song 2', d: '2026-03-01' }, { n: 'Abba', d: undefined }], by = (o: Parameters<typeof ordered>[1], d = true) => ordered(l, o, x => x.n, d ? x => x.d : undefined).map(x => x.n);
  assert.deepEqual(az(['20 FLC', '6 MINUTE', 'video', 'Band', '10 Min']), ['6 MINUTE', '10 Min', '20 FLC', 'Band', 'video']);
  assert.deepEqual(by('az'), ['Abba', 'song 2', 'Song 10']); assert.deepEqual(by('za'), ['Song 10', 'song 2', 'Abba']); assert.deepEqual(by('new'), ['song 2', 'Song 10', 'Abba']); assert.deepEqual(by('old'), ['Song 10', 'song 2', 'Abba']); assert.deepEqual(by('new', false), ['Abba', 'song 2', 'Song 10']); assert.deepEqual(by('as'), l.map(x => x.n));
});
test('a stage layout picked for now lasts until something else picks one', () => {
  const show = starterShow(), a = show.stageLayouts[0], b = { ...a, id: 'B', name: 'Sermon' }, stage = show.screens.find(c => c.role === 'stage')!; show.stageLayouts = [a, b];
  show.macros = [{ id: 'M', name: 'Words', color: M.WHITE, moment: false, actions: [{ setStageLayout: { layout: a.id } }] }];
  const saved = JSON.stringify(show), live = new Live({ show, presentations: [], setLook: () => {}, setArrangement: () => {} }), now = () => screenView({ show, presentations: [] }, live.state, stage.id)!.stage!.layout.id;
  live.perform({ setStageLayout: { screen: stage.id, layout: 'B' } }); assert.equal(now(), 'B'); live.perform({ clearAll: {} }); assert.equal(now(), 'B');
  live.perform({ macro: { _0: 'M' } }); assert.equal(now(), a.id);
  live.perform({ setStageLayout: { screen: stage.id, layout: 'B' } }); live.perform({ setLook: { _0: show.looks[0].id } }); assert.equal(now(), stage.stageLayoutID ?? a.id);
  live.perform({ setStageLayout: { screen: stage.id, layout: 'B' } }); live.perform({ setStageLayout: { screen: stage.id, layout: '' } }); assert.deepEqual(live.state.stageLayouts, {}); assert.equal(JSON.stringify(show), saved);
});
