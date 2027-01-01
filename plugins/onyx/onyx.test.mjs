import assert from 'node:assert/strict';
import { test } from 'node:test';
import plugin, { cuelists } from './main.js';

test('it runs cuelists on one line, and learns their names', async () => {
  const sent = [], does = {}, buttons = {}, offered = {}; let data, closed, lines = 0, up = true, panel;
  const connect = async () => {
    if (!up) throw new Error('refused'); lines++;
    return { onData: f => { data = f; f('200 Welcome to Onyx\r\n'); }, onClose: f => { closed = f; }, close() {}, send: async w => { sent.push(w); setTimeout(() => data(w.startsWith('QLList') ? '00001 - Walk in\r\n00012 - Songs - slow\r\n.\r\n' : w.includes(' 99') ? 'Cuelist not found\r\n.\r\n' : '200 Ok\r\n.\r\n')); } };
  };
  plugin({ settings: { host: '192.0.2.10', port: 2323 }, connect, panel: p => { panel = p; }, offer: (l, c) => { offered[l] = c; }, log() {}, onSettings() {}, action: (id, f) => { does[id] = f; }, button: (id, f) => { buttons[id] = f; } });
  await new Promise(r => setTimeout(r, 30)); assert.deepEqual(offered.cuelists.map(x => x.title), ['1  Walk in', '12  Songs - slow']); assert.equal(panel[2].title, '12  Songs - slow'); sent.length = 0;
  await Promise.all([does.go({ cuelist: 12 }), does.goto({ cuelist: 14, cue: 4.1 }), does.level({ cuelist: 3, level: 100 }), does.releaseAll({}), does.command({ text: 'GQL 5\r\nRAQL' })]);
  assert.deepEqual(sent, ['GQL 12\r\n', 'GTQ 14,4.1\r\n', 'SQL 3,255\r\n', 'RAQL\r\n', 'GQL 5 RAQL\r\n']); assert.equal(lines, 1);
  await assert.rejects(does.go({ cuelist: 99 }), /didn't know "GQL 99"/);
  closed(); await buttons.release('12'); assert.equal(lines, 2);
  closed(); up = false; await assert.rejects(does.go({ cuelist: 1 }), /couldn't be reached at 192.0.2.10/); assert.equal(panel[0].light, 'red');
  assert.deepEqual(cuelists('00001 - Unknown command\r\n.'), []);
});
