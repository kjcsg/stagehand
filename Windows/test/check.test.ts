import test from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../src/core/model.ts';
import { Live } from '../src/core/live.ts';
import { called, keep, still } from '../src/core/again.ts';
import { check } from '../src/core/check.ts';
import { starterShow } from '../src/core/defaults.ts';

const song = (name: string, slides: Partial<M.Slide>[]) => { return M.presentation({ name, groups: [M.group({ name: 'Verse', slides: slides.map(s => M.slide(s)) })] }); };
const library = (presentations: M.Presentation[]) => ({ show: starterShow(), presentations, setLook() {}, setArrangement() {} });

test('what was live comes back as it was, without what the library no longer has', () => {
  const a = song('One', [{}, { autoAdvance: 5 }, {}]), lib = library([a]); let now = 1_000_000;
  const before = new Live(lib, () => now);
  assert.equal(keep(before.state, 'here', now), undefined);
  before.trigger({ presentationID: a.id, index: 1 });
  before.state.props = ['gone'];
  const k = JSON.parse(JSON.stringify(keep(before.state, 'here', now)));
  now += 60_000;
  const s = still(k, lib)!, after = new Live(lib, () => now);
  assert.equal(called(s, lib), '“One”, slide 2');
  after.resume(s);
  assert.equal(after.state.slide?.index, 1); assert.deepEqual(after.state.props, []);
  // Its five seconds are long over, and it still stays a moment.
  assert.equal(after.state.slideTurn!.from + 5000 - now, 3000);
  after.perform({ clearAll: {} }); before.perform({ clearAll: {} });
  assert.equal(still(k, library([])), undefined);
});

test('the check before a service says what is wrong first', () => {
  const a = song('One', [{ media: { id: '1', path: '/m/lost.mp4', kind: 'video' } as M.MediaRef }]), show = starterShow();
  const q = { id: 'q', name: 'Sunday', items: [{ id: '1', kind: { presentation: { _0: a.id } } }, { id: '2', label: 'Gone', kind: { presentation: { _0: 'x' } } }] } as M.Playlist;
  const surface = (id: string, name: string, on = true) => ({ id, name, on, kind: 'window', width: 1, height: 1, fps: 60, keying: 'none', regions: [] });
  const s: any = { show, presentations: [a], surfaces: [surface('a', 'Left'), surface('b', 'Right')], surfaceStates: [{ id: 'a', open: true, notes: [] }, { id: 'b', open: false, notes: ['Its display is unplugged.'] }], outputsOn: true, advice: {}, ndi: '', sync: { doing: '', notes: [] }, prefs: {}, plugins: [], library: { problems: [] } };
  const l = check(s, { service: q, missing: new Set(['/m/lost.mp4']), bad: new Set(), busy: false, now: 0 });
  assert.deepEqual(l.filter(x => x.how === 'bad').map(x => [x.title, x.note]), [["Right isn't showing", 'Its display is unplugged.'], ["1 item in the service isn't in the library", 'Gone'], ['1 media file in the service is missing', 'lost.mp4']]);
  assert.equal(l[0].how, 'bad'); assert.ok(l.some(x => x.how === 'good' && x.title === 'Showing: Left'));
  const fine = check({ ...s, surfaces: [s.surfaces[0]] }, { service: { ...q, items: [q.items[0]] }, missing: new Set(), bad: new Set(), busy: false, now: 0 });
  fine.length && assert.ok(fine.every(x => x.how === 'good'), JSON.stringify(fine));
});
