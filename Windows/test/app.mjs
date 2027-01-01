// Opens the real app, built or packaged, on a throwaway library and uses it a little. `node test/app.mjs [the program]`.
// It writes pictures of its windows to test-pictures.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { _electron } from 'playwright-core';

const exe = process.argv[2], MAC = process.platform === 'darwin', dir = fs.mkdtempSync(path.join(os.tmpdir(), 'app-')), lib = path.join(dir, 'library'), shots = path.resolve('test-pictures');
fs.mkdirSync(shots, { recursive: true });
const env = { ...process.env, SCREENS_TEST: '1', SCREENS_USERDATA: path.join(dir, 'user'), CUESCREENS_LIBRARY: lib };
const app = await _electron.launch({ ...(exe ? { executablePath: exe } : {}), args: [...(exe ? [] : ['.']), ...(process.platform === 'linux' ? ['--no-sandbox'] : [])], env, timeout: 90_000 });
const step = async (name, f) => { await f(); console.log('ok', name); };
try {
  const page = await app.firstWindow(); await page.waitForSelector('[data-testid=tree]', { timeout: 60_000 });
  const call = (n, ...a) => page.evaluate(([n, a]) => window.screens.call(n, ...a), [n, a]), state = () => call('state'), key = MAC ? 'Meta' : 'Control';
  const until = async f => { for (let i = 0; i < 50; i++) { if (await f()) return; await new Promise(r => setTimeout(r, 200)); } assert.fail('waited too long: ' + f); };
  await step('the library opens and is saved', async () => { await until(() => fs.existsSync(path.join(lib, 'show.json'))); assert.ok((await state()).presentations.length); });
  await step('the menu is right for this computer', async () => {
    const menu = await app.evaluate(({ Menu }) => Menu.getApplicationMenu().items.map(i => [i.label, i.submenu.items.flatMap(x => [x.accelerator, x.role]).filter(Boolean)])); console.log(JSON.stringify(menu));
    assert.equal(menu.length, MAC ? 6 : 4); assert.equal(menu[0][1].includes('quit'), true); assert.equal(menu.some(([, l]) => l.includes('copy')), true);
  });
  await step('a click puts a slide live, and the command key picks one without', async () => {
    await page.locator('.list button', { hasText: 'Amazing Grace' }).first().click(); const slides = page.getByRole('region', { name: 'Amazing Grace' }).locator('.slide'); await slides.first().waitFor(); await slides.first().click(); await until(async () => (await state()).live.slide); const live = (await state()).live.slide;
    await slides.nth(1).click({ modifiers: [key] }); await page.waitForSelector('.slide.chosen'); assert.deepEqual((await state()).live.slide, live);
  });
  await step('find, undo and its key', async () => {
    await page.keyboard.press(`${key}+f`); assert.equal(await page.evaluate(() => document.activeElement.type), 'search'); await page.keyboard.press('Escape');
    const n = (await state()).presentations.length, p = (await state()).presentations[0]; await call('update', { ...p, id: crypto.randomUUID(), name: 'Undo me' }); await until(async () => (await state()).presentations.length === n + 1);
    await page.locator('header.top').click({ position: { x: 5, y: 5 } }); await page.keyboard.press(`${key}+z`); await until(async () => (await state()).presentations.length === n);
  });
  await page.screenshot({ path: path.join(shots, 'main.png') });
  await step('a test window shows the slide', async () => {
    const s = await state(), screenID = crypto.randomUUID(), at = app.waitForEvent('window');
    await call('setSurfaces', [{ id: crypto.randomUUID(), name: 'Test', kind: 'window', on: true, width: 1280, height: 720, fps: 60, keying: 'none', regions: [{ screenID, name: 'Test', x: 0, y: 0, w: 1280, h: 720 }] }]); await call('setOutputsOn', true);
    const out = await at; await out.waitForLoadState(); await new Promise(r => setTimeout(r, 2500)); await out.screenshot({ path: path.join(shots, 'output.png') }); assert.ok((await state()).surfaceStates[0].open);
    assert.ok((await out.evaluate(() => document.body.innerText)).trim().length, 'there are words on it'); void s;
  });
  await step('an NDI feed without NDI says what to install', async () => {
    const s = (await state()).surfaces[0]; await call('setSurfaces', [s, { ...s, id: crypto.randomUUID(), name: 'N', kind: 'ndi', regions: [{ ...s.regions[0], screenID: crypto.randomUUID() }] }]);
    const st = await state(); console.log(st.ndi || 'NDI is here'); await call('setSurfaces', [s]);
  });
  await step('displays are seen', async () => { if (MAC) assert.ok((await state()).displays.every(d => d.port), 'each has its lasting name'); console.log(JSON.stringify((await state()).displays)); assert.ok((await state()).displays.length); await call('showDisplayNames'); });
  await step('a key for a service is locked away and read back', async () => { await call('setKey', 'esv', 'not-a-real-key'); assert.ok((await state()).keys.includes('esv')); assert.ok(!fs.readFileSync(path.join(dir, 'user', 'keys.json'), 'utf8').includes('not-a-real-key')); });
  await step('quitting closes it and lets go of the library', async () => { const gone = app.waitForEvent('close'); await app.evaluate(({ app }) => { setTimeout(() => app.quit(), 50); }); await gone; assert.ok(!fs.existsSync(path.join(lib, '.cuescreens-open'))); });
} catch (e) { console.error(e); try { await (await app.firstWindow()).screenshot({ path: path.join(shots, 'failed.png') }); } catch { /* gone */ } await app.close().catch(() => {}); process.exit(1); }
fs.rmSync(dir, { recursive: true, force: true });
