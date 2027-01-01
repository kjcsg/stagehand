import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../src/core/model.ts';
import type { Surface } from '../src/core/api.ts';
import { starterPlaylist, starterPresentations, starterShow } from '../src/core/defaults.ts';
import { Live } from '../src/core/live.ts';
import { connect, settle, without } from '../src/core/outs.ts';
import { readClock } from '../src/core/timecode.ts';
import { copyrightWords, screenView } from '../src/core/view.ts';

const out = (name: string, ...regions: Surface['regions']): Surface => ({ id: name, name, kind: 'window', on: true, width: 1920, height: 1080, fps: 60, keying: 'none', regions });

test('every part of every output is a screen, and splitting one keeps what it showed', () => {
  const show = starterShow(), [front] = show.screens, id = M.uuid();
  const r = settle(show, [out('Wall', { screenID: front.id, name: 'Left', x: 0, y: 0, w: 960, h: 1080 }, { screenID: id, name: 'Right', x: 960, y: 0, w: 960, h: 1080 })]);
  assert.deepEqual(r.screens.slice(0, 2).map(s => [s.id, s.name, s.width]), [[front.id, 'Left', 960], [id, 'Right', 960]]);
  assert.deepEqual(r.copies, [[front.id, id]]);
  const look = r.looks[0], bare = (s: M.ScreenLook) => ({ ...s, screenID: '' });
  assert.deepEqual(bare(M.lookFor(look, id)), bare(M.lookFor(look, front.id)));
  // Settling again changes nothing, and an output that goes takes its screens along.
  const again = settle({ screens: r.screens, looks: r.looks }, r.surfaces); assert.deepEqual(again.screens, r.screens); assert.equal(again.copies.length, 0);
  assert.ok(!without({ screens: r.screens, looks: r.looks }, [id]).screens.some(s => s.id === id));
});

test('things made for an output by name find it once there is one', async () => {
  const show = { ...starterShow(), playlists: [] as M.Playlist[] }, stage = show.screens.find(s => s.role === 'stage')!, layout = { ...show.stageLayouts[0], id: M.uuid(), items: [M.stageItem({ kind: 'screen', screenName: 'multi view' })] };
  show.stageLayouts = [...show.stageLayouts, layout];
  assert.equal(connect(show), undefined);
  const lib = { show, presentations: [] as M.Presentation[], setLook() {}, setArrangement() {} }, live = new Live(lib), go = () => live.perform({ setStageLayout: { screenName: 'Multi View', layout: layout.id } });
  go(); assert.deepEqual(live.state.stageLayouts, {});
  lib.show = { ...show, screens: show.screens.map(s => (s === stage ? { ...s, name: 'Multi View' } : s)) };
  assert.equal(connect(lib.show)!.at(-1)!.items[0].screenID, stage.id);
  go(); assert.deepEqual(live.state.stageLayouts, { [stage.id]: layout.id });
});

test('markers move a picture between them', () => {
  const k = (at: number, x: number, ease?: M.Marker['ease']): M.Marker => ({ id: String(at), at, name: '', color: M.WHITE, actions: [], look: { offsetX: x }, ease });
  const m = (b?: M.Marker['ease']) => ({ id: 'v', path: '/v.mp4', kind: 'video', loop: false, muted: false, markers: [k(0, -100), k(10, 100, b)] }) as M.MediaRef, x = (v: M.MediaRef, t: number) => M.adjustAt(v, t).offsetX ?? 0;
  assert.deepEqual([0, 2.5, 5, 10, 12].map(t => x(m(), t)), [-100, -50, 0, 100, 100]);
  assert.ok(x(m('smooth'), 2.5) < -50); assert.equal(x(m('jump'), 9.9), -100);
});

test('slideshow mode turns the slides, and stops or goes round at the end', async () => {
  const presentations = starterPresentations(), show = starterShow(); show.playlists = [starterPlaylist(presentations)];
  const p = presentations.find(x => x.name === 'Amazing Grace')!, set = (x: Partial<M.Presentation>) => { lib.presentations = lib.presentations.map(q => (q.id === p.id ? { ...q, ...x } : q)); };
  const lib = { show, presentations, setLook() {}, setArrangement() {} }, live = new Live(lib), wait = (ms: number) => new Promise(r => setTimeout(r, ms)), n = M.ordered(p).length;
  set({ slideshow: { on: true, seconds: 0.5 } });
  await live.perform({ triggerSlide: { presentation: p.id, index: n - 2 } }); assert.equal(live.state.slideTurn!.seconds, 0.5);
  await wait(700); assert.equal(live.state.slide!.index, n - 1); assert.equal(live.state.slideTurn, undefined);
  set({ slideshow: { on: true, seconds: 0.5 }, loops: true });
  await live.perform({ triggerSlide: { presentation: p.id, index: n - 1 } }); await wait(700); assert.ok(live.state.slide!.index < n - 1);
  await live.perform({ clearAll: {} }); assert.equal(live.state.slideTurn, undefined);
});

