import assert from 'node:assert/strict';
import { mock, test } from 'node:test';
import plugin, { clock, next } from './main.js';

const at = (...d) => new Date(...d).getTime(), row = x => ({ id: 'a', on: true, name: 'Projectors', day: '0', time: '7:30 am', run: 'projectors on', ...x });

test('times are read as people write them, and not guessed', () => {
  for (const [t, want] of [['7:30 am', [7, 30]], ['7pm', [19, 0]], ['12:05 a.m.', [0, 5]], ['12 PM', [12, 0]], ['19:30', [19, 30]], ['7:30', [7, 30]]]) assert.deepEqual(clock(t), want, t);
  for (const t of ['', '7', '25:00', '7:75', '13 pm', 'noon', '0 am']) assert.equal(clock(t), undefined, t);
});
test('the next one is on the right day', () => {
  // The 3rd of January 2027 is a Sunday.
  const now = at(2027, 0, 3, 7, 30);
  assert.equal(next(row(), now - 1), now); assert.equal(next(row(), now), at(2027, 0, 10, 7, 30));
  assert.equal(next(row({ day: 'week' }), now), at(2027, 0, 4, 7, 30)); assert.equal(next(row({ day: 'all', time: '7am' }), now), at(2027, 0, 4, 7)); assert.equal(next(row({ time: 'x' }), now), undefined);
});
test('each runs once, also after a restart, and can be skipped', async () => {
  let kept, rows = [row()], known = true, set, panel; const ran = [], said = [], buttons = {};
  // What an earlier run had waiting ends with it.
  const start = now => { mock.timers.reset(); mock.timers.enable({ apis: ['Date', 'setTimeout'], now }); return plugin({ settings: { times: rows }, load: async () => kept && JSON.parse(kept), save: async v => { kept = JSON.stringify(v); }, library: async () => ({ macros: [{ id: 'm', name: 'Projectors On' }] }), run: async c => { ran.push(c); return known; }, panel: p => { panel = p; }, log() {}, say: t => said.push(t), onSettings: f => { set = f; }, button: (id, f) => { buttons[id] = f; } }); };
  const pass = async s => { for (let i = 0; i < s; i += 2) { mock.timers.tick(2000); for (let k = 0; k < 20; k++) await Promise.resolve(); } };
  await start(at(2027, 0, 3, 7, 29, 50)); assert.deepEqual(ran, []); assert.match(panel[0].note, /^Today at 7:30/);
  await pass(14); assert.deepEqual(ran, ['macro Projectors On']); await pass(200); assert.equal(ran.length, 1);
  await start(at(2027, 0, 3, 7, 31)); assert.equal(ran.length, 1, 'not again after a restart');
  kept = undefined; await start(at(2027, 0, 3, 7, 31)); assert.equal(ran.length, 2, 'a little late is made up for');
  // Next Sunday is skipped.
  await buttons.skip(panel[0].buttons[0].value); assert.match(panel[0].note, /^Skipping Sunday/);
  mock.timers.setTime(at(2027, 0, 10, 7, 30, 1)); await pass(4); assert.equal(ran.length, 2); assert.match(panel[0].note, /^Sunday/);
  // One just set to a time that has passed waits, and what isn't known is told.
  known = false; rows = [row({ time: '7:29 am' })]; set({ times: rows }); await pass(4); assert.equal(ran.length, 2);
  rows = [row({ time: '7:31 am', run: 'nonsense' })]; set({ times: rows }); await pass(70); assert.equal(ran.at(-1), 'nonsense'); assert.match(said[0], /no macro or command "nonsense"/); assert.equal(panel[0].light, 'red');
  mock.timers.reset();
});
