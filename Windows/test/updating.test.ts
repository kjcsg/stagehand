import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { assetFor, fileFor, newsOnly } from '../src/core/updating.ts';
import { replace } from '../src/main/swap.ts';

test('the file for this computer is found, and only with a fingerprint and from the right place', () => {
  assert.equal(fileFor('installer', '1.2.0', 'win32', 'x64'), 'Stagehand-Setup-1.2.0.exe'); assert.equal(fileFor('folder', '1.2.0', 'win32', 'x64'), 'Stagehand-1.2.0-windows.zip'); assert.equal(fileFor('mac', '1.2.0', 'darwin', 'arm64'), 'Stagehand-1.2.0-mac-arm64.dmg');
  const from = 'https://github.com/a/b/releases/download/', a = { name: 'x.zip', size: 5, digest: `sha256:${'a'.repeat(64)}`, browser_download_url: `${from}v1/x.zip` };
  assert.equal(assetFor([a], 'x.zip', from)?.sha256, 'a'.repeat(64));
  assert.equal(assetFor([a], 'y.zip', from), undefined); assert.equal(assetFor([{ ...a, digest: undefined }], 'x.zip', from), undefined); assert.equal(assetFor([{ ...a, browser_download_url: 'https://elsewhere.example/x.zip' }], 'x.zip', from), undefined);
  assert.equal(newsOnly('- One\r\n- Two\n\n## Which file\n| a |'), '- One\n- Two');
});
test('a new version takes the place of the old, and the old comes back if it cannot', async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'swap-')), put = (f: string, t: string) => { fs.mkdirSync(path.dirname(path.join(d, f)), { recursive: true }); fs.writeFileSync(path.join(d, f), t); }, read = (f: string) => fs.readFileSync(path.join(d, f), 'utf8');
  put('at/app', 'old'); put('at/res/a', 'old'); put('at/res/gone', 'old'); put('at/mine', 'mine'); put('new/app', 'new'); put('new/res/a', 'new'); put('new/more', 'new');
  await replace(path.join(d, 'new'), path.join(d, 'at'), false);
  assert.deepEqual([read('at/app'), read('at/res/a'), read('at/mine'), read('at/more')], ['new', 'new', 'mine', 'new']); assert.deepEqual(fs.readdirSync(path.join(d, 'at')).sort(), ['app', 'mine', 'more', 'res']); assert.ok(!fs.existsSync(path.join(d, 'at/res/gone')));
  put('One.app/a', 'old'); put('two/One.app/b', 'new'); await replace(path.join(d, 'two/One.app'), path.join(d, 'One.app'), true);
  assert.deepEqual(fs.readdirSync(path.join(d, 'One.app')), ['b']); assert.ok(!fs.readdirSync(d).some(n => n.startsWith('.One')));
  // Something goes wrong halfway: every file is as it was.
  put('next/app', 'newer'); put('next/res/a', 'newer'); const real = fs.renameSync;
  const quick = globalThis.setTimeout; globalThis.setTimeout = ((f: () => void) => quick(f, 0)) as typeof setTimeout;
  try { let left = 61; fs.renameSync = ((a, b) => { if (String(a).includes(`-new${path.sep}res`) && left-- > 0) throw new Error('no room'); return real(a, b); }) as typeof fs.renameSync; await assert.rejects(replace(path.join(d, 'next'), path.join(d, 'at'), false), /no room/); } finally { fs.renameSync = real; globalThis.setTimeout = quick; }
  assert.deepEqual([read('at/app'), read('at/res/a'), read('at/mine')], ['new', 'new', 'mine']); assert.deepEqual(fs.readdirSync(path.join(d, 'at')).sort(), ['app', 'mine', 'more', 'res']);
  fs.rmSync(d, { recursive: true, force: true });
});
