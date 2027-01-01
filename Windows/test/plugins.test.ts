import assert from 'node:assert/strict';
import dgram from 'node:dgram';
import http from 'node:http';
import net from 'node:net';
import { test } from 'node:test';
import { asPlugin, choices, hostOf, inside, KEPT, macOf, may, passwords, pluginAction, pluginWords, reaches, readSpec, usePlugins, valuesFor, wakes, type PluginInfo } from '../src/core/plugins.ts';
import { everyone, isLocal, Lines, wake } from '../src/main/reachout.ts';
import { makeStagehand } from '../src/plugin/stagehand.ts';

const json = (x: object = {}) => JSON.stringify({ id: 'sign', name: 'Sign', version: '1.0.0', api: 1, author: 'A', description: 'D', ...x });
const LIST = { id: 'signs', type: 'list', title: 'Signs', item: 'Sign', fields: [{ id: 'name', type: 'text', title: 'Name' }, { id: 'host', type: 'address', title: 'Address' }, { id: 'pass', type: 'password', title: 'Password' }] };
const spec = readSpec(json({ network: ['settings', 'API.example.com'], settings: [LIST, { id: 'level', type: 'number', title: 'Level', min: 1, max: 5, default: 3 }], actions: [{ id: 'show', title: 'Show', fields: [{ id: 'which', type: 'choice', title: 'Which', from: 'signs', all: 'Every sign' }, { id: 'text', type: 'text', title: 'Words' }] }] }));
const row = (id: string, name: string, host: string, pass = '') => ({ id, name, host, pass });

