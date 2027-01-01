import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import type { Surface } from '../src/core/api.ts';
import type { ScreenConfig } from '../src/core/model.ts';
import { Afar, places, setupOf, unwish, wish } from '../src/main/afar.ts';

const DEVICE = 'computer-1';
function room() {
  const hub = fs.mkdtempSync(path.join(os.tmpdir(), 'afar-')); fs.writeFileSync(path.join(hub, 'sync.json'), '{}');
  const o = { on: true, busy: false, used: 0, surfaces: [{ id: 'o1', name: 'Left', kind: 'display', on: true, width: 1920, height: 1080, fps: 60, keying: 'keyfill', display: { id: 1, name: 'HDMI', width: 1920, height: 1080, port: 'A' }, keyDisplay: { id: 2, name: 'HDMI', width: 1920, height: 1080 }, straight: true, delay: 40, corners: [[0, 0], [0.1, 0], [0, 0], [0, 0]], tint: { red: 0.9 }, sound: true, regions: [{ screenID: 's1', name: 'Left', x: 0, y: 0, w: 1920, h: 1080 }] }] as Surface[], screens: [{ id: 's1', name: 'Left', role: 'audience', width: 1920, height: 1080, output: { none: {} }, enabled: true }] as ScreenConfig[] };
  const pc = new Afar({ hub: () => (o.on ? hub : undefined), device: () => DEVICE, name: 'Booth', now: () => ({ surfaces: o.surfaces, screens: o.screens, displays: [], states: [] }), busy: () => o.busy, use: (s, x) => { o.used++; o.surfaces = s; o.screens = o.screens.map(y => ({ ...y, ...x.find(z => z.id === y.id) })); } }, 40);
  return { hub, o, pc, place: () => places(hub).read()[0], ask: (name: string) => { const p = places(hub).read()[0]; wish(hub, DEVICE, { rev: p.rev, from: 'Ann', surfaces: p.surfaces.map(s => ({ ...s, name })), screens: p.screens.map(s => ({ ...s, role: 'stage' as const })) }); } };
}
const later = (ms: number) => new Promise(r => setTimeout(r, ms));

test('a change waits until nothing has been showing for a while, and then is taken whole and once', async () => {
  const r = room(); await r.pc.look(); const was = structuredClone(r.o.surfaces); assert.deepEqual(r.place().surfaces, was); assert.deepEqual(r.place().screens, r.o.screens.map(setupOf));
  r.o.busy = true; await r.pc.look(); r.ask('Right'); await r.pc.look(); assert.equal(r.o.used, 0); assert.equal(r.place().asked?.from, 'Ann'); assert.equal(r.place().asked?.surfaces[0].name, 'Right');
  r.o.busy = false; await r.pc.look(); assert.equal(r.o.used, 0, 'an empty screen for a moment'); await later(60); await r.pc.look(); await r.pc.look(); assert.equal(r.o.used, 1);
  assert.deepEqual(r.o.surfaces, was.map(s => ({ ...s, name: 'Right' }))); assert.equal(r.o.screens[0].role, 'stage'); assert.equal(r.place().asked, undefined); assert.match(r.place().news!.text, /took the change Ann sent/); fs.rmSync(r.hub, { recursive: true });
});
test('a change made for outputs that are different by now is not used, and neither is a broken one', async () => {
  const r = room(); await r.pc.look(); r.ask('Right'); r.o.surfaces = r.o.surfaces.map(s => ({ ...s, width: 1280 })); await r.pc.look(); assert.equal(r.o.used, 0); assert.ok(r.place().news!.bad); assert.equal(r.place().asked, undefined); assert.equal(r.place().surfaces[0].width, 1280);
  const f = path.join(r.hub, 'Computers', `${DEVICE}.asked.json`); fs.writeFileSync(f, '{"format":1,"rev":'); await r.pc.look(); fs.writeFileSync(f, JSON.stringify({ format: 1, rev: r.place().rev, surfaces: [{}, null, 4] })); await r.pc.look(); assert.equal(r.o.used, 0);
  assert.throws(() => wish(r.hub, DEVICE, { rev: '', from: '', surfaces: [], screens: [] }), /one output/); assert.throws(() => wish(r.hub, '../../outside', { rev: '', from: '', surfaces: r.o.surfaces, screens: [] }), /any more/); r.ask('Right'); unwish(r.hub, DEVICE); await r.pc.look(); assert.equal(r.o.used, 0); fs.rmSync(r.hub, { recursive: true });
});
test('nothing is there until it is turned on, or after it is turned off', async () => {
  const r = room(); r.o.on = false; await r.pc.look(); assert.deepEqual(fs.readdirSync(r.hub), ['sync.json']); r.o.on = true; await r.pc.look(); r.ask('Right'); r.o.on = false; await r.pc.look(); assert.deepEqual(fs.readdirSync(path.join(r.hub, 'Computers')), []); r.o.on = true; fs.rmSync(path.join(r.hub, 'sync.json')); await r.pc.look(); assert.equal(r.place(), undefined); assert.equal(r.o.used, 0); fs.rmSync(r.hub, { recursive: true });
});
