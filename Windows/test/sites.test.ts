import assert from 'node:assert/strict';
import { test } from 'node:test';
import { unusable } from '../src/core/sites.ts';
import { newer } from '../src/core/version.ts';

test('only downloads that can become songs are taken', () => {
  for (const f of ['Holy Holy Holy.txt', 'a.PRO', 'b.probundle', 'c.zip', 'd.cho']) assert.equal(unusable(f), undefined);
  assert.match(unusable('Chart.PDF')!, /PDF/); assert.match(unusable('setup.exe')!, /setup\.exe/); assert.ok(unusable('noending'));
});
test('0.10 comes after 0.9', () => { assert.ok(newer('v0.10.0', '0.9.1')); assert.ok(!newer('v0.9.1', '0.10.0')); });
