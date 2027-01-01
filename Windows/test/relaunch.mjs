// Opens another library in the real app and lets it restart itself, as it does when another room is opened.
// `node test/relaunch.mjs [the program]`. On Linux it needs a screen, such as xvfb-run.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { _electron } from 'playwright-core';

const exe = process.argv[2], dir = fs.mkdtempSync(path.join(os.tmpdir(), 'relaunch-')), user = path.join(dir, 'user'), one = path.join(dir, 'One'), two = path.join(dir, 'Two'); let code = 0;
for (const d of [user, one, two]) fs.mkdirSync(d);
fs.writeFileSync(path.join(user, 'settings.json'), JSON.stringify({ library: one, surfaces: [], screensOff: [] }));
const env = { ...process.env, SCREENS_TEST: '1', SCREENS_USERDATA: user }; delete env.CUESCREENS_LIBRARY;
/** The process that has a library open says so in the library. */
const holder = d => { try { return JSON.parse(fs.readFileSync(path.join(d, '.cuescreens-open'), 'utf8')).pid; } catch { return undefined; } }, runs = pid => { try { process.kill(pid, 0); return true; } catch { return false; } };
const until = async (f, what) => { for (let i = 0; i < 150; i++) { if (await f()) return; await new Promise(r => setTimeout(r, 200)); } assert.fail('waited too long: ' + what); };
let first, second;
try {
  const args = [...(exe ? [] : ['.']), ...(process.platform === 'linux' ? ['--no-sandbox'] : [])], app = await _electron.launch({ ...(exe ? { executablePath: exe } : {}), args, env, timeout: 90_000 });
  const page = await app.firstWindow(); await page.waitForSelector('[data-testid=tree]', { timeout: 60_000 }); first = holder(one); assert.ok(first);
  // It really restarts, only without the switches this test started it with, which make it wait for a debugger.
  await app.evaluate(({ app, dialog }, [f, args]) => { const again = app.relaunch.bind(app); app.relaunch = () => again({ args }); dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [f] }); dialog.showMessageBox = async () => ({ response: 0 }); }, [two, args]);
  await page.evaluate(() => window.screens.call('chooseLibrary')).catch(() => {});
  await until(() => holder(two), 'the app to come back with the other library'); second = holder(two);
  assert.notEqual(second, first); assert.ok(runs(second)); await until(() => !runs(first), 'the first one to end'); assert.equal(holder(one), undefined, 'it let go of the first library');
  await new Promise(r => setTimeout(r, 3000)); assert.ok(runs(second), 'it stays open');
  console.log('ok it restarts itself with the other library');
} catch (e) { console.error(e); code = 1; }
for (const pid of [second, first]) if (pid && runs(pid)) process.kill(pid);
await new Promise(r => setTimeout(r, 1500)); fs.rmSync(dir, { recursive: true, force: true }); process.exit(code);
