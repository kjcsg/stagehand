// Uses the built web page on a phone-sized screen, on throwaway rooms. `npm run web`, then `node test/web-page.mjs`.
// CHROME is the browser to use, when it isn't one Playwright finds. It writes pictures to test-pictures.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { Store } from '../src/main/store.ts';
import { round } from '../src/main/syncwork.ts';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'page-')), port = 57149, url = `http://127.0.0.1:${port}/`, hub = r => path.join(dir, 'rooms', r, 'Stagehand sync');
for (const r of ['Blue Hall', 'Green Room']) { fs.mkdirSync(path.dirname(hub(r)), { recursive: true }); const s = new Store(path.join(dir, r)); assert.ok('done' in round({ hub: hub(r), host: r, base: path.join(dir, 'none'), root: s.root, mediaDir: s.mediaDir, mine: { show: s.show, presentations: s.presentations } })); }
const server = spawn(process.execPath, ['dist-web/server.cjs'], { env: { ...process.env, STAGEHAND_ROOMS: path.join(dir, 'rooms'), STAGEHAND_DATA: path.join(dir, 'data'), STAGEHAND_PORT: String(port) } }); let log = ''; server.stdout.on('data', d => { log += d; }); server.stderr.on('data', d => { log += d; });
const until = async (f, what) => { for (let i = 0; i < 100; i++) { if (await f()) return; await new Promise(r => setTimeout(r, 100)); } assert.fail('waited too long: ' + what); }, step = async (name, f) => { await f(); console.log('ok', name); };
const shots = path.resolve('test-pictures'); fs.mkdirSync(shots, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--no-sandbox'] }); let failed = 0, page;
try {
  await until(() => /on port/.test(log), 'the server'); const view = { viewport: { width: 390, height: 780 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true }, one = await browser.newContext(view), errors = []; page = await one.newPage(); page.on('pageerror', e => errors.push(e.message));
  const shot = n => page.screenshot({ path: path.join(shots, `web-${n}.png`) }), press = (name, in_ = page) => in_.getByRole('button', { name, exact: true }).click(), rows = (p = page) => p.locator('ul.list .open').allInnerTexts().then(l => l.map(t => t.split('\n')[0])), titles = async (want, p = page) => until(async () => (await rows(p)).join() === want.join(), want.join());
  const saved = r => JSON.parse(fs.readFileSync(path.join(hub(r), 'show.json'), 'utf8')).playlists;
  await step('the first person sets it up with the code in the log', async () => { await page.goto(url); await page.getByLabel('Code').fill(/set it up: (\w+)/.exec(log)[1]); await page.getByLabel('Name').fill('Ann'); await page.getByLabel(/^Password/).fill('long enough'); await press('Set up'); await page.getByRole('button', { name: 'Green Room' }).waitFor(); await shot('rooms'); });
  await step('a service is looked at and changed', async () => {
    await page.getByRole('button', { name: 'Blue Hall' }).click(); await page.getByRole('button', { name: /^Sunday/ }).click(); await titles(['Pre-service', 'Welcome', 'Worship', 'Holy, Holy, Holy', 'Amazing Grace', 'Message', 'Sermon', 'Response', 'Doxology']); await shot('service');
    await press('Change Sermon'); await shot('menu'); await press('Move up'); await titles(['Pre-service', 'Welcome', 'Worship', 'Holy, Holy, Holy', 'Amazing Grace', 'Sermon', 'Message', 'Response', 'Doxology']);
    await press('Change Doxology'); await press('Take out of this service'); await titles(['Pre-service', 'Welcome', 'Worship', 'Holy, Holy, Holy', 'Amazing Grace', 'Sermon', 'Message', 'Response']); await press('Undo'); await until(async () => (await rows()).at(-1) === 'Doxology', 'the undo');
    await press('Change Response'); await press('Add a song after this…'); await page.getByLabel('Find a name or some words').fill('wretch like me'); await page.locator('dialog').getByRole('button', { name: /Amazing Grace/ }).click(); await until(async () => (await rows()).filter(t => t === 'Amazing Grace').length === 2, 'the song');
    await press('Add a heading'); await page.getByRole('textbox', { name: 'Heading' }).fill('<b>Lunch</b>'); await press('Save'); await until(async () => (await rows()).at(-1) === '<b>Lunch</b>', 'the heading');
  });
  await step('dragging by the handle moves it', async () => {
    await page.evaluate(() => scrollTo(0, 0)); const list = await rows(), from = await page.getByLabel('Drag Amazing Grace').first().boundingBox(), over = await page.getByLabel('Drag Welcome').boundingBox(); await page.mouse.move(from.x + 20, from.y + 20); await page.mouse.down(); await page.mouse.move(over.x + 20, over.y + 30, { steps: 6 }); await page.mouse.move(over.x + 20, over.y + 4, { steps: 4 }); await page.mouse.up();
    const want = [list[0], 'Amazing Grace', ...list.slice(1).filter((_, i) => i !== 3)]; await titles(want); await until(() => saved('Blue Hall')[0].items[1].kind.presentation, 'saving');
    // And down again, to the end, by a finger that waits at the edge until the page has come along.
    const cdp = await one.newCDPSession(page), box = await page.getByLabel('Drag Amazing Grace').first().boundingBox(), touch = (type, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: y === undefined ? [] : [{ x: box.x + 20, y }] }); await touch('touchStart', box.y + 20); for (let y = box.y + 20; y < 760; y += 60) await touch('touchMove', y); await touch('touchMove', 770);
    await until(async () => (await rows()).at(-1) === 'Amazing Grace', 'the end'); await touch('touchEnd'); await titles([...want.filter((_, i) => i !== 1), 'Amazing Grace']); await until(() => saved('Blue Hall')[0].items.at(-1).kind.presentation, 'saving again');
  });
  await step('another phone sees it by itself', async () => {
    const two = await (await browser.newContext({ ...view, storageState: await one.storageState() })).newPage(); await two.goto(page.url()); await titles(await rows(), two); await press('Change Sermon'); await press('Take out of this service'); await until(async () => !(await rows(two)).includes('Sermon'), 'the other phone'); await two.close();
  });
  await step('a copy of a service, songs, and their slides', async () => { await press('Back'); await press('New service'); await page.getByLabel('Name').fill('Next one'); await page.getByLabel('Start with').selectOption({ index: 1 }); await press('Make it'); await until(async () => (await page.title()) === 'Next one', 'the new one'); await until(async () => (await rows()).includes('Worship'), 'its items'); await press('Back'); await press('Songs'); await page.getByRole('button', { name: /^Holy, Holy/ }).click(); await page.getByText('Lord God Almighty').first().waitFor(); await shot('song'); });
  await step('a person with one room has only that one', async () => {
    await page.goto(url + '#/people'); await press('Add a person'); const d = page.locator('dialog'); await d.getByLabel('Name').fill('Bob'); await d.getByLabel(/^Password/).fill('bobs password'); await d.getByLabel('Green Room').check(); await shot('person'); await press('Add', d); await page.getByRole('button', { name: /^Bob/ }).waitFor();
    const bob = await (await browser.newContext(view)).newPage(); await bob.goto(url); await bob.getByLabel('Name').fill('bob'); await bob.getByLabel('Password').fill('bobs password'); await press('Sign in', bob); await bob.getByRole('button', { name: 'Green Room' }).waitFor(); assert.equal(await bob.getByRole('button', { name: 'Blue Hall' }).count(), 0); assert.equal(await bob.getByRole('button', { name: 'People' }).count(), 0); await bob.close();
  });
  await step('a server that stops is said, and nothing is lost', async () => { await page.goto(url + '#/'); await page.getByRole('button', { name: 'Blue Hall' }).waitFor(); server.kill(); await new Promise(r => server.once('exit', r)); await page.getByRole('button', { name: 'Blue Hall' }).click(); await page.getByText("can't be reached").waitFor(); assert.equal(saved('Blue Hall').length, 2); assert.equal(saved('Green Room').length, 1); });
  assert.deepEqual(errors, []);
} catch (e) { failed = 1; console.error(e, log); await page?.screenshot({ path: path.join(shots, 'web-failed.png') }).catch(() => {}); }
await browser.close(); server.kill(); fs.rmSync(dir, { recursive: true, force: true }); process.exit(failed);