test('a video on screen can be held and moved, and an edited one is still the same playing', async () => {
  const lib = { show: starterShow(), presentations: [] as M.Presentation[], setLook() {}, setArrangement() {} }; let now = 1e12;
  const live = new Live(lib, () => now), m: M.MediaRef = { id: 'v', path: '/v.mp4', kind: 'video', loop: false, muted: false, duration: 60 };
  await live.perform({ playMedia: { _0: m } }); const play = live.state.mediaPlay;
  now += 5000; live.playback({ paused: true }); assert.equal(!!live.state.mediaPausedAt, true);
  live.playback({ seek: 30 }); live.playback({ paused: false }); assert.equal(Math.round((now - live.state.mediaStartedAt!) / 1000), 30);
  live.mediaEdited([{ ...m, adjust: { blur: 4 } as Partial<M.MediaAdjust> }]);
  // The same playing keeps its place on screen; a new one gets its own, so there are two to fade between.
  assert.equal(live.state.mediaPlay, play);
  await live.perform({ playMedia: { _0: { ...m, id: 'w', adjust: { blur: 9 } as Partial<M.MediaAdjust> } } });
  assert.ok(screenView(lib, live.state, lib.show.screens[0].id));
});

test('the copyright line leaves out what a song does not have; times can be typed', () => {
  const ccli = { author: 'A. Writer', publisher: '', copyrightYear: '', songNumber: '' };
  assert.equal(copyrightWords('“{title}” by {author} · © {year} {publisher} · CCLI License #{license}', { name: 'Song', ccli }, '1'), '“Song” by A. Writer  ·  CCLI License #1');
  assert.deepEqual(['6:30 pm', '18:30', '12:15 am'].map(t => readClock(t)), [{ hour: 18, minute: 30 }, { hour: 18, minute: 30 }, { hour: 0, minute: 15 }]);
});

test('a slide goes on when its video ends, however it is held or moved, or when its audio ends', async () => {
  const video = (x: Partial<M.MediaRef> = {}): M.MediaRef => ({ id: 'v', path: '/v.mp4', kind: 'video', loop: false, muted: false, ...x }), song: M.MediaRef = { id: 'a', path: '/a.mp3', kind: 'audio', loop: false, muted: false };
  const presentations = starterPresentations(), p = presentations.find(x => x.name === 'Amazing Grace')!, lib = { show: starterShow(), presentations, setLook() {}, setArrangement() {} }, wait = (ms: number) => new Promise(r => setTimeout(r, ms));
  const s = M.ordered(p).map(x => x.slide), live = new Live(lib), at = () => live.state.slide!.index, fire = (index: number) => live.perform({ triggerSlide: { presentation: p.id, index } });
  s[0].afterMedia = true; s[0].media = video();
  await fire(0); assert.equal(live.state.slideTurn, undefined); live.mediaLength('/v.mp4', 0.4);
  assert.equal(live.state.slideTurn!.seconds, 0.4); await wait(150); live.playback({ paused: true }); assert.equal(live.state.slideTurn, undefined); await wait(400); assert.equal(at(), 0);
  live.playback({ paused: false }); await wait(120); assert.equal(at(), 0); await wait(250); assert.equal(at(), 1);
  // One that loops goes on after a time round; clearing the video leaves the slide up.
  s[0].media = video({ id: 'w', loop: true }); await live.perform({ clearAll: {} }); await fire(0); await wait(500); assert.equal(at(), 1);
  await live.perform({ clearAll: {} }); await fire(0); await live.perform({ clear: { _0: 'media' } }); await wait(500); assert.equal(at(), 0); assert.equal(live.state.slideTurn, undefined);
  // Fading out at its end doesn't stop it going on.
  s[0].media = video({ adjust: { end: 'clear' } }); await live.perform({ clearAll: {} }); await fire(0); await wait(370); live.mediaEnded('v'); await wait(80); assert.equal(at(), 1);
  s[2].afterMedia = true; s[2].audio = song; await fire(2); live.audioEnded('x'); assert.equal(at(), 2); live.audioEnded('a'); assert.equal(at(), 3);
});

test('the library keeps its order of screens, whatever order a computer has its outputs in', () => {
  const sc = (id: string) => ({ id, name: id, role: 'audience', output: { none: {} }, enabled: true, width: 1920, height: 1080 }) as never, out = (id: string, ...ids: string[]) => ({ id, name: id, kind: 'window', on: true, width: 1920, height: 1080, fps: 60, keying: 'none', regions: ids.map((x, i) => ({ screenID: x, name: x, x: i * 100, y: 0, w: 1920, h: 1080 })) }) as never;
  const show = { screens: ['a', 'b', 'c'].map(sc), looks: [] };
  assert.deepEqual(settle(show, [out('o3', 'c'), out('o1', 'a')]).screens.map(x => x.id), ['a', 'b', 'c']);
  assert.deepEqual(settle(show, [out('o1', 'a', 'new'), out('o2', 'b'), out('o3', 'c')]).screens.map(x => x.id), ['a', 'new', 'b', 'c']);
});
