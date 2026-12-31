import assert from 'node:assert/strict';
import test from 'node:test';
import * as M from '../src/core/model.ts';
import { starterShow } from '../src/core/defaults.ts';
import { Live } from '../src/core/live.ts';
import { screenView, themeFills } from '../src/core/view.ts';

const shape = (id: string, x: Partial<M.SlideElement> = {}) => M.element({ id, kind: 'shape', ...x }), pic = (n: string) => ({ ...M.mediaFromFile(`/x/${n}.png`)!, id: n });
function room(o: { look?: string } = {}) {
  const a = M.theme({ id: 'TA', name: 'A', elements: [shape('bar'), shape('bug', { layerID: 'messages' }), shape('onlyB', { layerID: 'props', screenIDs: ['B'] })], layerMedia: { announcements: pic('ann') } }), b = M.theme({ id: 'TB', name: 'B', elements: [shape('other', { layerID: 'announcements' })] });
  const p = M.presentation({ name: 'p', groups: [M.group({ name: 'V', slides: [M.textSlide('One'), M.textSlide('Two'), { ...M.textSlide('Three'), themeID: 'TB' }] })] });
  const base = starterShow(), all = { layers: ['media', 'slide', 'announcements', 'props', 'messages'], songsWordsOnly: false };
  const show = M.show({ ...base, themes: [a, b], typeThemes: {}, screens: [{ id: 'A', name: 'A', role: 'audience', width: 1920, height: 1080 }, { id: 'B', name: 'B', role: 'audience', width: 1920, height: 1080 }] as M.ScreenConfig[], looks: [{ ...base.looks[0], id: 'L', screens: ['A', all, 'B', { ...all, ...(o.look ? { themeID: o.look } : {}) }] }] as unknown as M.Look[], lookID: 'L' });
  const lib = { show, presentations: [p], playlists: [] }, live = new Live({ ...lib, setLook: () => {}, setArrangement: () => {} } as never), go = (index: number) => live.perform({ triggerSlide: { presentation: p.id, index } });
  const on = (screen: string) => Object.fromEntries(screenView(lib as never, live.state, screen)!.layers.flatMap(l => { const e = [...(l.themed?.theme.elements ?? []), ...(l.slide?.theme.elements ?? [])].map(x => x.id); return e.length ? [[l.id, e.join()]] : []; }));
  return { lib, live, go, on, media: (s: string, id: string) => screenView(lib as never, live.state, s)!.layers.find(l => l.id === id)?.media?.ref.id, key: (s: string, id: string) => screenView(lib as never, live.state, s)!.layers.find(l => l.id === id)?.themed?.key };
}
test('a theme puts its things on their own layers and outputs', () => {
  const r = room(); assert.deepEqual(r.on('A'), {}); r.go(0);
  assert.deepEqual(r.on('A'), { slide: 'bar', messages: 'bug' }); assert.deepEqual(r.on('B'), { slide: 'bar', props: 'onlyB', messages: 'bug' });
  const k = r.key('A', 'messages'); r.go(1); assert.equal(r.key('A', 'messages'), k, 'they stay put from slide to slide');
  r.go(2); assert.deepEqual(r.on('A'), { announcements: 'other' }); r.live.perform({ clear: { _0: 'slide' } }); assert.deepEqual(r.on('A'), {});
});
test('clearing a layer takes the theme off it until the next slide', () => {
  const r = room(); r.go(0); assert.deepEqual(themeFills(r.lib as never, r.live.state).sort(), ['announcements', 'messages', 'props']); assert.equal(r.media('A', 'announcements'), 'ann');
  r.live.perform({ clear: { _0: 'messages' } }); r.live.perform({ clear: { _0: 'announcements' } });
  assert.deepEqual(r.on('A'), { slide: 'bar' }); assert.equal(r.media('A', 'announcements'), undefined); assert.deepEqual(themeFills(r.lib as never, r.live.state), ['props']);
  r.go(1); assert.deepEqual(r.on('A'), { slide: 'bar', messages: 'bug' }); assert.equal(r.media('A', 'announcements'), 'ann');
});
test('an output with a theme of its own shows that one', () => {
  const r = room({ look: 'TB' }); r.go(0); assert.deepEqual(r.on('A'), { slide: 'bar', messages: 'bug' }); assert.deepEqual(r.on('B'), { announcements: 'other' });
});
test("a look's theme gives its output its media, which carries on from slide to slide", () => {
  const r = room({ look: 'TC' }), led = M.theme({ id: 'TC', name: 'C', layerMedia: { props: { ...pic('led'), kind: 'video' } } }); (r.lib.show.themes as M.Theme[]).push(led);
  let now = 1000; (r.live as unknown as { now: () => number }).now = () => now;
  const at = () => screenView(r.lib as never, r.live.state, 'B')!.layers.find(l => l.id === 'props')?.media;
  r.go(0); assert.equal(at()?.ref.id, 'led'); assert.equal(at()?.startedAt, 1000); assert.equal(r.media('A', 'props'), undefined); assert.equal(r.media('B', 'announcements'), 'ann', 'the rest comes from the slide');
  assert.ok(themeFills(r.lib as never, r.live.state).includes('props'));
  let told = 0; const was = r.live.onChange; r.live.onChange = () => { told++; was(); };
  now = 9000; r.go(1); told = 0; r.live.perform({ clear: { _0: 'announcements' } }); assert.ok(told > 0, 'the screens hear of it'); assert.equal(at()?.startedAt, 1000); r.live.perform({ clear: { _0: 'props' } }); assert.equal(at(), undefined);
  r.live.perform({ clear: { _0: 'slide' } }); now = 12000; r.go(0); assert.equal(at()?.startedAt, 12000);
});
