// The plugin with a stand-in for Stagehand, speaking to pretend projectors that answer as real ones were seen to.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import net from 'node:net';
import test, { after } from 'node:test';
import plugin from './main.js';

const servers = [], sockets = new Set(); after(() => { servers.forEach(s => s.close()); sockets.forEach(k => k.destroy()); });
async function projector(greeting, answer) {
  const heard = [], s = net.createServer(k => { sockets.add(k); k.on('error', () => {}); k.write(greeting); let had = ''; k.on('data', d => { had += d; for (let i; (i = had.indexOf('\r')) >= 0; had = had.slice(i + 1)) { const l = had.slice(0, i); heard.push(l); k.write(answer(l)); } }); });
  servers.push(s); await new Promise(r => s.listen(0, '127.0.0.1', r));
  return { heard, port: s.address().port };
}
/** PJLink with its answers in small letters. */
function small(power) { return l => { const v = /^%1POWR (.)$/.exec(l)?.[1]; if (v === '?') return `%1powr=${power}\r`; power = v === '1' ? '3' : '2'; return '%1powr=ok\r'; }; }

function connect({ host, port }) {
  return new Promise((ok, no) => {
    const k = net.connect({ host, port }); sockets.add(k); let had = '', check = () => {};
    const line = { send: t => k.write(t), close: () => k.destroy(), read: ({ until, timeout }) => new Promise((yes, fail) => { const t = setTimeout(() => fail(new Error('timeout')), timeout); check = () => { const i = had.indexOf(until); if (i < 0) return; clearTimeout(t); const r = had.slice(0, i); had = had.slice(i + until.length); check = () => {}; yes(r); }; check(); }) };
    k.on('data', d => { had += d; if (line.onData) { const t = had; had = ''; line.onData(t); } else check(); }); k.on('close', () => line.onClose?.()); k.on('error', no); k.on('connect', () => ok(line));
  });
}
function start(projectors, wake = async () => {}) {
  const actions = {}, buttons = {}, got = { rows: [], said: [] }, s = { wake, say: t => got.said.push(t), settings: { projectors }, onSettings: f => { got.changed = f; }, action: (id, f) => { actions[id] = f; }, button: (id, f) => { buttons[id] = f; }, panel: rows => { got.rows = rows; }, hash: (k, t) => createHash(k).update(t).digest('hex'), connect };
  plugin(s);
  return { ...got, actions, buttons, row: n => got.rows.find(r => r.title === n), until: async (f, ms = 5000) => { for (let i = 0; i < ms / 25; i++) { if (f()) return; await new Promise(r => setTimeout(r, 25)); } assert.fail('waited too long: ' + f + JSON.stringify(got.rows)); } };
}
const at = (name, p, more) => ({ id: 'id-' + name, name, host: '127.0.0.1', port: p.port, kind: 'pjlink', ...more });

