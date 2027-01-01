import assert from 'node:assert/strict';
import { test } from 'node:test';
import plugin from './main.js';

test('it presses a button where it is, and says what is wrong in words', async () => {
  const sent = [], does = {}, buttons = {}; let status = 200, down = false, panel;
  const settings = { host: 'http://192.0.2.10:8000/', port: 8000, buttons: [{ id: 'a', name: 'Key on', place: '1/0/3', ask: true }, { id: 'b', name: 'Odd', place: '3', ask: false }] };
  plugin({ settings, http: async q => { if (down) throw new Error('refused'); sent.push([q.method, q.url, q.body]); return { status }; }, panel: p => { panel = p; }, log() {}, onSettings() {}, action: (id, f) => { does[id] = f; }, button: (id, f) => { buttons[id] = f; } });
  await new Promise(r => setTimeout(r)); assert.equal(panel[0].light, 'green'); assert.match(panel[1].buttons[0].confirm, /Key on/); sent.length = 0;
  await does.press({ button: 'a' }); await does.variable({ name: '$(custom:my name)', value: 'Hi & bye' });
  assert.deepEqual(sent, [['POST', 'http://192.0.2.10:8000/api/location/1/0/3/press', undefined], ['POST', 'http://192.0.2.10:8000/api/custom-variable/my%20name/value', 'Hi & bye']]);
  await assert.rejects(buttons.press('b'), /like 1\/0\/3/); await assert.rejects(does.press({ button: 'gone' }), /deleted/);
  status = 204; await assert.rejects(does.press({ button: 'a' }), /no button at 1\/0\/3/);
  status = 404; await assert.rejects(does.variable({ name: 'x', value: '' }), /no custom variable called "x"/);
  down = true; await assert.rejects(does.press({ button: 'a' }), /didn't answer/); assert.equal(panel[0].light, 'red');
});
