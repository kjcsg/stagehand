import assert from 'node:assert/strict';
import { test } from 'node:test';
import plugin from './main.js';

test('it sends when another song goes live, and not for what was up already', async () => {
  const sent = [], does = {}; let live, status = 200;
  plugin({ settings: { url: '192.0.2.10:1880/x', when: 'song', words: false }, http: async q => { sent.push([q.url, JSON.parse(q.body)]); return { status }; }, panel() {}, onSettings() {}, onLive: f => { live = f; }, action: (id, f) => { does[id] = f; }, button() {} });
  const at = (presentationID, slideNumber) => live({ presentationID, presentation: presentationID, slideNumber, slideCount: 4, group: 'Verse 1', current: 'Words' });
  await at('A', 1); await at('A', 2); assert.equal(sent.length, 0);
  await at('B', 1); assert.deepEqual(sent, [['http://192.0.2.10:1880/x', { presentation: 'B', slide: 1, of: 4, group: 'Verse 1' }]]);
  status = 500; await assert.rejects(async () => does.send({ text: 'hello' }), /answered 500/);
});
