// Updates a copy of the packaged app to a version made here, from a server made here, and sees that it opens again as that one.
// `node test/update.mjs <the program>`, or `node test/update.mjs <the installed program> <its installer>` on Windows.
import assert from 'node:assert/strict';
import { execFileSync as run } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { _electron } from 'playwright-core';

const exe = path.resolve(process.argv[2]), setup = process.argv[3] && path.resolve(process.argv[3]), mac = process.platform === 'darwin', win = process.platform === 'win32';
const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'update-'))), user = path.join(dir, 'user'), lib = path.join(dir, 'lib'); let code = 0, app, last;
for (const d of [user, lib]) fs.mkdirSync(d); fs.writeFileSync(path.join(user, 'settings.json'), JSON.stringify({ library: lib, surfaces: [], screensOff: [], prefs: { checkUpdates: true } }));
const log = () => { const d = path.join(user, 'logs'); return fs.existsSync(d) ? fs.readdirSync(d).filter(f => fs.statSync(path.join(d, f)).isFile()).map(f => fs.readFileSync(path.join(d, f), 'utf8')).join('\n') : ''; };
const holder = () => { try { return JSON.parse(fs.readFileSync(path.join(lib, '.cuescreens-open'), 'utf8')).pid; } catch { return undefined; } }, runs = pid => { try { process.kill(pid, 0); return true; } catch { return false; } };
const until = async (f, what) => { for (let i = 0; i < 400; i++) { const r = await f(); if (r) return r; await new Promise(r => setTimeout(r, 250)); } assert.fail('waited too long: ' + what); };
const same = (from, to) => (mac ? run('ditto', [from, to]) : fs.cpSync(from, to, { recursive: true, verbatimSymlinks: true }));
try {
  const whole = mac ? path.resolve(exe, '../../..') : path.dirname(exe), at = setup ? whole : path.join(dir, 'here', path.basename(whole)), within = path.relative(whole, exe), version = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version, next = setup ? '99.0.0' : `9${version.slice(1)}`;
  let file = setup, name = `Stagehand-Setup-${next}.exe`;
  if (!setup) {
    fs.mkdirSync(path.join(dir, 'here')); same(whole, at);
    const made = path.join(dir, 'made', path.basename(whole)); fs.mkdirSync(path.dirname(made)); same(whole, made);
    // The same app, except for the version it says it is. The two are as long, so nothing else moves.
    const asar = path.join(made, mac ? 'Contents/Resources/app.asar' : 'resources/app.asar'), b = fs.readFileSync(asar), n = b.indexOf(`"version": "${version}"`, b.indexOf('"name": "stagehand"')); assert.ok(n > 0); b.write(next, n + 12); fs.writeFileSync(asar, b);
    name = `Stagehand-${next}-${mac ? `mac-${process.arch}.dmg` : win ? 'windows.zip' : 'linux.zip'}`; file = path.join(dir, name);
    if (mac) { run('codesign', ['--force', '--deep', '--sign', '-', made]); run('hdiutil', ['create', '-srcfolder', path.dirname(made), '-volname', 'Stagehand', '-format', 'UDZO', file]); }
    else if (win) run(path.join(process.env.SystemRoot, 'System32', 'tar.exe'), ['-a', '-cf', file, '-C', made, '.']); else run('zip', ['-qry1', file, '.'], { cwd: made });
  }
  const bytes = fs.readFileSync(file), right = createHash('sha256').update(bytes).digest('hex'); let digest = `sha256:${'0'.repeat(64)}`;
  const server = http.createServer((q, r) => {
    if (q.url.startsWith('/repos/')) return r.end(JSON.stringify([{ tag_name: `v${next}`, draft: false, prerelease: false, html_url: 'https://github.com/made/up/releases/tag/x', body: '- **New** things\n\n## Which file\nno', assets: [{ name, size: bytes.length, digest, browser_download_url: `http://127.0.0.1:${server.address().port}/made/up/releases/download/v${next}/${name}` }] }]));
    r.end(bytes);
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const own = path.join(at, mac ? '../mine.txt' : 'mine.txt'), licence = path.join(at, 'LICENSE-Stagehand.txt'); if (!setup) fs.writeFileSync(own, 'mine'); else fs.writeFileSync(licence, '');
  const env = { ...process.env, SCREENS_TEST: '1', SCREENS_USERDATA: user, SCREENS_UPDATES: 'made/up', SCREENS_UPDATES_API: `http://127.0.0.1:${server.address().port}` }; delete env.CUESCREENS_LIBRARY;
  app = await _electron.launch({ executablePath: path.join(at, within), args: process.platform === 'linux' ? ['--no-sandbox'] : [], env, timeout: 90_000 });
  const page = await app.firstWindow(); await page.waitForSelector('[data-testid=tree]', { timeout: 60_000 }); const call = (...a) => page.evaluate(a => window.screens.call(...a), a), update = async () => (await call('state')).update, first = await until(holder, 'the library to open');
  // It looks by itself after opening, and says so.
  const notice = page.locator('.update-notice'); await notice.waitFor({ timeout: 30_000 }); assert.match(await notice.innerText(), new RegExp(`Stagehand ${next.replaceAll('.', '\\.')}`)); assert.equal((await update()).notes, '- **New** things'); assert.equal((await update()).size, bytes.length);
  // A file that isn't the one listed is refused.
  await notice.getByRole('button', { name: 'Update', exact: true }).click(); await until(async () => (await update()).step === 'failed', 'the wrong file to be refused'); assert.match((await update()).why, /whole/);
  digest = `sha256:${right}`; await call('checkUpdates'); await notice.getByRole('button', { name: 'Update', exact: true }).click(); await until(async () => { const u = await update(); assert.notEqual(u.step, 'failed', u.why); return u.step === 'ready'; }, 'the download');
  await notice.getByRole('button', { name: 'Restart now' }).click().catch(() => {});
  await until(() => !runs(first), 'the first one to close');
  if (setup) {
    await until(() => { try { return fs.statSync(licence).size > 0; } catch { return false; } }, 'the installer to put its files in');
    // PowerShell ends with an error when no such program is open, which here only means not yet.
    const open = () => run('powershell', ['-NoProfile', '-Command', `Get-Process Stagehand -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq '${exe}' } | ForEach-Object { $_.Id }; exit 0`]).toString().trim().split(/\s+/).filter(Boolean);
    await until(() => open().length, 'it to open again'); await new Promise(r => setTimeout(r, 4000)); assert.ok(open().length, 'it stays open'); for (const pid of open()) try { process.kill(Number(pid)); } catch { /* it went with the first */ }
  } else {
    last = await until(() => { const h = holder(); return h !== first && h; }, 'it to open again'); await until(() => log().includes(`Updated to ${next}`), 'it to say so');
    assert.ok(log().includes(`Opened: Stagehand ${next},`)); assert.equal(fs.readFileSync(own, 'utf8'), 'mine'); assert.ok(!fs.readdirSync(mac ? path.dirname(at) : at).some(n => n.includes('-new') || n.includes('-old')), 'nothing is left lying about');
    await new Promise(r => setTimeout(r, 10_000)); assert.ok(runs(last), 'it stays open'); assert.ok(!fs.existsSync(path.join(user, 'updates')), 'the download is cleared away');
  }
  console.log(`ok it updates itself${setup ? ' with its installer' : ''}`); server.close();
} catch (e) { console.error(e, '\n', log().slice(-2500)); code = 1; await app?.close().catch(() => {}); }
if (last && runs(last)) process.kill(last);
await new Promise(r => setTimeout(r, 2000)); try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* the system clears it */ } process.exit(code);