test('PJLink: how each is, one on, all off, and off asks first', async () => {
  const l = await projector('pjlink 0\r', small('0')), r = await projector('PJLINK 0\r', small('1')), a = start([at('Left', l), at('Right', r)]);
  await a.until(() => a.row('Left').note === 'Off' && a.row('Right').note === 'On'); assert.equal(a.row('Right').light, 'green');
  assert.ok(a.row('Left').buttons[1].confirm && a.row('Every projector').buttons[1].confirm && !a.row('Left').buttons[0].confirm);
  await a.buttons.on('id-Left'); await a.until(() => a.row('Left').note === 'Warming up'); assert.ok(!r.heard.includes('%1POWR 1'));
  await a.actions.power({ power: 'off', projector: 'all' }); await a.until(() => a.row('Left').note === 'Cooling down' && a.row('Right').note === 'Cooling down');
});
test('PJLink: the password goes hashed, and trouble is said in words', async () => {
  const key = createHash('md5').update('0a1bsecret').digest('hex'), p = await projector('PJLINK 1 0a1b\r', l => (l === key + '%1POWR ?' ? '%1POWR=1\r' : 'PJLINK ERRA\r')), busy = await projector('PJLINK 0\r', () => '%1POWR=ERR3\r');
  const a = start([at('Right one', p, { password: 'secret' }), at('Wrong one', p, { password: 'no' }), at('None', p), at('Busy', busy)]);
  await a.until(() => a.row('Right one').note === 'On'); assert.match(a.row('Wrong one').note, /didn't accept the PJLink password/); assert.match(a.row('None').note, /asks for its PJLink password/);
  await assert.rejects(a.actions.power({ power: 'off', projector: 'id-Busy' }), /^Error: Busy couldn't be turned off: .*cooling down\.$/);
});
test("Optoma's own commands, past the prompt", async () => {
  let on = 0; const p = await projector('Optoma_PJ> ', l => `${l === '~00124 1' ? 'Ok' + on : l === '~0000 1' ? 'P' : 'F'}\r\nOptoma_PJ> `), a = start([at('Left', p, { kind: 'optoma' })]);
  await a.until(() => a.row('Left').note === 'Off'); await a.actions.power({ power: 'on', projector: 'id-Left' }); await a.until(() => a.row('Left').note === 'Turning on');
  on = 1; await a.until(() => a.row('Left').note === 'On'); await assert.rejects(a.actions.power({ power: 'off', projector: 'all' }), /couldn't be turned off/); assert.deepEqual(p.heard.slice(0, 2), ['~00124 1', '~0000 1']);
});
test('one that leaves the network when it is off is woken, and then told to come on', async () => {
  const mac = '02:00:5E:00:53:01', p = await projector('PJLINK 0\r', small('0')), row = at('Left', { port: 1 }, { mac }), woke = [];
  const a = start([row], async m => { woke.push(m); if (woke.length === 2) row.port = p.port; });
  await a.until(() => a.row('Left').note === 'Off, or not on the network'); await a.buttons.off('id-Left'); assert.equal(woke.length, 0);
  await a.buttons.on('id-Left'); await a.until(() => a.row('Left').note === 'Waking up'); await a.until(() => a.row('Left').note === 'Warming up', 15_000); assert.deepEqual(woke, [mac, mac]); assert.ok(p.heard.includes('%1POWR 1')); assert.deepEqual(a.said, []);
});
test('one that says yes while it cools down, and does nothing, is told again until it comes on, but not after Off', async () => {
  let told = 0, power = '0'; const p = await projector('pjlink 0\r', l => { if (l === '%1POWR ?') return `%1powr=${power}\r`; if (l === '%1POWR 1' && ++told === 2) power = '1'; return '%1powr=ok\r'; }), a = start([at('Left', p)]);
  await a.buttons.on('id-Left'); await a.until(() => a.row('Left').note === 'Turning on'); assert.equal(told, 1); await a.until(() => a.row('Left').note === 'On', 20_000); assert.equal(told, 2);
  told = 5; power = '0'; await a.buttons.on('id-Left'); await a.buttons.off('id-Left'); await a.until(() => a.row('Left').note === 'Off'); assert.equal(told, 6);
});
test('one that is out of reach does not stop the others, and none at all is said', async () => {
  const p = await projector('PJLINK 0\r', small('0')), a = start([at('Gone', { port: 1 }), at('New', p, { host: '' }), at('Left', p)]);
  await a.until(() => a.row('Left').note === 'Off'); assert.match(a.row('Gone').note, /can't be reached/); assert.match(a.row('New').note, /no address/); assert.equal(a.row('Gone').light, 'red');
  await assert.rejects(a.actions.power({ power: 'on', projector: 'all' }), /Gone couldn't.*New couldn't/); assert.ok(p.heard.includes('%1POWR 1'));
  const none = start([]); assert.ok(none.row('No projectors yet')); await assert.rejects(none.actions.power({ power: 'on', projector: 'all' }), /No projector is set up/);
});
