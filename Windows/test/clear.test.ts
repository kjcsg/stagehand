import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../src/core/model.ts';
import { starterPresentations, starterShow } from '../src/core/defaults.ts';
import { Live } from '../src/core/live.ts';

const rest = (ms: number) => new Promise(r => setTimeout(r, ms)), file = (path: string): M.MediaRef => ({ ...M.mediaFromFile(path)! });
/** A walk-out: three slides that go round by themselves, over a picture, with a list of music. */
function setup(kind: M.PresentationKind = 'song') {
  const show = starterShow(), list = { id: M.uuid(), name: 'Walk out', tracks: [file('/a.mp3'), file('/b.mp3')], loop: true, shuffle: false } as unknown as M.AudioPlaylist, back = file('/back.mp4');
  show.audioPlaylists = [list]; const prop = show.props[0] ?? (show.props = [{ id: M.uuid(), name: 'Logo', elements: [] }])[0];
  const p = M.presentation({ name: 'Walk out', kind, slideshow: { on: true, seconds: 0.5 }, loops: true, groups: [{ id: M.uuid(), name: 'A', slides: ['one', 'two', 'three'].map(t => M.textSlide(t)) }] });
  const macro = { id: M.uuid(), name: 'Walk out', color: M.WHITE, actions: [{ clearAll: {} }, { playAudioPlaylist: { _0: list.id } }] } as unknown as M.Macro; show.macros.push(macro);
  const lib = { show, presentations: [...starterPresentations(), p], setLook() {}, setArrangement() {} }, live = new Live(lib), seen: string[] = [], side = kind === 'announcement' ? 'announcement' as const : 'slide' as const;
  live.onChange = () => { const s = live.state[side], t = s ? `${s.presentationID === p.id ? s.index : 'other'}` : 'none'; if (seen.at(-1) !== t) seen.push(t); };
  const old = lib.presentations.find(x => x.kind === 'song' && x !== p)!;
  return { show, live, p, macro, list, prop, back, seen, old, go: (index = 0) => live.perform({ triggerSlide: { presentation: p.id, index } }), end: () => { live.perform({ clearAll: {} }); } };
}

for (const how of ['macro', 'clear on the slide'] as const) for (const kind of ['song', 'announcement'] as const) test(`a walk-out slide clears first and goes round without starting over: ${how}, ${kind}`, async () => {
  const t = setup(kind), s = t.p.groups[0].slides[0]; s.media = t.back;
  s.actions = how === 'macro' ? [{ macro: { _0: t.macro.id } }] : [{ clearAll: {} }, { playAudioPlaylist: { _0: t.list.id } }];
  t.live.perform({ triggerSlide: { presentation: t.old.id, index: 0 } }); t.live.perform({ toggleProp: { _0: t.prop.id } }); t.live.perform({ stageMessage: { _0: 'x' } }); t.seen.length = 0;
  t.go(); assert.deepEqual(t.live.state.props, []); assert.equal(t.live.state.media?.path, '/back.mp4'); if (kind === 'announcement') assert.equal(t.live.state.slide, undefined, 'the song is gone');
  const music = t.live.state.audio!.id, play = t.live.state.mediaPlay; assert.ok(music);
  await rest(1800); assert.deepEqual(t.seen.slice(0, 4), ['0', '1', '2', '0'], 'it comes round and is never off'); assert.equal(t.live.state.audio!.id, music); assert.equal(t.live.state.mediaPlay, play);
  // Chosen again by hand it clears again, and the music carries on.
  t.live.perform({ toggleProp: { _0: t.prop.id } }); t.go(); assert.deepEqual(t.live.state.props, []); assert.equal(t.live.state.audio!.id, music); assert.equal(t.live.state.mediaPlay, play); assert.ok(!t.seen.includes('none'));
  // The macro's own button starts it all over.
  if (how === 'macro') { t.live.perform({ macro: { _0: t.macro.id } }); assert.notEqual(t.live.state.audio!.id, music); assert.equal(t.live.state[kind === 'song' ? 'slide' : 'announcement'], undefined); }
  t.end();
});
test('the rest of what a slide does still happens, and a clear after a wait is a real one', async () => {
  const t = setup(), s = t.p.groups[0].slides[1]; t.p.slideshow = undefined;
  s.actions = [{ macro: { _0: t.macro.id } }, { stageMessage: { _0: 'after' } }, { wait: { _0: 0.05 } }, { clearAll: {} }];
  t.live.perform({ playMedia: { _0: t.back } }); t.go(1);
  assert.equal(t.live.state.stageMessage, 'after'); assert.equal(t.live.state.slide?.index, 1); assert.equal(t.live.state.media, undefined, 'it brought none, so what was on goes'); assert.ok(t.live.state.audio);
  await rest(90); assert.equal(t.live.state.slide, undefined); assert.equal(t.live.state.audio, undefined);
});
test('clearing one layer leaves the slide, and actions can be told to run each time round', async () => {
  const t = setup(), s = t.p.groups[0].slides[0]; s.actions = [{ clear: { _0: 'slide' } }, { clear: { _0: 'props' } }]; s.everyRound = true;
  t.live.perform({ toggleProp: { _0: t.prop.id } }); t.live.perform({ playMedia: { _0: t.back } }); t.go(); assert.equal(t.live.state.slide?.index, 0); assert.deepEqual(t.live.state.props, []); assert.equal(t.live.state.media?.path, '/back.mp4');
  t.live.perform({ toggleProp: { _0: t.prop.id } }); await rest(1700); assert.deepEqual(t.live.state.props, []); assert.ok(!t.seen.slice(1).includes('none')); t.end();
});
test('stepping round a slideshow by hand does not start the music over', () => {
  const t = setup(); t.p.groups[0].slides[0].actions = [{ macro: { _0: t.macro.id } }]; t.go(); const music = t.live.state.audio!.id;
  for (let i = 0; i < 3; i++) t.live.perform({ next: {} }); assert.equal(t.live.state.slide?.index, 0); assert.equal(t.live.state.audio!.id, music); t.end();
});

test('a sermon macro on a slide sets the look, clears and starts the clock, and the slide stays', () => {
  const t = setup(), look = t.show.looks[1] ?? t.show.looks[0], timer = t.show.timers[0]; let on = ''; (t.live as any).lib.setLook = (id: string) => { on = id; };
  t.macro.actions = [{ setLook: { _0: look.id } }, { clearAll: {} }, { startTimer: { _0: timer.id } }]; t.p.slideshow = undefined; t.p.groups[0].slides[0].actions = [{ macro: { _0: t.macro.id } }];
  t.live.perform({ triggerSlide: { presentation: t.old.id, index: 0 } }); t.live.perform({ playMedia: { _0: t.back } }); t.go();
  assert.equal(t.live.state.slide?.presentationID, t.p.id); assert.equal(on, look.id); assert.ok(t.live.state.timers[timer.id].running); assert.equal(t.live.state.media, undefined);
});
