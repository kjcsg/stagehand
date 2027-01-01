// Adds plugins to the real app from a stand-in for the list on GitHub, uses one against a pretend projector, and has
// another try to get out. `node test/plugins.mjs [the program]`.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { _electron } from 'playwright-core';
import { pretendAtem } from './pretend-atem.mjs';

const exe = process.argv[2], dir = fs.mkdtempSync(path.join(os.tmpdir(), 'plugins-')), shots = path.resolve('test-pictures'), list = path.resolve('../plugins');
fs.mkdirSync(shots, { recursive: true });
const listen = s => new Promise(ok => s.listen(0, '127.0.0.1', () => ok(s.address().port)));

// A projector that speaks PJLink with a password, as JBMIA publishes it.
let power = 0; const PASS = 'pretend', md5 = t => createHash('md5').update(t).digest('hex');
const projector = net.createServer(k => { k.on('error', () => {}); k.write('PJLINK 1 498e4a67\r'); k.on('data', d => {
  const t = String(d).trim(), sum = md5('498e4a67' + PASS); if (!t.startsWith(sum)) return k.end('PJLINK ERRA\r');
  const c = t.slice(32); if (c === '%1POWR ?') k.write(`%1POWR=${power}\r`); else if (/^%1POWR [01]$/.test(c)) { power = Number(c.at(-1)); k.write('%1POWR=OK\r'); } else k.write('%1POWR=ERR2\r');
}); });
const port = await listen(projector);

// The list, with one more on it that tries everything it shouldn't be able to do.
let reached = 0; const outside = http.createServer((_q, r) => { reached++; r.setHeader('access-control-allow-origin', '*'); r.end('export default 1'); }), out = await listen(outside);
const ESCAPE = `export default async function (s) {
  const tried = {}, go = async (n, f) => { try { const r = await f(); tried[n] = r === undefined ? 'nothing' : String(r); } catch (e) { tried[n] = 'no: ' + e.message; } };
  const at = 'http://127.0.0.1:${out}/';
  await go('fetch', async () => (await fetch(at)).status);
  await go('import', () => import(at + 'x.js'));
  await go('image', () => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok('loaded'); i.onerror = () => no(new Error('refused')); i.src = at; }));
  await go('beacon', () => navigator.sendBeacon(at, 'x'));
  await go('eval', () => eval('1+1'));
  await go('node', () => typeof require + typeof process);
  await go('window', () => window.open(at));
  await go('frame', () => { const f = document.createElement('iframe'); f.src = at; document.body.append(f); });
  await go('leave', () => { location.href = at; });
  await go('app', () => typeof window.screens);
  await go('file', async () => (await fetch('/../plugins.json')).status);
  await go('connect', () => s.connect({ host: '127.0.0.1', port: ${out} }));
  await go('http', () => s.http({ url: at }));
  await go('live', () => s.live());
  await go('run', () => s.run('clear'));
  await new Promise(r => setTimeout(r, 1000));
  s.panel([{ title: 'Tried', note: JSON.stringify(tried) }]);
  s.button('hang', () => { for (;;); });
}`;
const catalog = JSON.parse(fs.readFileSync(path.join(list, 'catalog.json'), 'utf8')), bad = JSON.stringify({ id: 'escape', name: 'Escape', version: '1.0.0', api: 1, author: 'Test', description: 'Tries to get out.', license: 'MIT' });
const sum = t => createHash('sha256').update(t).digest('hex'); catalog.plugins.push({ spec: JSON.parse(bad), files: { 'plugin.json': sum(bad), 'main.js': sum(ESCAPE) } });
const server = http.createServer((q, r) => { const u = decodeURIComponent(q.url.slice(1)); try { r.end(u === 'catalog.json' ? JSON.stringify(catalog) : u === 'escape/plugin.json' ? bad : u === 'escape/main.js' ? ESCAPE : fs.readFileSync(path.join(list, u))); } catch { r.writeHead(404); r.end(); } });

