// Changes the library folder in the real app while a shared folder is in use, and checks that neither library ends up
// in the other's. `node test/libraries.mjs [the program]`. On Linux it needs a screen, such as xvfb-run.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { _electron } from 'playwright-core';

const exe = process.argv[2], dir = fs.mkdtempSync(path.join(os.tmpdir(), 'libraries-')), user = path.join(dir, 'user'), chapel = path.join(dir, 'Chapel'), youth = path.join(dir, 'Youth'), share = path.join(dir, 'Share');
for (const d of [user, chapel, youth, share]) fs.mkdirSync(d);
fs.writeFileSync(path.join(user, 'settings.json'), JSON.stringify({ library: chapel, surfaces: [], screensOff: [] }));
const env = { ...process.env, SCREENS_TEST: '1', SCREENS_USERDATA: user }; delete env.CUESCREENS_LIBRARY;
const until = async (f, what) => { for (let i = 0; i < 100; i++) { if (await f()) return; await new Promise(r => setTimeout(r, 200)); } assert.fail('waited too long: ' + what); };
let app;
async function open() {
  app = await _electron.launch({ ...(exe ? { executablePath: exe } : {}), args: [...(exe ? [] : ['.']), ...(process.platform === 'linux' ? ['--no-sandbox'] : [])], env, timeout: 90_000 });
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
  console.log('ok the first one is synced again when it is opened again'); await a.close();
} catch (e) { console.error(e); await app?.close().catch(() => {}); fs.rmSync(dir, { recursive: true, force: true }); process.exit(1); }
fs.rmSync(dir, { recursive: true, force: true });
