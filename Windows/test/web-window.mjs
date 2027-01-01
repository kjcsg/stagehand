// Uses Stagehand's own window in a browser, on a throwaway room: a tablet, then a phone. `npm run web`, then
// `node test/web-window.mjs`. CHROME is the browser to use, when it isn't one Playwright finds.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { Store } from '../src/main/store.ts';
import { round } from '../src/main/syncwork.ts';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'window-')), port = 57148, url = `http://127.0.0.1:${port}/`, hub = path.join(dir, 'rooms', 'Blue Hall', 'Stagehand sync');
fs.mkdirSync(path.dirname(hub), { recursive: true }); { const s = new Store(path.join(dir, 'pc')); assert.ok('done' in round({ hub, host: 'pc', base: path.join(dir, 'none'), root: s.root, mediaDir: s.mediaDir, mine: { show: s.show, presentations: s.presentations } })); s.close(); }
const start = () => { const p = spawn(process.execPath, ['dist-web/server.cjs'], { env: { ...process.env, STAGEHAND_ROOMS: path.join(dir, 'rooms'), STAGEHAND_DATA: path.join(dir, 'data'), STAGEHAND_PORT: String(port) } }); for (const o of [p.stdout, p.stderr]) o.on('data', d => { log += d; }); return p; };
let log = '', server = start(), failed = 0, page;
const until = async (f, what) => { for (let i = 0; i < 100; i++) { if (await f()) return; await new Promise(r => setTimeout(r, 100)); } assert.fail('waited too long: ' + what); }, step = async (name, f) => { if (process.env.ONLY && !name.includes(process.env.ONLY) && name !== 'it opens') return; try { await f(); console.log('ok', name); } catch (e) { failed = 1; console.error('NOT OK', name, e); await page?.screenshot({ path: path.join(shots, `window-failed-${name.replace(/\W+/g, '-')}.png`) }).catch(() => {}); if (name === 'it opens') throw e; await page.reload(); await page.getByTestId('tree').waitFor(); } };
const shots = path.resolve('test-pictures'); fs.mkdirSync(shots, { recursive: true }); const shot = (n, p = page) => p.screenshot({ path: path.join(shots, `window-${n}.png`) });
const show = () => JSON.parse(fs.readFileSync(path.join(hub, 'show.json'), 'utf8')), songs = () => fs.readdirSync(path.join(hub, 'Presentations')).map(f => JSON.parse(fs.readFileSync(path.join(hub, 'Presentations', f), 'utf8')));
const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--no-sandbox'] }), errors = [];
const watch = p => { p.on('pageerror', e => errors.push(String(e))); p.on('console', m => { if (m.type() === 'error' && !/ERR_CONNECTION|ERR_INCOMPLETE|ERR_EMPTY/.test(m.text())) errors.push(m.text()); }); return p; };
try {
  await until(() => /on port/.test(log), 'the server'); const tablet = await browser.newContext({ viewport: { width: 1180, height: 820 }, hasTouch: true, isMobile: true }); page = watch(await tablet.newPage()); tablet.setDefaultTimeout(6000);
  const press = (name, p = page) => p.getByRole('button', { name, exact: true }).click(); let room;
  await step('it opens', async () => {
    await page.goto(url); await page.getByLabel('Code').fill(/set it up: (\w+)/.exec(log)[1]); await page.getByLabel('Name').fill('Ann'); await page.getByLabel(/^Password/).fill('long enough'); await press('Set up');
    await page.getByRole('button', { name: /Blue Hall/ }).click(); await page.getByTestId('tree').waitFor(); room = page.url(); await page.getByTestId('service').getByRole('button', { name: 'Amazing Grace' }).click(); await page.getByTestId('middle').getByText(/Amazing grace/i).first().waitFor(); await shot('tablet');
  });
  /** A finger that is held until it takes hold, and then moved. */
  const finger = async (p, from, to) => {
    const cdp = await p.context().newCDPSession(p), put = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: x === undefined ? [] : [{ x, y }] }), c = b => [b.x + Math.min(60, b.width / 2), b.y + b.height / 2], [x, y] = c(await from.boundingBox());
    await put('touchStart', x, y); await new Promise(r => setTimeout(r, 520)); if (to) { const [v, w] = c(await to.boundingBox()); for (let i = 1; i <= 8; i++) await put('touchMove', x + (v - x) * i / 8, y + (w - y) * i / 8); } await put('touchEnd'); await cdp.detach();
  };
  const order = (p = page) => p.getByTestId('service').locator('li').evaluateAll(l => l.map(x => x.querySelector('input')?.value ?? x.textContent)), dialog = (p = page) => p.locator('dialog').last();
  await step('a theme is changed and reaches the shared folder', async () => {
    await press('Themes'); const box = await dialog().locator('[data-hit]').first().boundingBox(), was = show().themes[0]; await dialog().getByLabel('Name').fill('Big words'); await dialog().getByLabel('Size', { exact: true }).fill('120');
    await page.mouse.move(box.x + 100, box.y + 90); await page.mouse.down(); await page.mouse.move(box.x + 100, box.y + 60, { steps: 4 }); await page.mouse.up(); await shot('themes'); await press('Save', dialog());
    await until(() => show().themes[0].name === 'Big words', 'the theme'); const now = show().themes[0]; assert.equal(now.text.size, 120); assert.ok(now.textBox.y < was.textBox.y, 'moved up');
  });
  await step('words on a slide', async () => {
    await page.getByRole('region', { name: 'Amazing Grace' }).getByRole('button', { name: 'Edit slides' }).click(); await dialog().locator('[data-hit]').first().click(); const words = dialog().locator('.props textarea, .props [contenteditable="true"]').first(); await words.fill('New words'); await shot('slide'); await press('Save', dialog());
    await until(() => songs().some(p => JSON.stringify(p).includes('New words')), 'the words'); await page.getByTestId('middle').getByText('New words').first().waitFor();
    await press('Undo'); await until(() => !songs().some(p => JSON.stringify(p).includes('New words')), 'undoing');
  });
  await step('a stage layout', async () => { await press('Stage'); await dialog().getByLabel('Name').fill('Band'); await press('Add ▾', dialog()); await shot('stage-menu'); await page.getByRole('menuitem', { name: 'Presentation name' }).click(); await shot('stage'); await press('Save', dialog()); await until(() => show().stageLayouts.some(l => l.name === 'Band'), 'the layout'); });
  await step('a picture is sent and shown', async () => {
    const file = path.join(dir, 'Sunrise photo.png'); fs.copyFileSync('assets/icon.png', file); const ask = page.waitForEvent('filechooser'); await press('Add…'); await (await ask).setFiles(file);
    await page.locator('.media-item img').first().waitFor(); await until(() => show().media.some(m => /Sunrise photo\.png$/.test(m.path)), 'the list'); assert.ok(fs.readFileSync(path.join(hub, 'Media', 'Sunrise photo.png')).equals(fs.readFileSync(file)));
    const again = page.waitForEvent('filechooser'); await press('Add…'); await (await again).setFiles(file); await new Promise(r => setTimeout(r, 800)); assert.deepEqual(fs.readdirSync(path.join(hub, 'Media')), ['Sunrise photo.png']); assert.equal(show().media.length, 1);
    await page.locator('.media-item').first().click(); await page.getByTestId('monitor').locator('img').first().waitFor(); await shot('preview');
  });
  await step('a finger opens menus and drags', async () => {
    const at = t => page.getByTestId('service').getByText(t, { exact: true }); await finger(page, at('Sermon')); await page.locator('.menu').getByText('Take out of the service').waitFor(); await shot('menu'); await page.keyboard.press('Escape'); await page.mouse.click(740, 30);
    const was = await order(); await finger(page, at('Welcome'), at('Amazing Grace')); const n = was.filter(x => x !== 'Welcome'); n.splice(n.indexOf('Amazing Grace'), 0, 'Welcome'); await until(async () => JSON.stringify(await order()) === JSON.stringify(n), 'the move'); await until(() => show().playlists[0].items.length === n.length && show().playlists[0].items[3].kind.presentation, 'saving it');
  });
  await step('a phone', async () => {
    const phone = await browser.newContext({ viewport: { width: 390, height: 780 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, storageState: await tablet.storageState() }); phone.setDefaultTimeout(6000); const p = watch(await phone.newPage()); await p.goto(url); await p.getByRole('button', { name: /Blue Hall/ }).click(); await press('Edit everything', p); await p.getByTestId('tree').waitFor(); await shot('phone', p);
    await p.getByTestId('service').getByRole('button', { name: 'Amazing Grace' }).click(); await p.getByTestId('middle').getByText(/how sweet/).first().waitFor(); await shot('phone-slides', p); await press('More', p); await shot('phone-more', p);
    await press('Themes', p); await shot('phone-theme', p); await p.getByRole('button', { name: 'Close' }).last().click(); await press('Stage', p); await shot('phone-stage', p); await p.getByRole('button', { name: 'Close' }).last().click(); await press('Settings', p); await shot('phone-settings', p); await press('Done', p);
    await press('Slides', p); await p.getByRole('region', { name: 'Amazing Grace' }).getByRole('button', { name: 'Edit slides' }).click(); await shot('phone-slide', p); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'nothing runs off the side'); await p.getByRole('button', { name: 'Close' }).last().click();
    // What one does, the other sees.
    await press('Library', p); await p.getByLabel('Service name').fill('Seen by both'); await p.getByLabel('Service name').blur(); await page.getByTestId('tree').getByText('Seen by both').waitFor(); await phone.close();
  });
  await step('a server that starts again', async () => {
    server.kill(); await new Promise(r => server.once('exit', r)); await page.getByLabel('Service name').fill('Typed meanwhile'); await page.getByLabel('Service name').blur(); await page.getByText('Not connected to the server', { exact: false }).waitFor(); await shot('away'); server = start();
    await page.getByText('The server started again', { exact: false }).waitFor({ timeout: 15000 }); await until(async () => (await page.getByLabel('Service name').inputValue()) !== 'Typed meanwhile', 'the room as it is'); await page.getByLabel('Service name').fill('After that'); await page.getByLabel('Service name').blur(); await until(() => show().playlists[0].name === 'After that', 'saving again');
  });
  assert.deepEqual(errors, []);
} catch (e) { failed = 1; console.error(e, log.slice(-3000), errors); await page?.screenshot({ path: path.join(shots, 'window-failed.png') }).catch(() => {}); }
await browser.close(); server.kill(); fs.rmSync(dir, { recursive: true, force: true }); process.exit(failed);
