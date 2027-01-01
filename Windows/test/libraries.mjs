// Changes libraries and rooms in the real app while shared folders are in use, and checks that none ends up in another.
// It writes pictures of the room menu and its settings to test-pictures. `node test/libraries.mjs [the program]`. On Linux it needs a screen, such as xvfb-run.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { _electron } from 'playwright-core';

const exe = process.argv[2], dir = fs.mkdtempSync(path.join(os.tmpdir(), 'libraries-')), user = path.join(dir, 'user'), home = path.join(dir, 'home'), docs = path.join(dir, 'docs'), chapel = path.join(dir, 'Chapel'), youth = path.join(dir, 'Youth'), share = path.join(dir, 'Share');
for (const d of [user, home, docs, chapel, youth, share]) fs.mkdirSync(d);
fs.writeFileSync(path.join(user, 'settings.json'), JSON.stringify({ library: chapel, surfaces: [], screensOff: [] }));
const env = { ...process.env, SCREENS_TEST: '1', SCREENS_USERDATA: user }; delete env.CUESCREENS_LIBRARY;
const until = async (f, what) => { for (let i = 0; i < 100; i++) { if (await f()) return; await new Promise(r => setTimeout(r, 200)); } assert.fail('waited too long: ' + what); };
let app;
async function open(who = user) {
  app = await _electron.launch({ ...(exe ? { executablePath: exe } : {}), args: [...(exe ? [] : ['.']), ...(process.platform === 'linux' ? ['--no-sandbox'] : [])], env: { ...env, SCREENS_USERDATA: who }, timeout: 90_000 }); await app.evaluate(({ app }, d) => { app.setPath('documents', d); }, docs);
  const page = await app.firstWindow(); await page.waitForSelector('[data-testid=tree]', { timeout: 60_000 });
  const call = (n, ...a) => page.evaluate(([n, a]) => window.screens.call(n, ...a), [n, a]), state = () => call('state');
  // The file window's answer, yes to every question, and no second copy when it restarts itself.
  const choose = f => app.evaluate(({ app, dialog }, f) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [f] }); dialog.showMessageBox = async () => ({ response: 0 }); app.relaunch = () => {}; }, f);
  return { page, call, state, choose, close: async () => { const gone = app.waitForEvent('close'); await app.evaluate(({ app }) => { setTimeout(() => app.quit(), 50); }); await gone; } };
}
const synced = async a => { await until(async () => { const s = (await a.state()).sync; return !s.doing && !s.wait; }, 'syncing'); return (await a.state()).sync; };
const chapelSongs = d => fs.readdirSync(path.join(d, 'Presentations')).filter(f => /^Chapel/.test(f)).length;
try {
  let a = await open(); const one = (await a.state()).presentations[0];
  for (let i = 0; i < 40; i++) await a.call('update', { ...one, id: crypto.randomUUID(), name: `Chapel ${i}` });
  await a.choose(share); await a.call('syncChoose'); await synced(a);
  const hub = (await a.state()).prefs.sync.folder; assert.equal(chapelSongs(hub), 40);
  await a.choose(youth); { const gone = app.waitForEvent('close'); await a.call('chooseLibrary'); await gone; }

  a = await open(); assert.equal((await a.state()).library.path, youth);
  await a.call('update', { ...one, id: crypto.randomUUID(), name: 'Youth song' });
  await a.call('syncNow').catch(() => {}); await synced(a);
  assert.equal(chapelSongs(hub), 40, "the chapel's songs are still in its shared folder"); assert.ok(!fs.existsSync(path.join(hub, 'Presentations', 'Youth song.json')), "the youth's aren't in it");
  assert.equal(chapelSongs(youth), 0); assert.equal((await a.state()).prefs.sync, undefined);
  console.log("ok another library isn't synced with the first one's shared folder");

  await a.choose(chapel); { const gone = app.waitForEvent('close'); await a.call('chooseLibrary'); await gone; }
  a = await open(); assert.equal((await a.state()).prefs.sync.folder, hub); await a.call('syncNow'); assert.equal((await synced(a)).error, undefined); assert.equal(chapelSongs(chapel), 40); assert.equal(chapelSongs(hub), 40);
  console.log('ok the first one is synced again when it is opened again');

  const go = async (b, name, who) => { const gone = app.waitForEvent('close'), id = (await b.state()).rooms.list.find(r => r.name === name).id; await b.choose(share); await b.call('roomOpen', id).catch(() => {}); await gone; return open(who); };
  const songs = d => fs.readdirSync(path.join(d, 'Presentations')).filter(f => /^(Chapel|Youth|Grow)/.test(f)).map(f => f.split(' ')[0]).sort().filter((x, i, l) => l.indexOf(x) === i).join();
  assert.deepEqual((await a.state()).rooms.list.map(r => [r.name, r.shared]), [['Share', hub], ['Youth', undefined]]);
  const out = { id: crypto.randomUUID(), name: 'Chapel wall', kind: 'window', on: false, width: 1280, height: 720, fps: 60, keying: 'none', regions: [{ screenID: crypto.randomUUID(), name: 'Chapel wall', x: 0, y: 0, w: 1280, h: 720 }] };
  await a.call('setSurfaces', [...(await a.state()).surfaces, out]); await a.call('roomNew', 'Grow Center'); await a.call('roomRename', (await a.state()).rooms.now, 'Main Chapel');
  a = await go(a, 'Grow Center'); await a.call('update', { ...one, id: crypto.randomUUID(), name: 'Grow song' });
  { const s = await a.state(); assert.ok(!s.surfaces.some(o => o.name === 'Chapel wall') && !s.show.screens.some(x => x.name === 'Chapel wall'), 'outputs stay with their room'); assert.equal(s.prefs.sync, undefined); }
  await a.choose(share); await assert.rejects(a.call('syncChoose'), /Main Chapel uses that folder/);
  const grow = path.join(share, 'Rooms', 'Grow Center'); fs.mkdirSync(grow, { recursive: true }); await a.choose(grow); await a.call('syncChoose'); assert.equal((await synced(a)).error, undefined); const growHub = (await a.state()).prefs.sync.folder;
  // Changed just before leaving: it goes out to its own shared folder on the way.
  await a.call('update', { ...one, id: crypto.randomUUID(), name: 'Grow last' });
  a = await go(a, 'Youth'); const kids = path.join(share, 'Rooms', 'Youth'); fs.mkdirSync(kids); await a.choose(kids); await a.call('syncChoose'); assert.equal((await synced(a)).error, undefined); const youthHub = (await a.state()).prefs.sync.folder;
  assert.ok(fs.existsSync(path.join(growHub, 'Presentations', 'Grow last.json')));
  a = await go(a, 'Main Chapel'); await a.call('syncNow'); assert.equal((await synced(a)).error, undefined); assert.ok((await a.state()).surfaces.some(o => o.name === 'Chapel wall'), 'its outputs are back');
  assert.deepEqual([hub, growHub, youthHub, chapel, youth].map(songs), ['Chapel', 'Grow', 'Youth', 'Chapel', 'Youth']);
  console.log('ok three rooms keep their songs, shared folders and outputs apart');
  fs.mkdirSync(path.resolve('test-pictures'), { recursive: true }); await a.page.locator('button.room').click(); await a.page.screenshot({ path: path.resolve('test-pictures/room-menu.png') });
  await a.page.getByRole('menuitem', { name: 'Rooms…' }).click(); await a.page.getByText('Add a room').waitFor(); await a.page.screenshot({ path: path.resolve('test-pictures/rooms.png') }); await a.close();

  // A computer at home takes a room from the shared folder. Its starter songs, and songs deleted there, don't come back.
  const s = new Set(fs.readdirSync(path.join(growHub, 'Presentations'))); a = await open(home); await a.choose(share); const look = await a.call('roomLook');
  assert.deepEqual(look.rooms.map(r => [r.name, r.have]), [['Grow Center', false], ['Share', false], ['Youth', false]]); await a.call('roomJoin', look.rooms[0].folder); await assert.rejects(a.call('roomJoin', look.rooms[0].folder), /already has/);
  a = await go(a, 'Grow Center', home); await until(async () => (await a.state()).prefs.sync?.at, 'the first sync'); const lib = (await a.state()).library.path; assert.equal(songs(lib), 'Grow'); assert.deepEqual(new Set(fs.readdirSync(path.join(growHub, 'Presentations'))), s);
  assert.ok((await a.state()).surfaces.every(o => !o.on)); const at = (await a.state()).prefs.sync.at, song = (await a.state()).presentations.find(p => p.name === 'Grow song'); await a.call('update', { ...song, name: 'Grow from home' }); await a.call('syncNow'); await until(async () => (await a.state()).prefs.sync.at > at, 'the next one'); assert.ok(fs.existsSync(path.join(growHub, 'Presentations', 'Grow from home.json')));
  console.log('ok a room is opened from another computer and sent back'); await a.close();
} catch (e) { console.error(e); await app?.close().catch(() => {}); fs.rmSync(dir, { recursive: true, force: true }); process.exit(1); }
fs.rmSync(dir, { recursive: true, force: true });
