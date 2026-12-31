import assert from 'node:assert/strict';
import test from 'node:test';
import * as M from '../src/core/model.ts';
import { matches, midiBytes, midiTrigger, parseCommand, rossTrigger, showsInput } from '../src/core/commands.ts';
import { decodeOSC, encodeOSC, isRelease, oscCommands } from '../src/core/osc.ts';
import { Live } from '../src/core/live.ts';

const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const song = M.presentation({ id: id(1), name: 'Psalm 23', groups: [M.group({ name: 'Verse 1', slides: [M.textSlide('one'), M.textSlide('two')] })] });
const show = M.show({
  looks: [{ id: id(2), name: 'Worship', screens: [] }], macros: [{ id: id(3), name: 'Walk in' }], timers: [{ id: id(4), name: 'Countdown' }], layers: [{ id: 'media', name: 'Media' }, { id: 'slide', name: 'Slide' }, { id: 'side', name: 'LED Wall' }],
  messages: [{ id: id(5), name: 'Nursery', template: 'Child {Number} needs {Who=a parent}' }], playlists: [{ id: id(6), name: 'Sunday 9', items: [M.itemFor(id(1))] }],
  media: [{ id: id(7), path: 'camera:abc', kind: 'camera', name: 'Pulpit' }], screens: [{ id: id(8), name: 'Center', role: 'stage' }], stageLayouts: [{ id: id(9), name: 'Band' }],
  audioPlaylists: [{ id: id(0), name: 'Walk-in music', tracks: [{ id: 'a', path: 'a.mp3', kind: 'audio' }, { id: 'b', path: 'b.mp3', kind: 'audio' }] }],
});
const lib = { show, presentations: [song], setLook() {}, setArrangement() {} };

test('text commands', () => {
  const live = new Live(lib), p = (t: string) => parseCommand(t, lib, live.state);
  assert.deepEqual(p('NEXT'), [{ next: {} }]);
  assert.deepEqual(p('look wor'), [{ setLook: { _0: id(2) } }]);
  assert.deepEqual(p('clear led wall'), [{ clear: { _0: 'side' } }]);
  assert.deepEqual(p('clear lyrics'), [{ clear: { _0: 'slide' } }]);
  assert.deepEqual(p('presentation Psalm 23'), [{ triggerSlide: { presentation: id(1), index: 0 } }]);
  assert.deepEqual(p('presentation Psalm 23 2'), [{ triggerSlide: { presentation: id(1), index: 1 } }]);
  assert.deepEqual(p('presentation Psalm 23 9'), []);
  assert.deepEqual(p('slide 2'), []);
  assert.deepEqual(p('playlist sunday 9 item 1 slide 2'), [{ triggerPlaylistItem: { playlist: id(6), item: 0, slide: 1 } }]);
  assert.deepEqual(p('message nursery number=12'), [{ showMessage: { _0: id(5), _1: { Number: '12', Who: 'a parent' } } }]);
  assert.deepEqual(p('message nursery 12')[0].showMessage._1.Number, '12');
  assert.deepEqual(p('timer restart').map(a => Object.keys(a)[0]), ['resetTimer', 'startTimer']);
  assert.deepEqual(p('stage layout band on center'), [{ setStageLayout: { layout: id(9), screen: id(8) } }]);
  assert.deepEqual(p('go to the bridge'), [{ triggerGroup: { name: 'bridge' } }]);
  assert.ok(showsInput(p('camera')[0]));
  assert.deepEqual(p('rm -rf'), []);
});

test('OSC there and back, bundles, and damaged packets', () => {
  assert.deepEqual(decodeOSC(encodeOSC('/look/Worship', ['3', '0.5', 'hi there'])), [{ address: '/look/Worship', args: [3, 0.5, 'hi there'] }]);
  const a = encodeOSC('/next'), bundle = Buffer.concat([Buffer.from('#bundle\0'), Buffer.alloc(8), Buffer.from([0, 0, 0, a.length]), a]);
  assert.equal(decodeOSC(bundle)[0].address, '/next');
  for (let n = 0; n < a.length; n++) decodeOSC(encodeOSC('/a', ['1', 'b']).subarray(0, n));
  assert.deepEqual(oscCommands({ address: '/cuescreens/look/Sunday_Night', args: [1] }), ['look Sunday_Night 1', 'look Sunday_Night', 'look Sunday Night 1', 'look Sunday Night']);
  assert.ok(isRelease({ address: '/x', args: [0] })); assert.ok(!isRelease({ address: '/x', args: [] }));
});

test('controls: MIDI, RossTalk and text', () => {
  assert.deepEqual(midiTrigger([0x91, 60, 100]), { midiNote: { channel: 2, note: 60 } });
  assert.equal(midiTrigger([0x91, 60, 0]), undefined);
  assert.ok(matches({ midiNote: { note: 60 } }, { midiNote: { channel: 2, note: 60 } }));
  assert.ok(!matches({ midiNote: { channel: 1, note: 60 } }, { midiNote: { channel: 2, note: 60 } }));
  assert.ok(!matches({ midiCC: { cc: 7 } }, { midiCC: { channel: 1, cc: 7, value: 0 } }));
  assert.ok(matches({ text: { _0: ' Go ' } }, { text: { _0: 'go' } }));
  assert.deepEqual(rossTrigger('GPI 05'), { rossGPI: { _0: 5 } }); assert.deepEqual(rossTrigger('CC 2:07'), { rossCC: { bank: 2, number: 7 } });
  assert.deepEqual(midiBytes({ kind: 'programChange', channel: 16, number: 5, value: 1 }), [0xcf, 5]);
  assert.deepEqual(midiBytes({ kind: 'noteOn', channel: 99, number: 300, value: -4 }), [0x9f, 127, 0]);
});

test('music plays through its list and goes round', () => {
  const live = new Live(lib), now = () => live.state.audio?.path;
  live.perform({ playAudioPlaylist: { _0: id(0) } }); assert.equal(now(), 'a.mp3');
  live.audioEnded(live.state.audio!.id); assert.equal(now(), 'b.mp3');
  live.perform({ nextTrack: {} }); assert.equal(now(), 'a.mp3');
  live.perform({ stopAudio: {} }); assert.equal(now(), undefined);
  live.perform({ nextTrack: {} }); assert.equal(now(), undefined);
});
