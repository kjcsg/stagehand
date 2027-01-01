import assert from 'node:assert/strict';
import dgram from 'node:dgram';
import fs from 'node:fs';
import { test } from 'node:test';
import { pretendAtem } from '../../Windows/test/pretend-atem.mjs';
import { actions } from './actions.js';
import plugin from './main.js';
import { names, rows } from './panel.js';

const spec = JSON.parse(fs.readFileSync(new URL('plugin.json', import.meta.url), 'utf8')), until = async f => { for (let i = 0; i < 300; i++) { if (f()) return; await new Promise(r => setTimeout(r, 20)); } assert.fail('waited too long: ' + f); };
/** What an action gets when nothing was changed in it, and what was. */
const filled = (id, v) => ({ ...Object.fromEntries((spec.actions.find(a => a.id === id).fields ?? []).map(f => [f.id, f.default ?? (f.type === 'choice' ? f.options[0].id : f.type === 'text' ? '' : 0)])), ...v });

test('it runs the switcher, and shows what it says', async () => {
  // One packet in four is lost on the way.
  const atem = await pretendAtem({ drop: 4 }), does = {}, offers = {}, log = []; let panel, press;
  const datagrams = async ({ host, port }) => { const k = dgram.createSocket('udp4'); await new Promise(ok => k.connect(port, host, ok)); return { send: async d => { k.send(d); }, onData: f => k.on('message', f), onClose() {}, close: () => k.close() }; };
  plugin({ settings: { host: '127.0.0.1', me: 1, sources: true, keys: true, auxes: true, media: true, macros: true, sound: true }, datagrams, panel: p => { panel = p; }, offer: (n, l) => { offers[n] = l; }, log: (...l) => log.push(l.join(' ')), onSettings() {}, action: (id, f) => { does[id] = v => f(filled(id, v)); }, button: (_id, f) => { press = f; } });
  assert.deepEqual(Object.keys(does).sort(), spec.actions.map(a => a.id).sort(), 'plugin.json and the code have the same actions');
  const wanted = new Set(spec.actions.flatMap(a => a.fields ?? []).flatMap(f => f.offers ?? []));
  const row = t => panel.find(r => r.title === t), click = (r, t) => press(row(r).buttons.find(b => b.title === t).value), lit = r => row(r).buttons.filter(b => b.lit).map(b => b.title);
  await assert.rejects(does.cut(), /doesn't answer at 127.0.0.1/);
  await until(() => row('ATEM Production Studio 4K')); for (const n of wanted) assert.ok(offers[n], n);
  assert.deepEqual(offers.macros, [{ id: '3', title: 'Walk in' }]); assert.deepEqual(offers.stills.map(x => x.title), ['1  Logo', '2  Welcome']); assert.ok(!offers.sources.some(x => x.title === 'Program') && offers.outputs.some(x => x.title === 'Program'));
  assert.equal(row('Downstream key 1').note, 'Stagehand fill'); assert.deepEqual(lit('Program'), ['CAM1']);

  await does.take({ source: 3 }); await until(() => lit('Program')[0] === 'FILL' && lit('Preview')[0] === 'CAM1');
  await click('Preview', 'CAM2'); await until(() => atem.s.preview === 2); await click('ATEM Production Studio 4K', 'Cut'); await until(() => lit('Program')[0] === 'CAM2');
  await does.dsk({ key: 1, to: 'on' }); await until(() => atem.s.dsk[0] === 1 && row('Downstream key 1').light === 'red'); const so = atem.heard.length; await does.dsk({ key: 1, to: 'on' }); assert.equal(atem.heard.length, so, 'on already'); await does.dsk({ key: 2, to: 'on', how: 'cut' }); await until(() => atem.s.dsk[1] === 1);
  await does.black({ to: 'back' }); assert.equal(atem.s.black, 0); await does.black({ to: 'black' }); await until(() => row('ATEM Production Studio 4K').note === 'Faded to black'); await does.black({ to: 'back' }); await until(() => atem.s.black === 0);
  await does.usk({ key: 1, to: 'toggle' }); await until(() => lit('Key 1').length === 1); await does.changes({ background: true, key1: true }); await until(() => lit('Next transition').join() === 'Mix,Background,Key 1'); await does.style({ style: '2', frames: 30 }); await until(() => lit('Next transition')[0] === 'Wipe');
  await does.aux({ aux: 1, source: 1 }); await until(() => lit('Aux 1')[0] === 'CAM1'); await does.still({ player: 1, still: 2 }); await until(() => row('Media player 1').note === 'Welcome');
  await does.sound({ channel: 1, to: 'follow' }); await does.level({ channel: 1, level: -6 }); await until(() => lit('Camera 1')[0] === 'With picture' && row('Camera 1').note === '-6.0 dB'); await does.level({ channel: 1, level: -60 }); await until(() => row('Camera 1').note === 'Silent');
  await does.macro({ macro: 3 }); await until(() => row('A macro is running')); await does.macroGo({ to: 'stop' }); await until(() => !row('A macro is running'));
  await does.dskLuma({ key: 1, premultiplied: true, clip: 50, gain: 70.5 }); assert.deepEqual(atem.heard.at(-1), ['CDsG', '0f00010001f402c100000000']);
  // What it doesn't have is said, rather than left to nothing happening.
  for (const [id, v, why] of [['program', { source: 99 }, /no source 99/], ['usk', { key: 2 }, /no upstream key 2/], ['dsk', { key: 3 }, /no downstream key 3/], ['style', { style: '3' }, /no DVE/], ['uskPlace', {}, /no DVE/], ['macro', { macro: 1 }, /no macro in place 1/], ['still', { still: 9 }, /no still in place 9/], ['clip', {}, /no clip/], ['play', {}, /only stills/], ['record', {}, /no recorder/], ['stream', {}, /no streaming/], ['box', {}, /no SuperSource/], ['window', {}, /no window 3/]]) await assert.rejects(async () => does[id](v), why, id);
  // The rest is at least something the switcher takes.
  for (const id of ['blackRate', 'dip', 'wipe', 'tryIt', 'bar', 'dskRate', 'dskSource', 'dskMask', 'uskSource', 'uskKind', 'uskLuma', 'uskChroma', 'uskShape', 'uskMask', 'color', 'capture', 'balance', 'master', 'fadesWithBlack', 'keep', 'rename']) { const n = atem.heard.length; await does[id]({ source: 1, cut: 1, fill: 1, long: 'Front' }); assert.ok(atem.heard.length > n, id); }
  atem.sleep(true); await until(() => row('ATEM')?.light === 'red'); await assert.rejects(does.cut(), /doesn't answer/); atem.sleep(false); await until(() => row('ATEM Production Studio 4K')); atem.close();
  assert.ok(!log.some(l => /error|failed/i.test(l)), log.join('\n'));
});
test('the newer sound mixer is run in its own units', async () => {
  const sent = [], state = { inputs: {}, fairlight: { inputs: { 1301: { sources: { '-65280': { properties: { faderGain: -600, mixOption: 2 } } } } }, master: { properties: { faderGain: 0 } } }, video: { mixEffects: [], downstreamKeyers: [], auxilliaries: [] }, media: { players: [], stillPool: [], clipPool: [] }, macro: { macroProperties: [] }, info: {} };
  const does = actions({ me: 0, atem: new Proxy({ state }, { get: (t, k) => (k in t ? t[k] : async (...a) => { sent.push([k, ...a]); }) }) });
  await does.level({ channel: 1301, level: -6.5 }); await does.sound({ channel: 1301, to: 'follow' }); await does.master({ level: -60 });
  assert.deepEqual(sent, [['setFairlightAudioMixerSourceProps', 1301, '-65280', { faderGain: -650 }], ['setFairlightAudioMixerSourceProps', 1301, '-65280', { mixOption: 4 }], ['setFairlightAudioMixerMasterProps', { faderGain: -10_000 }]]);
  assert.deepEqual(names(state, 0).sounds, [{ id: '1301', title: 'Mic 1' }]); assert.match(rows(state, 0, {})[0].note, /no mix effect 1/);
});