test('a plugin.json that is wrong is refused, and says what is wrong', () => {
  const field = (x: object) => ({ settings: [{ id: 'a', type: 'text', title: 'x', ...x }] });
  const wrong: [object, RegExp][] = [
    [{ id: '../x' }, /id can have/], [{ version: '1' }, /version/], [{ api: 9 }, /newer version of Stagehand/], [{ main: '../a.js' }, /main/], [{ network: ['*'] }, /network/], [{ network: ['http://x'] }, /network/], [{ show: 'all' }, /show/],
    [field({ id: 'constructor' }), /id of letters/], [field({ type: 'color' }), /type "color"/], [field({ type: 'choice', from: 'b' }), /isn't a list/], [{ actions: [{ id: 'a', title: 'x', fields: [{ id: 'p', type: 'password', title: 'x' }] }] }, /type "password"/],
  ];
  for (const [x, why] of wrong) assert.throws(() => readSpec(json(x)), why);
  assert.throws(() => readSpec('{'), /valid JSON/);
  assert.ok(inside('lib/a-b.js')); for (const p of ['../a.js', 'a/../b.js', '/a.js', 'a\\b.js', 'C:/a.js', '.hidden', 'a//b', 'a.']) assert.ok(!inside(p), p);
});
test('it reaches only what was typed in or named, and that is what the person is told', () => {
  const v = valuesFor(spec.settings, { signs: [row('a', 'Door', 'http://10.0.0.5:8080/x')] });
  assert.equal(reaches(spec, v, '10.0.0.5'), 'typed'); assert.equal(reaches(spec, v, 'api.example.com'), 'named');
  for (const h of ['10.0.0.6', 'example.com', 'x.api.example.com', 'settings', '', 'localhost']) assert.equal(reaches(spec, v, h), undefined, h);
  assert.equal(reaches(readSpec(json()), v, '10.0.0.5'), undefined);
  assert.equal(hostOf('fe80::1'), 'fe80::1'); assert.equal(hostOf('[fe80::1]:80'), 'fe80::1'); assert.equal(hostOf('sign.local:80'), 'sign.local');
  assert.deepEqual(may(spec), ['Connect to the addresses you type into its settings', 'Connect to api.example.com']); assert.equal(may(readSpec(json({ show: 'run' }))).length, 2);
  for (const a of ['127.0.0.1', '10.1.1.1', '192.168.1.1', '172.20.0.1', '169.254.169.254', '::1', '::ffff:10.0.0.1', 'fd00::1']) assert.ok(isLocal(a), a);
  assert.ok(!isLocal('93.184.216.34') && !isLocal('2606:4700::1'));
});
test('what is typed in can be woken, and nothing else', async () => {
  for (const t of ['00:00:5E:00:53:01', '00-00-5e-00-53-01', ' 00005E005301 ']) assert.equal(macOf(t), '00005e005301'); for (const t of ['00:00:5E:00:53', '00:00:5E:00:53:0G', '00:00-5E:00:53:01', '']) assert.equal(macOf(t), undefined);
  const v = valuesFor(spec.settings, { signs: [row('a', '00:00:5E:00:53:01', 'x')] }); assert.ok(wakes(spec, v, '00005e005301') && !wakes(spec, v, '00005e005302') && !wakes(readSpec(json()), v, '00005e005301'));
  assert.equal(everyone('10.0.1.5', '255.255.255.0'), '10.0.1.255'); assert.equal(everyone('172.16.5.4', '255.255.252.0'), '172.16.7.255');
  const k = dgram.createSocket('udp4'); await new Promise<void>(ok => k.bind(0, '127.0.0.1', ok));
  try { const got = new Promise<Buffer>(ok => k.once('message', ok)); await wake('00005e005301', k.address().port, [{ from: '127.0.0.1', to: ['127.0.0.1'] }]); const d = await got; assert.equal(d.toString('hex'), 'ff'.repeat(6) + '00005e005301'.repeat(16)); } finally { k.close(); }
});
test('a password is never told, and stays when the rest changes', () => {
  const was = valuesFor(spec.settings, { signs: [row('a', 'Door', 'x', 'secret'), row('b', 'Hall', 'y', 'other')] }), told = passwords(spec.settings, was, () => KEPT);
  assert.ok(!JSON.stringify(told).includes('secret'));
  const now = valuesFor(spec.settings, { ...told, level: 99, more: 1, signs: [{ ...told.signs[1], name: 'Lobby' }, row('c', 'New', 'z', KEPT)] }, was);
  assert.deepEqual(now, { signs: [row('b', 'Lobby', 'y', 'other'), row('c', 'New', 'z', '')], level: 5 });
});
test('what a plugin does is kept in a macro in a way every version can save', () => {
  const a = pluginAction('sign', 'show', { which: 'a', text: 'Hi' });
  // The original app keeps only the parts it knows.
  const { host, port, text } = a.sendTCP; assert.deepEqual(asPlugin({ sendTCP: { host, port, text } }), { plugin: 'sign', action: 'show', values: { which: 'a', text: 'Hi' } });
  assert.equal(asPlugin({ sendTCP: { host: '10.0.0.1', port: 1, text } }), undefined); assert.equal(asPlugin({ next: {} }), undefined);
  assert.match(pluginWords(a)!, /isn't on this computer/);
  const values = { signs: [row('a', 'Door', 'x'), row('b', '', 'y')] }; usePlugins([{ ...spec, values } as unknown as PluginInfo]);
  assert.equal(pluginWords(a), 'Sign: Show (Door, Hi)'); assert.deepEqual(choices(spec.actions[0].fields[0], spec.settings, values).map(x => x.title), ['Every sign', 'Door', 'y']); usePlugins([]);
});

test('lighting from before it was a plugin is the plugin\'s, and stays as it was kept', () => {
  const light = (text: string, x = {}) => ({ sendTCP: { host: '', port: 2323, device: 'onyx', text, ...x } });
  for (const [text, action, values] of [['GQL 5', 'go', { cuelist: 5 }], ['GTQ 14,4.1', 'goto', { cuelist: 14, cue: 4.1 }], ['RQL 2', 'release', { cuelist: 2 }], ['RAQLDF', 'releaseDimmer', {}], ['QLActive', 'command', { text: 'QLActive' }], ['GQL 5,6', 'command', { text: 'GQL 5,6' }]] as const) {
    assert.deepEqual(asPlugin(light(text)), { plugin: 'onyx', action, values }); assert.deepEqual(pluginAction('onyx', action, values), light(text));
  }
  for (let n = 0; n < 256; n++) { const x = asPlugin(light(`SQL 1,${n}`))!; assert.deepEqual(pluginAction('onyx', x.action, x.values), light(`SQL 1,${n}`)); }
  // The original app drops the word for what it is. Anything else that is sent stays what it is.
  assert.equal(asPlugin({ sendTCP: { host: '', port: 2323, text: 'GQL 5' } })?.action, 'go');
  for (const v of [{ host: '', port: 2323, text: 'hello' }, { host: '10.0.0.1', port: 2323, text: 'GQL 5' }, { host: '', port: 9000, text: 'GQL 5' }]) assert.equal(asPlugin({ sendTCP: v }), undefined);
  assert.match(pluginWords(light('GQL 5'))!, /^onyx: go .*isn't on this computer/);
});

test('packets go both ways with the one computer asked for', async () => {
  const k = dgram.createSocket('udp4'), other = dgram.createSocket('udp4'); await new Promise<void>(ok => k.bind(0, '127.0.0.1', ok)); const port = k.address().port;
  k.on('message', (b, from) => { other.send('stranger', from.port, from.address, () => k.send(Buffer.concat([b, Buffer.from([1])]), from.port, from.address)); });
  const heard: [number, number[] | undefined][] = [], lines = new Lines(h => (h === '127.0.0.1' ? 'typed' : undefined), (m: any) => heard.push([m.data ?? m.closed, m.bytes && [...m.bytes]]));
  try {
    await assert.rejects(lines.talk(1, '127.0.0.2', port), /may not connect/); await lines.talk(1, '127.0.0.1', port); await lines.send(1, new Uint8Array([7])); await lines.send(1, new Uint8Array([8]));
    for (let i = 0; i < 50 && heard.length < 2; i++) await new Promise(r => setTimeout(r, 20)); assert.deepEqual(heard, [[1, [7, 1]], [1, [8, 1]]]);
    lines.close(1); await assert.rejects(async () => lines.send(1, new Uint8Array([9])), /closed/);
  } finally { lines.stop(); k.close(); other.close(); }
});

/** A plugin's own side joined to the app's side of the network, as they are in the app. */
function joined(hosts: string[]) {
  let to: (m: any) => void = () => {}; const done: unknown[] = [], lines = new Lines(h => (hosts.includes(h) ? 'typed' : h === 'localhost' ? 'named' : undefined), m => to(m));
  const app: Record<string, (...a: any[]) => unknown> = { open: (a, b, c, d) => lines.open(a, b, c, d), send: (a, b) => lines.send(a, b), close: a => lines.close(a), http: a => lines.http(a), done: (_, e) => void done.push(e) };
  const { stagehand, begin } = makeStagehand({ on: f => { to = f; }, call: async (name, ...a) => app[name]?.(...a) });
  begin({ settings: {} }); return { stagehand, lines, done, say: (m: object) => to(m) };
}
const listen = async (s: net.Server) => { await new Promise<void>(ok => s.listen(0, '127.0.0.1', ok)); return (s.address() as net.AddressInfo).port; };
test('a connection is read in pieces, and fails in words', async () => {
  const server = net.createServer(k => { k.on('error', () => {}); k.write('Na'); setTimeout(() => k.write('me> and mo'), 20); k.on('data', d => { k.write(`re\r${d}\r`); k.end(); }); }), port = await listen(server);
  const { stagehand, lines } = joined(['127.0.0.1']), c = await stagehand.connect({ host: '127.0.0.1', port });
  try {
    assert.equal(await c.read({ until: 'Name> ' }), ''); await assert.rejects(c.read({ until: '\r', timeout: 50 }), /didn't answer in time/);
    await c.send('on'); assert.equal(await c.read({ until: '\r' }), 'and more'); assert.equal(await c.read({ until: '\r' }), 'on'); await assert.rejects(c.read(), /closed/);
    await assert.rejects(stagehand.connect({ host: '10.9.9.9', port }), /may not connect to 10\.9\.9\.9/); await assert.rejects(stagehand.connect({ host: 'localhost', port }), /leads to this network/);
    await new Promise(ok => server.close(ok)); await assert.rejects(stagehand.connect({ host: '127.0.0.1', port }), /refused/);
  } finally { lines.stop(); server.close(); }
});
test('a web request goes where it may and nowhere else, redirects included', async () => {
  const server = http.createServer((q, r) => { if (q.url === '/away') { r.writeHead(302, { location: 'http://10.9.9.9/' }); return r.end(); } let b = ''; q.on('data', d => (b += d)); q.on('end', () => r.end(`${q.method} ${q.headers.host === 'evil' ? 'bad' : 'ok'} ${b}`)); });
  const at = `http://127.0.0.1:${await listen(server)}`, { stagehand } = joined(['127.0.0.1']);
  try {
    assert.equal((await stagehand.http({ url: at, method: 'post', body: 'x', headers: { Host: 'evil' } })).text, 'POST ok x'); assert.equal((await stagehand.http({ url: `${at}/away` })).status, 302);
    await assert.rejects(stagehand.http({ url: 'http://10.9.9.9/' }), /may not connect/); await assert.rejects(stagehand.http({ url: 'file:///etc/passwd' }), /isn't a web address/);
  } finally { server.close(); }
});
test('what an action throws comes back in its words', async () => {
  const { stagehand, done, say } = joined([]); stagehand.action('a', async v => { if (v.bad) throw new Error('the sign is off'); });
  say({ work: 1, kind: 'action', id: 'a', value: {} }); say({ work: 2, kind: 'action', id: 'a', value: { bad: true } }); say({ work: 3, kind: 'action', id: 'b' });
  await new Promise(r => setTimeout(r, 20)); assert.deepEqual(new Set(done), new Set([undefined, 'the sign is off', 'it has nothing for "b" yet']));
});
