// The real app in a room and the web page on a server, with one shared folder between them: the outputs are changed in
// the page and the app takes them. `node build.mjs && npm run web`, then `node test/web-outputs.mjs`. CHROME as in web-window.mjs.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { _electron, chromium } from 'playwright-core';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'outputs-')), lib = path.join(dir, 'library'), hub = path.join(dir, 'rooms', 'Blue Hall', 'Stagehand sync'), port = 57147, shots = path.resolve('test-pictures'); fs.mkdirSync(path.dirname(hub), { recursive: true }); fs.mkdirSync(shots, { recursive: true });
const until = async (f, what, n = 150) => { for (let i = 0; i < n; i++) { if (await f()) return; await new Promise(r => setTimeout(r, 100)); } assert.fail('waited too long: ' + what); }, step = async (name, f) => { await f(); console.log('ok', name); };
const { CUESCREENS_LIBRARY: _, ...rest } = process.env, app = await _electron.launch({ args: ['.', ...(process.platform === 'linux' ? ['--no-sandbox'] : [])], env: { ...rest, SCREENS_TEST: '1', SCREENS_USERDATA: path.join(dir, 'user'), CUESCREENS_LIBRARY: lib }, timeout: 90_000 });
let log = '', server, browser, page, failed = 0; const errors = [];
try {
  const pc = await app.firstWindow(); app.context().setDefaultTimeout(8000); await pc.waitForSelector('[data-testid=tree]', { timeout: 60_000 }); const call = (n, ...a) => pc.evaluate(([n, a]) => window.screens.call(n, ...a), [n, a]), state = () => call('state');
  const screenID = crypto.randomUUID(); await call('setSurfaces', [{ id: crypto.randomUUID(), name: 'Front', kind: 'window', on: true, width: 1280, height: 720, fps: 60, keying: 'none', regions: [{ screenID, name: 'Front', x: 0, y: 0, w: 1280, h: 720 }] }]); await call('setOutputsOn', false);
  await call('setPrefs', { sync: { folder: hub, auto: true, library: lib } }); await call('syncNow');
  server = spawn(process.execPath, ['dist-web/server.cjs'], { env: { ...process.env, STAGEHAND_ROOMS: path.join(dir, 'rooms'), STAGEHAND_DATA: path.join(dir, 'data'), STAGEHAND_PORT: String(port) } }); for (const o of [server.stdout, server.stderr]) o.on('data', d => { log += d; }); await until(() => /on port/.test(log), 'the server');
  browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--no-sandbox'] }); const c = await browser.newContext({ viewport: { width: 390, height: 780 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true }); c.setDefaultTimeout(8000); page = await c.newPage(); page.on('pageerror', e => errors.push(String(e))); page.on('dialog', d => void d.accept());
  const press = name => page.getByRole('button', { name, exact: true }).click(), box = () => page.locator('dialog').last();
  await step('a room whose computer has not allowed it says how', async () => {
    await page.goto(`http://127.0.0.1:${port}/`); await page.getByLabel('Code').fill(/set it up: (\w+)/.exec(log)[1]); await page.getByLabel('Name').fill('Ann'); await page.getByLabel(/^Password/).fill('long enough'); await press('Set up'); await page.getByRole('button', { name: /Blue Hall/ }).click(); await press('Edit everything');
    await press('Outputs'); await box().getByText('No computer in this room lets', { exact: false }).waitFor(); await page.screenshot({ path: path.join(shots, 'outputs-none.png') });
  });
  await step('once allowed, its outputs are there', async () => { await pc.evaluate(() => 0); await pc.getByRole('button', { name: 'Settings', exact: true }).click(); await pc.getByRole('button', { name: /Sync$/ }).first().click(); await pc.getByLabel(/Let the web page change/).click({ force: true }); await pc.screenshot({ path: path.join(shots, 'outputs-setting.png') }); await page.getByLabel('Output name').waitFor({ timeout: 15000 }); assert.equal(await page.getByLabel('Output name').inputValue(), 'Front'); await page.screenshot({ path: path.join(shots, 'outputs-phone.png') }); });
  await step('a change is sent, and the computer takes it', async () => {
    await page.getByLabel('Output name').fill('Wall'); await page.getByLabel('Output name').blur(); await press('Split it ▾'); await page.getByRole('menuitem', { name: /Left and right/ }).click(); await page.getByLabel(/Right shows$/).selectOption('stage'); await page.screenshot({ path: path.join(shots, 'outputs-draft.png') }); assert.equal((await state()).surfaces[0].name, 'Front');
    await press('Send to the computer'); await until(async () => (await state()).surfaces[0].name === 'Wall', 'the app'); const s = await state(), l = s.surfaces[0].regions; assert.equal(l.length, 2); assert.equal(s.show.screens.find(x => x.id === l[1].screenID).role, 'stage'); assert.equal(s.surfaces.length, 1); await box().getByText('The computer took the change Ann sent', { exact: false }).waitFor(); await page.screenshot({ path: path.join(shots, 'outputs-taken.png') });
  });
  await step('while something is showing it waits, and can be taken back', async () => {
    await call('setOutputsOn', true); const s = await state(), p = s.presentations.find(x => x.name === 'Amazing Grace'); await pc.keyboard.press('Escape'); await pc.locator('.list button', { hasText: 'Amazing Grace' }).first().click({ force: true }); await pc.getByRole('region', { name: 'Amazing Grace' }).locator('.slide').first().click({ force: true }); await until(async () => (await state()).live.slide, 'the slide'); void p;
    await page.getByLabel('Output name').fill('Later'); await page.getByLabel('Output name').blur(); await press('Send to the computer'); await box().getByText('Waiting for the computer', { exact: false }).waitFor(); await new Promise(r => setTimeout(r, 7000)); assert.equal((await state()).surfaces[0].name, 'Wall'); await page.screenshot({ path: path.join(shots, 'outputs-waiting.png') });
    await page.getByRole('button', { name: /Corners and color/ }).click(); await page.locator('.adjust').scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(shots, 'outputs-corners.png') }); await press('Take it back'); await until(async () => (await page.getByLabel('Output name').inputValue()) === 'Wall', 'the page'); assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'nothing runs off the side');
  });
  assert.deepEqual(errors, []);
} catch (e) { failed = 1; console.error(e, log.slice(-2000), errors); await page?.screenshot({ path: path.join(shots, 'outputs-failed.png') }).catch(() => {}); await (await app.firstWindow()).screenshot({ path: path.join(shots, 'outputs-failed-pc.png') }).catch(() => {}); }
await browser?.close(); server?.kill(); await app.close().catch(() => {}); fs.rmSync(dir, { recursive: true, force: true }); process.exit(failed);
