import assert from 'node:assert/strict';
import test from 'node:test';
import * as M from '../src/core/model.ts';
import { starterShow } from '../src/core/defaults.ts';
import { Live } from '../src/core/live.ts';
import { counting } from '../src/core/propresenter.ts';
import { PB } from '../src/core/protobuf.ts';
import { screenView } from '../src/core/view.ts';

const thing = (id: string, shows: M.LiveThing) => M.element({ id, kind: 'text', text: '', shows });
function room(elements: M.SlideElement[]) {
  const p = M.presentation({ name: 'Song', groups: [M.group({ name: 'Verse', slides: [M.textSlide('One'), M.textSlide('Two')] })] }), base = starterShow(), all = { layers: ['media', 'slide', 'announcements', 'props', 'messages'], songsWordsOnly: false };
  const screens = ['A', 'B'].map(id => ({ id, name: id, role: 'audience', width: 1920, height: 1080 })) as M.ScreenConfig[];
  const show = M.show({ ...base, screens, props: [{ id: 'O', name: 'Corner', elements }] as unknown as M.ShowConfig['props'], looks: [{ ...base.looks[0], id: 'L', screens: ['A', all, 'B', all] }] as unknown as M.Look[], lookID: 'L' });
  const lib = { show, presentations: [p], playlists: [] }, live = new Live({ ...lib, setLook: () => {}, setArrangement: () => {} } as never);
  live.perform({ triggerSlide: { presentation: p.id, index: 0 } }); live.perform({ toggleProp: { _0: 'O' } } as never);
  return () => screenView(lib as never, live.state, 'A')!;
}
test('an overlay with a timer needs nothing about the slides', () => {
  const v = room([thing('t', { kind: 'timer', timerID: 'x' })])(); assert.equal(v.layers.find(l => l.id === 'props')?.props?.length, 1); assert.equal(v.about, undefined);
});
test('an overlay can show what comes next', () => {
  const v = room([thing('n', { kind: 'nextText' })])(); assert.equal(M.plainText(v.about?.current?.slide), 'One'); assert.equal(M.plainText(v.about?.next?.slide), 'Two');
});
test('an overlay that shows an output it is on itself comes to an end', () => {
  const v = room([thing('a', { kind: 'screen', screenID: 'A' }), thing('b', { kind: 'screen', screenID: 'B' })])(); assert.ok(v.about); assert.ok(JSON.stringify(v).length < 2e6);
});
test("a ProPresenter overlay's timer comes across by either way it is named", () => {
  const field = (n: number, b: Buffer | string) => { const x = Buffer.from(b as string); return Buffer.concat([Buffer.from([(n << 3) | 2, x.length]), x]); };
  const text = (link: Buffer) => counting({ el: M.element({ text: '' }), words: true, sample: '', links: [new PB(field(3, link))], fillsAll: false } as never).text;
  assert.equal(text(Buffer.concat([field(1, field(1, 'an id')), field(2, 'Countdown-Timer'), field(4, ' ${timer}')])), '{timer:Countdown-Timer}');
  assert.equal(text(field(1, field(2, 'Sermon'))), '{timer:Sermon}');
});
