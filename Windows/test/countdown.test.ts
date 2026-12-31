import assert from 'node:assert/strict';
import test from 'node:test';
import * as M from '../src/core/model.ts';
import { leftOf, playsAs } from '../src/core/playing.ts';
import { Live } from '../src/core/live.ts';
import { stageView } from '../src/core/view.ts';
import { starterShow } from '../src/core/defaults.ts';

const clip = (adjust = {}, loop = false): M.MediaRef => ({ id: 'V', path: 'clip.mp4', kind: 'video', loop, muted: false, adjust });
test('time left, once and looping', () => {
  assert.equal(leftOf(clip(), 4, 10), 6); assert.equal(leftOf(clip(), 12, 10), 0); assert.equal(leftOf(clip(), 4, 0), undefined);
  assert.equal(leftOf(clip({}, true), 14, 10), 6); assert.equal(leftOf(clip({ inPoint: 2, outPoint: 8, speed: 2 }, true), 4, 10), 2);
  assert.equal(leftOf(clip({ playback: 'time', playTime: 15 }), 14, 10), 1); assert.equal(leftOf(clip({ playback: 'count', playCount: 2 }), 14, 10), 6); assert.equal(leftOf(clip({ playback: 'loop', softLoop: 2 }), 9, 10), 7);
  assert.deepEqual([clip(), clip({}, true), clip({ playback: 'count', playCount: 3 })].map(m => playsAs(m)!.kind + playsAs(m)!.mark), ['stop', 'loop', 'count×3']); assert.equal(playsAs({ ...clip(), kind: 'image' }), undefined);
});
test('a video the library has no length for is counted once it is known, on any layer', () => {
  const show = starterShow(), lib = { show, presentations: [] }, live = new Live({ ...lib, setLook: () => {}, setArrangement: () => {} }), now = () => stageView(lib, live.state, show.stageLayouts[0]).media;
  assert.equal(now(), undefined); live.perform({ playMedia: { _0: clip({}, true) } }); assert.equal(now()!.ref.duration, undefined);
  live.mediaLength('clip.mp4', 10); assert.equal(now()!.ref.duration, 10); assert.equal(clip().duration, undefined);
  const { media: _, ...rest } = live.state, id = M.layersOf(show).at(-1)!.id; assert.equal(stageView(lib, { ...rest, layers: { [id]: { at: 0, media: clip(), mediaAt: 5 } } }, show.stageLayouts[0]).media!.startedAt, 5);
});
test('words around a value, new and from before', () => {
  assert.equal(M.wordsOf({ kind: 'videoCountdown', prefix: 'Left - ' }), 'Left - {value}'); assert.equal(M.wordsOf({ kind: 'nextGroup' }), 'Next: {value}'); assert.equal(M.wordsOf({ kind: 'clock' }), '{value}'); assert.equal(M.wordsOf({ kind: 'clock', words: 'Now\n{value}', prefix: 'x' }), 'Now\n{value}');
  assert.equal(M.stageItem({ kind: 'clock', words: 'Now\n{value}' }).words, 'Now\n{value}');
});