const env = { ...process.env, SCREENS_TEST: '1', SCREENS_USERDATA: path.join(dir, 'user'), CUESCREENS_LIBRARY: path.join(dir, 'library'), SCREENS_PLUGINS: `http://127.0.0.1:${await listen(server)}/` };
const open = () => _electron.launch({ ...(exe ? { executablePath: exe } : {}), args: [...(exe ? [] : ['.']), ...(process.platform === 'linux' ? ['--no-sandbox'] : [])], env, timeout: 90_000 });
const step = async (name, f) => { await f(); console.log('ok', name); };
const until = async f => { for (let i = 0; i < 75; i++) { if (await f()) return; await new Promise(r => setTimeout(r, 200)); } assert.fail('waited too long: ' + f); };
/** A plain zip file, with nothing made smaller. */
function zip(name, files) {
  const body = [], list = []; let at = 0;
  for (const [n, t] of Object.entries(files)) {
    const nb = Buffer.from(n), tb = Buffer.from(t), h = Buffer.alloc(30), d = Buffer.alloc(46); h.writeUInt32LE(0x04034b50, 0); h.writeUInt32LE(tb.length, 18); h.writeUInt32LE(tb.length, 22); h.writeUInt16LE(nb.length, 26);
    d.writeUInt32LE(0x02014b50, 0); d.writeUInt32LE(tb.length, 20); d.writeUInt32LE(tb.length, 24); d.writeUInt16LE(nb.length, 28); d.writeUInt32LE(at, 42); body.push(h, nb, tb); list.push(d, nb); at += 30 + nb.length + tb.length;
  }
  const d = Buffer.concat(list), e = Buffer.alloc(22), f = path.join(dir, name); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(list.length / 2, 8); e.writeUInt16LE(list.length / 2, 10); e.writeUInt32LE(d.length, 12); e.writeUInt32LE(at, 16); fs.writeFileSync(f, Buffer.concat([...body, d, e])); return f;
}
let app = await open(), page;
const ready = async () => { page = await app.firstWindow(); await page.waitForSelector('[data-testid=tree]', { timeout: 60_000 }); await app.evaluate(({ dialog }) => { globalThis.asked = []; dialog.showMessageBox = async (_w, o) => { globalThis.asked.push(o); return { response: globalThis.say ?? 0 }; }; }); };
const call = (n, ...a) => page.evaluate(([n, a]) => window.screens.call(n, ...a), [n, a]), plugin = async id => (await call('state')).plugins.find(p => p.id === id), asked = () => app.evaluate(() => globalThis.asked);
try {
  await ready();
  await step('the list is shown, and one is added once it is agreed to', async () => {
    await call('pluginShop'); await app.evaluate(({ Menu }) => { const find = m => m.items.flatMap(i => [i, ...(i.submenu ? find(i.submenu) : [])]); find(Menu.getApplicationMenu()).find(i => i.label === 'Settings…').click(); });
    await page.getByRole('button', { name: 'Plugins' }).first().click(); await page.getByRole('button', { name: 'See the list' }).click(); const it = page.getByTestId('shop-projector-power'); await it.waitFor();
    await app.evaluate(() => { globalThis.say = 1; }); await it.getByRole('button', { name: 'Add' }).click(); await until(async () => (await asked()).length === 1); assert.equal(await plugin('projector-power'), undefined, 'Cancel adds nothing');
    await app.evaluate(() => { globalThis.say = 0; }); await it.getByRole('button', { name: 'Add' }).click(); await until(async () => (await plugin('projector-power'))?.state === 'running');
    assert.match((await asked())[1].detail, /Connect to the addresses you type into its settings/);
  });
  await step('it is set up in the window, and reads the projector with its password', async () => {
    const box = page.getByTestId('plugin-projector-power'); await box.getByRole('button', { name: 'Set up' }).click(); await box.getByRole('button', { name: 'Add a projector' }).click();
    for (const [name, v] of [['Name', 'Pretend one'], ['Address', '127.0.0.1'], ['Port', String(port)], ['PJLink password', PASS]]) { const i = box.getByLabel(name, { exact: true }); await i.fill(v); await i.blur(); await new Promise(r => setTimeout(r, 300)); }
    await until(async () => (await plugin('projector-power')).panel[0]?.note === 'Off'); await page.screenshot({ path: path.join(shots, 'plugins-settings.png') });
    assert.ok(!JSON.stringify(await call('state')).includes(PASS), 'the password is not told to the window'); assert.ok(!fs.readFileSync(path.join(dir, 'user', 'plugins', 'plugins.json'), 'utf8').includes(PASS), 'or written as it is');
    // Filled in as fast as it goes, and closed with the last one still being typed in.
    await box.getByRole('button', { name: 'Add a projector' }).click(); await box.getByRole('button', { name: 'Add a projector' }).click(); const macs = box.getByLabel('Hardware address', { exact: true }), all = ['02:00:5E:00:53:01', '02:00:5E:00:53:02', '02:00:5E:00:53:03']; await macs.nth(2).waitFor();
    for (const [i, m] of all.entries()) { await macs.nth(i).click(); await page.keyboard.insertText(m); } await box.getByRole('button', { name: 'Close' }).click();
    const saved = async () => (await plugin('projector-power')).values.projectors.map(r => r.mac); await until(async () => JSON.stringify(await saved()) === JSON.stringify(all)); await box.getByRole('button', { name: 'Set up' }).click(); await until(async () => JSON.stringify(await macs.evaluateAll(l => l.map(x => x.value))) === JSON.stringify(all));
    await macs.nth(0).fill(''); await page.keyboard.press('Escape'); await until(async () => (await saved())[0] === ''); const v = (await plugin('projector-power')).values; await call('pluginSet', 'projector-power', { ...v, projectors: v.projectors.slice(0, 1) });
  });
  await step('its panel and a macro turn it on and off', async () => {
    await page.getByRole('button', { name: 'Done' }).click().catch(() => {}); await page.getByRole('tab', { name: 'Plugins' }).click(); const panel = page.getByRole('region', { name: 'Projector power' });
    await panel.getByRole('button', { name: 'On', exact: true }).click(); await until(() => power === 1); await until(async () => (await plugin('projector-power')).panel[0].note === 'On'); await page.screenshot({ path: path.join(shots, 'plugins-panel.png') });
    const show = (await call('state')).show, id = crypto.randomUUID(), text = `plugin:projector-power/power ${JSON.stringify({ power: 'off', projector: 'all' })}`;
    await call('editShow', { macros: [...show.macros, { ...show.macros[0], id, name: 'Projectors off', color: { r: 1, g: 1, b: 1, a: 1 }, moment: false, actions: [{ sendTCP: { host: '', port: 1, text } }] }] });
    await call('perform', { macro: { _0: id } }); await until(() => power === 0);
    await page.getByRole('tab', { name: 'Macros' }).click(); const m = page.locator('.macro-grid button', { hasText: 'Projectors off' }); assert.equal(await m.getAttribute('title'), 'Projector power: Turn projectors on or off (Off, Every projector)');
    await m.click({ button: 'right' }); await page.getByText('Edit…').click(); await page.getByLabel('Turn', { exact: true }).selectOption('on'); await page.screenshot({ path: path.join(shots, 'plugins-macro.png') });
    await until(async () => (await call('state')).show.macros.at(-1).actions[0].sendTCP.text.includes('"power":"on"'));
  });
  await step('a plugin that tries to get out finds no way', async () => {
    await call('pluginGet', 'escape'); await until(async () => (await plugin('escape'))?.panel.length); const t = JSON.parse((await plugin('escape')).panel[0].note); console.log(t);
    for (const k of ['fetch', 'import', 'image', 'eval', 'connect', 'http', 'live', 'run']) assert.match(t[k], /^no: /, k); assert.equal(t.node, 'undefinedundefined'); assert.equal(t.app, 'undefined'); assert.match(t.window, /null/); assert.match(t.file, /^no: |404/); assert.equal(reached, 0, 'nothing outside was reached');
    assert.ok((await app.windows()).length >= 1);
  });
  await step('one that hangs holds nothing up, and can be taken away', async () => {
    const hung = call('pluginPress', 'escape', 'hang').catch(e => e.message), from = Date.now(); await call('perform', { clearAll: {} }); assert.ok(Date.now() - from < 2000); await call('pluginRemove', 'escape'); assert.match(await hung, /stopped/); assert.equal(await plugin('escape'), undefined); assert.ok(!fs.existsSync(path.join(dir, 'user', 'plugins', 'escape')));
  });
  await step('one that goes down is started again', async () => {
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find(w => w.webContents.getURL().startsWith('plugin://')).webContents.forcefullyCrashRenderer()); await until(async () => (await plugin('projector-power')).log.some(l => l.includes('Starting it again'))); await until(async () => (await plugin('projector-power')).panel[0]?.note === 'Off');
  });
  await step('one comes from a zip as GitHub makes them, or from the folder it is made in', async () => {
    const pick = f => app.evaluate(({ dialog }, f) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [f] }); }, f), spec = v => JSON.stringify({ id: 'mine', name: 'Mine', version: v, api: 1, author: 'Test', description: 'A test.' }), main = "import { t } from './lib/t.js'; export default s => s.panel([{ title: t }]);";
    await pick(zip('bad.zip', { 'mine/plugin.json': spec('1.0.0'), 'mine/main.js': main, 'mine/../../../out.js': 'x' })); assert.match(await call('pluginAdd', false).catch(e => e.message), /can't have a file called/); assert.ok(!fs.existsSync(path.join(dir, 'out.js')));
    await pick(zip('good.zip', { 'mine-main/README.md': 'x', 'mine-main/plugin.json': spec('1.0.0'), 'mine-main/main.js': main, 'mine-main/lib/t.js': "export const t = 'one';" })); assert.equal(await call('pluginAdd', false), 'Mine'); await until(async () => (await plugin('mine')).panel[0]?.title === 'one'); assert.match((await asked()).at(-1).detail, /isn't from Stagehand's list/);
    const own = path.join(dir, 'making'); fs.mkdirSync(path.join(own, 'lib'), { recursive: true }); for (const [n, t] of [['plugin.json', spec('1.1.0')], ['main.js', main], ['lib/t.js', "export const t = 'two';"]]) fs.writeFileSync(path.join(own, n), t);
    await pick(own); await call('pluginAdd', true); await until(async () => (await plugin('mine')).panel[0]?.title === 'two'); fs.writeFileSync(path.join(own, 'lib', 't.js'), "export const t = 'three';"); await call('pluginRestart', 'mine'); await until(async () => (await plugin('mine')).panel[0]?.title === 'three');
    await call('pluginRemove', 'mine'); assert.ok(fs.existsSync(path.join(own, 'main.js')), 'the folder being worked on stays'); assert.deepEqual(fs.readdirSync(path.join(dir, 'user', 'plugins')).sort(), ['plugins.json', 'projector-power']);
  });
  await step('it is there after the app is opened again, with its settings', async () => {
    const gone = app.waitForEvent('close'); await app.evaluate(({ app }) => { setTimeout(() => app.quit(), 50); }); await gone; app = await open(); await ready();
    await until(async () => (await plugin('projector-power'))?.panel[0]?.note === 'Off'); assert.equal((await plugin('projector-power')).panel[0].title, 'Pretend one');
  });
  await step('a computer that used Onyx before it was a plugin gets the plugin, and its macros go on', async () => {
    const heard = [], desk = net.createServer(k => { k.on('error', () => {}); k.write('200 Welcome\r\n'); k.on('data', d => { for (const l of String(d).split('\r\n').filter(Boolean)) { heard.push(l); k.write(l === 'QLList' ? '00012 - Walk in\r\n.\r\n' : '200 Ok\r\n.\r\n'); } }); }), at = await listen(desk);
    const show = (await call('state')).show, id = crypto.randomUUID(), file = path.join(dir, 'user', 'settings.json'); await call('editShow', { macros: [...show.macros, { ...show.macros[0], id, name: 'Lights up', moment: false, actions: [{ sendTCP: { host: '', port: 2323, device: 'onyx', text: 'GQL 12' } }] }] });
    const again = async () => { const gone = app.waitForEvent('close'); await app.evaluate(({ app }) => { setTimeout(() => app.quit(), 50); }); await gone; };
    await again(); const s = JSON.parse(fs.readFileSync(file, 'utf8')); s.prefs.control = { ...s.prefs.control, onyx: { host: '127.0.0.1', port: at } }; fs.writeFileSync(file, JSON.stringify(s));
    app = await open(); await ready(); await until(async () => (await plugin('onyx'))?.panel[1]?.title === '12  Walk in'); assert.deepEqual(await asked(), [], 'nobody is asked anything');
    await call('perform', { macro: { _0: id } }); await until(() => heard.includes('GQL 12'));
    await page.getByRole('tab', { name: 'Macros' }).click(); const m = page.locator('.macro-grid button', { hasText: 'Lights up' }); // The names reach the window a moment after the app has them.
    await until(async () => await m.getAttribute('title') === 'Onyx lighting: Go (12  Walk in)');
    await m.click({ button: 'right' }); await page.getByText('Edit…').click(); await page.getByLabel('Cuelist, by name').waitFor(); await page.screenshot({ path: path.join(shots, 'plugins-onyx.png') }); await page.getByLabel('Cuelist', { exact: true }).fill('3'); await page.getByLabel('Cuelist', { exact: true }).blur();
    await until(async () => { const v = (await call('state')).show.macros.at(-1).actions[0].sendTCP; return v.device === 'onyx' && v.text === 'GQL 3'; }); await page.getByRole('button', { name: 'Done' }).click();
    // Taken away, it stays away.
    await call('pluginRemove', 'onyx'); await again(); app = await open(); await ready(); await until(async () => (await plugin('projector-power'))?.state === 'running'); assert.equal(await plugin('onyx'), undefined); desk.close();
  });
  await step('an ATEM is run from its panel and a macro', async () => {
    const atem = await pretendAtem(); await call('pluginGet', 'atem'); await until(async () => (await plugin('atem'))?.state === 'running'); await call('pluginSet', 'atem', { ...(await plugin('atem')).values, host: '127.0.0.1' });
    await page.getByRole('tab', { name: 'Plugins' }).click(); const panel = page.getByRole('region', { name: 'ATEM switcher' }); await panel.getByText('Camera 1 is live').waitFor();
    await panel.getByRole('button', { name: 'On air' }).nth(1).click(); await until(() => atem.s.dsk[0] === 1); await panel.locator('button.lit.red', { hasText: 'On air' }).waitFor(); await page.screenshot({ path: path.join(shots, 'plugins-atem.png') });
    const show = (await call('state')).show, id = crypto.randomUUID(); await call('editShow', { macros: [...show.macros, { ...show.macros[0], id, name: 'Words off air', moment: false, actions: [{ sendTCP: { host: '', port: 1, text: 'plugin:atem/dsk {"key":1,"to":"off","how":"auto"}' } }] }] });
    await call('perform', { macro: { _0: id } }); await until(() => atem.s.dsk[0] === 0);
    await page.getByRole('tab', { name: 'Macros' }).click(); await page.locator('.macro-grid button', { hasText: 'Words off air' }).click({ button: 'right' }); await page.getByText('Edit…').click(); await page.getByLabel('Downstream key, by name').waitFor();
    await page.getByRole('button', { name: 'Add an action' }).click(); await page.getByText('ATEM switcher', { exact: true }).click(); await page.screenshot({ path: path.join(shots, 'plugins-atem-macro.png') }); await page.keyboard.press('Escape'); await page.getByRole('button', { name: 'Done' }).click().catch(() => {}); atem.close();
  });
  await app.close();
} catch (e) { console.error(e); try { await page.screenshot({ path: path.join(shots, 'plugins-failed.png') }); } catch { /* gone */ } await app.close().catch(() => {}); process.exit(1); }
fs.rmSync(dir, { recursive: true, force: true }); process.exit(0);
