import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import * as M from '../src/core/model.ts';
import { Live } from '../src/core/live.ts';
import { laidOver, runTool, TOOLS, type AIContext } from '../src/core/aitools.ts';
import { FULL, fullTools, typesNamed, type FullApp } from '../src/core/fulltools.ts';
import type { AIPrefs, AIState } from '../src/core/api.ts';
import { AI } from '../src/main/ai/ai.ts';
import { filesFor } from '../src/main/ai/full.ts';
import { Store } from '../src/main/store.ts';
import { docxWords } from '../src/main/words.ts';

type Any = any;
/** The app as full control reaches it, without its windows. */
const pretend = (store: Store, ai: AIPrefs, dir: string, calls: Any[], stop: () => AbortSignal | undefined, within: <T>(f: () => T) => T): FullApp => ({
  state: () => ({ show: store.show, prefs: { ai, videoVolume: 1, control: { osc: { on: false, port: 1 } } }, surfaces: [{ id: 's1', name: 'Wall', delay: 0, regions: [] }], keys: ['anthropic'], ai: { turns: [] } }) as Any,
  commands: ['setPrefs', 'setSurfaces', 'setOutputsOn', 'setKey', 'aiUndo', 'editShow'], command: (n, a) => { calls.push([n, ...a]); if (n === 'editShow') within(() => store.editShow(a[0] as Any)); },
  types: () => fs.readFileSync(path.join(import.meta.dirname, '../src/core/api.ts'), 'utf8'), see: async () => ({ jpeg: 'QUJD', width: 8, height: 4, controls: '1,1 button "Go"' }), use: async s => { calls.push(['use', ...s]); },
  files: filesFor({ settings: path.join(dir, 'settings'), library: () => store.root, media: () => store.mediaDir, trash: async f => { calls.push(['trash', f]); }, stop }),
});
function room(prefs: AIPrefs = {}, secrets: Record<string, string> = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ai-')), store = new Store(dir);
  const live = new Live({ get show() { return store.show; }, get presentations() { return store.presentations; }, setLook: id => store.editShow({ lookID: id }, false), setArrangement: () => {} });
  const asked: string[] = [], calls: Any[] = []; let yes = true;
  const c: AIContext = {
    lib: store, live: () => live.state, now: () => Date.now(), update: p => { store.within('ai:1', () => store.update(p)); live.edited(p.id); }, editShow: p => store.within('ai:1', () => store.editShow(p)), remove: id => store.within('ai:1', () => store.delete(id, async () => {})),
    undo: () => { if (!store.lastStep?.startsWith('ai:')) return false; store.undo(); return true; }, perform: a => live.perform(a), bibles: () => [{ id: 'KJV', abbreviation: 'KJV', name: 'King James' }],
    scripture: async (_, ref) => M.presentation({ name: ref, kind: 'scripture', groups: [M.group({ name: 'Verses', slides: [M.textSlide('Jesus wept.')] })] }), allow: async (k, w) => { asked.push(`${k}: ${w}`); if (!yes) throw new Error('The person said no to this.'); },
  };
  let state: AIState | undefined, told = (_: AIState) => {};
  const ai = new AI({ store, live, prefs: () => prefs, secret: k => secrets[k], folder: path.join(dir, 'ai'), version: '0', bin: async () => {}, scripture: c.scripture, bibles: c.bibles, changed: s => { state = structuredClone(s); told(state); }, full: (stop, within) => pretend(store, prefs, dir, calls, stop, within) });
  store.onChange = () => ai.libraryChanged();
  const until = (f: (s: AIState) => boolean) => new Promise<AIState>(r => { const see = (s: AIState) => { if (f(s)) { told = () => {}; r(s); } }; told = see; see(structuredClone(ai.state)); });
  const go = async (n: string, i: Any = {}) => { const r = await runTool(c, n, i); if (r.failed) throw new Error(r.text); return r.text.startsWith('{') ? JSON.parse(r.text) : r.text; };
  return { store, live, c, go, asked, calls, dir, ai, until, no: () => { yes = false; }, end: () => { ai.close(); store.close(); fs.rmSync(dir, { recursive: true, force: true }); } };
}
const GRACE = '[Verse 1]\nAmazing grace how sweet the sound\nThat saved a wretch like me\n\nI once was lost but now am found\nWas blind but now I see\n\n[Verse 2]\nTwas grace that taught my heart to fear\nAnd grace my fears relieved';

test('the AI writes a song, edits it and takes it all back in one step', async () => {
  const r = room();
  try {
    const before = r.store.presentations.length, p = await r.go('new_song', { name: 'Grace Song', lyrics: GRACE, key: 'G', folder: 'Hymns' });
    assert.deepEqual(p.slides.map((s: Any) => [s.slide, s.group]), [[1, 'Verse 1'], [2, 'Verse 1'], [3, 'Verse 2']]);
    await r.go('edit_slides', { presentation: 'grace s', slides: [{ slide: 2, text: 'I once was lost\nBut now am found', notes: 'softly', style: { size: 88, color: '#FF0000', hAlign: 'leading' } }] });
    const s = M.ordered(r.store.presentations.find(x => x.name === 'Grace Song')!)[1].slide, w = s.elements.find(M.isWords)!;
    assert.equal(M.plainText(s), 'I once was lost\nBut now am found'); assert.equal(w.style!.size, 88); assert.equal(w.style!.color.r, 1); assert.equal(w.style!.hAlign, 'leading'); assert.equal(s.notes, 'softly');
    await r.go('add_slides', { presentation: p.id, after: 1, group: 'Tag', slides: [{ text: 'How sweet' }] });
    assert.deepEqual((await r.go('read_presentation', { presentation: p.id })).slides.map((x: Any) => x.group), ['Verse 1', 'Tag', 'Verse 1', 'Verse 2']);
    await r.go('edit_presentation', { presentation: p.id, arrangement: { name: 'Short', groups: ['Verse 2', 'Tag'] } });
    await r.go('add_slides', { presentation: p.id, after: 2, group: 'End', slides: [{ text: 'Amen' }] }); await r.go('remove_slides', { presentation: p.id, slides: [2] });
    assert.deepEqual((await r.go('read_presentation', { presentation: p.id })).slides.map((x: Any) => x.group), ['Verse 2', 'End']);
    assert.ok(r.store.show.folders?.includes('Hymns')); assert.equal(await r.go('undo'), 'Taken back.'); assert.equal(r.store.presentations.length, before);
    r.store.editShow({ copyright: undefined } as Any); await assert.rejects(r.go('undo'), /latest change/);
  } finally { r.end(); }
});
test('services keep the items that stay, and names that fit more than one thing are asked about', async () => {
  const r = room();
  try {
    await r.go('new_song', { name: 'Lofty Lofty', lyrics: 'Lofty' }); await r.go('new_song', { name: 'Lofty Ground', lyrics: 'This is' });
    await assert.rejects(r.go('new_service', { name: 'Easter', items: [{ presentation: 'lofty' }] }), /More than one/);
    const a = await r.go('new_service', { name: 'Easter', date: '2027-01-03', items: [{ header: 'Worship' }, { presentation: 'Lofty Ground' }, { placeholder: 'Sermon' }] });
    const b = await r.go('edit_service', { service: 'Easter', items: [{ id: a.items[0].id }, { presentation: 'Lofty L' }, { id: a.items[1].id, label: 'Closing' }] });
    assert.deepEqual(b.items.map((x: Any) => x.header ?? x.presentation), ['Worship', 'Lofty Lofty', 'Lofty Ground']); assert.equal(b.items[2].id, a.items[1].id); assert.equal(b.items[2].label, 'Closing');
    assert.equal((await r.go('look_around')).services.find((x: Any) => x.name === 'Easter').date, '2027-01-03');
  } finally { r.end(); }
});
test('macros and timers in plain words, and nothing new sent without a yes', async () => {
  const r = room();
  try {
    await r.go('make_item', { what: 'timer', name: 'Pre-service', values: { kind: 'countdown', duration: '5:00', allowsOverrun: false, colors: [{ at: '2:00', color: '#FF9F0A' }, { at: 0, color: '#FF453A' }] } });
    const t = r.store.show.timers.find(x => x.name === 'Pre-service')! as Any; assert.equal(t.duration, 300); assert.deepEqual(t.colors.map((x: Any) => x.at).sort(), [0, 120]);
    await r.go('make_item', { what: 'macro', name: 'Start', values: { color: '#00FF00' }, actions: [{ do: 'clear_all' }, { do: 'start_timer', name: 'pre' }, { do: 'wait', seconds: 1 }, { do: 'logo' }] });
    const m = r.store.show.macros.find(x => x.name === 'Start')!; assert.deepEqual(m.actions, [{ clearAll: {} }, { startTimer: { _0: t.id } }, { wait: { _0: 1 } }, { clearToLogo: {} }]);
    assert.deepEqual((await r.go('read_item', { what: 'macro', name: 'Start' })).actions[1], { do: 'start_timer', name: 'Pre-service' }); assert.equal(r.asked.length, 0);
    r.no(); await assert.rejects(r.go('edit_item', { what: 'macro', name: 'Start', actions: [{ do: 'other', action: { http: { url: 'http://192.168.1.5/on' } } }] }), /said no/); assert.match(r.asked[0], /^send:.*192\.168\.1\.5/); assert.equal(r.store.show.macros.find(x => x.id === m.id)!.actions.length, 4);
    await assert.rejects(r.go('edit_item', { what: 'timer', name: 'Pre', values: { kind: 'sideways' } }), /can be/); await assert.rejects(r.go('make_item', { what: 'macro', name: 'X', values: { color: 'green' } }), /#RRGGBB/);
    await assert.rejects(r.go('delete', { what: 'macro', names: ['Start'] }), /said no/); assert.ok(r.store.show.macros.some(x => x.id === m.id));
    await assert.rejects(r.go('new_song', { name: 'x', lyrics: 'y', extra: 1 }), /no extra/);
    assert.throws(() => laidOver({ size: 5 }, { size: 'big' }), /should be a number/);
  } finally { r.end(); }
});
test('what is on the screens is only touched with a yes', async () => {
  const r = room();
  try {
    const p = await r.go('new_song', { name: 'Praise Song', lyrics: 'Praise God\n\nPraise him' });
    await r.go('run', { actions: [{ do: 'slide', name: 'Praise Song', slide: 2 }] }); assert.equal(r.live.state.slide?.presentationID, p.id); assert.match(r.asked[0], /^live: .*Praise Song/);
    r.no(); await assert.rejects(r.go('edit_slides', { presentation: 'Praise Song', slides: [{ slide: 1, text: 'x' }] }), /said no/); await assert.rejects(r.go('delete', { what: 'presentation', names: ['Praise Song'] }), /on the screens/);
    await assert.rejects(r.go('edit_item', { what: 'theme', name: r.store.show.themes[0].name, values: { text: { size: 10 } } }), /said no/);
  } finally { r.end(); }
});
test('words of a Word file', () => assert.equal(docxWords('<w:p><w:r><w:t>Point 1:</w:t></w:r><w:r><w:t xml:space="preserve"> love &amp; joy</w:t></w:r></w:p><w:p><w:r><w:t>Two</w:t><w:br/><w:t>lines</w:t></w:r></w:p>'), 'Point 1: love & joy\nTwo\nlines'));

/** Stands in for a model: gives each answer in turn, and keeps what it was asked. */
async function stub(kind: 'openai' | 'claude', answers: ({ text?: string; tool?: [string, object] } | number)[]) {
  const got: Any[] = [], s = http.createServer(async (q, r) => {
    let b = ''; for await (const d of q) b += d; got.push({ url: q.url, headers: q.headers, body: b && JSON.parse(b) });
    const a = answers.shift() ?? { text: 'Done.' }; if (typeof a === 'number') { r.writeHead(a, { 'content-type': 'application/json' }); return void r.end(JSON.stringify({ type: 'error', error: { type: 'x', message: 'no' } })); }
    r.writeHead(200, { 'content-type': 'text/event-stream' });
    if (kind === 'openai') { const d = (x: object, f: string | null = null) => r.write(`data: ${JSON.stringify({ choices: [{ index: 0, delta: x, finish_reason: f }] })}\n\n`); if (a.text) d({ content: a.text }); if (a.tool) { const j = JSON.stringify(a.tool[1]); d({ tool_calls: [{ index: 0, id: 'c1', type: 'function', function: { name: a.tool[0], arguments: j.slice(0, 9) } }] }); d({ tool_calls: [{ index: 0, function: { arguments: j.slice(9) } }] }); } d({}, a.tool ? 'tool_calls' : 'stop'); r.end('data: [DONE]\n\n'); }
    else {
      const e = (x: Any) => r.write(`event: ${x.type}\ndata: ${JSON.stringify(x)}\n\n`); let i = 0; e({ type: 'message_start', message: { id: 'm', type: 'message', role: 'assistant', model: 'claude-opus-5-6', content: [], stop_reason: null, usage: { input_tokens: 1, output_tokens: 1 } } });
      if (a.text) { e({ type: 'content_block_start', index: i, content_block: { type: 'text', text: '' } }); e({ type: 'content_block_delta', index: i, delta: { type: 'text_delta', text: a.text } }); e({ type: 'content_block_stop', index: i++ }); }
      if (a.tool) { e({ type: 'content_block_start', index: i, content_block: { type: 'tool_use', id: 't1', name: a.tool[0], input: {} } }); e({ type: 'content_block_delta', index: i, delta: { type: 'input_json_delta', partial_json: JSON.stringify(a.tool[1]) } }); e({ type: 'content_block_stop', index: i }); }
      e({ type: 'message_delta', delta: { stop_reason: a.tool ? 'tool_use' : 'end_turn' }, usage: { output_tokens: 2 } }); e({ type: 'message_stop' }); r.end();
    }
  });
  await new Promise<void>(r => s.listen(0, '127.0.0.1', r)); return { got, url: `http://127.0.0.1:${(s.address() as Any).port}`, end: () => { s.closeAllConnections(); s.close(); } };
}
for (const kind of ['openai', 'claude'] as const) test(`a whole conversation with ${kind === 'openai' ? 'another model' : 'a Claude key'}: tools, a question, undo, and an answer that fails`, async () => {
  const m = await stub(kind, [{ text: 'Making it.', tool: ['new_song', { name: 'Praise Song', lyrics: 'Praise God' }] }, { tool: ['delete', { what: 'presentation', names: ['Praise Song'] }] }, { text: 'All set.' }, 400, { text: 'Back.' }]);
  process.env.SCREENS_TEST = '1'; process.env.SCREENS_TEST_CLAUDE = m.url;
  const r = room(kind === 'openai' ? { engine: 'other', url: `${m.url}/v1/`, models: { other: 'tiny' } } : { engine: 'claude' }, { othermodel: 'k', anthropic: 'k' }), n = r.store.presentations.length;
  try {
    r.ai.say('Add the doxology', [{ name: 'notes.txt', text: 'hello' }], {});
    const q = await r.until(s => !!s.ask); assert.equal(q.ask!.kind, 'delete'); r.ai.answer(q.ask!.id, false);
    let s = await r.until(x => !x.busy); assert.equal(s.turns[1].text, 'Making it.\n\nAll set.'); assert.deepEqual(s.turns[1].steps!.map(x => x.kind), ['did', 'failed']); assert.equal(s.undo, true); assert.equal(r.store.presentations.length, n + 1);
    const last = JSON.stringify(m.got[2].body.messages); assert.match(last, /said no to this/); assert.match(last, /attached_file name/); assert.equal(m.got[0].body.model, kind === 'openai' ? 'tiny' : 'claude-opus-5-6');
    if (kind === 'openai') assert.equal(m.got[0].headers.authorization, 'Bearer k'); else { assert.equal(m.got[0].body.fallbacks, 'default'); assert.equal(m.got[0].headers.authorization, 'Bearer k'); }
    r.ai.undo(); assert.equal(r.store.presentations.length, n); assert.equal(r.ai.state.undo, false);
    r.ai.say('And now?', [], {}); s = await r.until(x => !x.busy); assert.ok(s.turns[3].error);
    r.ai.say('Again', [], {}); s = await r.until(x => !x.busy); assert.equal(s.turns[5].text, 'Back.'); assert.match(JSON.stringify(m.got.at(-1).body.messages.at(-1)), /cut short/);
    const roles = m.got.at(-1).body.messages.map((x: Any) => x.role); assert.equal(roles.filter((x: string) => x === 'user').length, kind === 'openai' ? 2 : 4);
  } finally { r.end(); m.end(); delete process.env.SCREENS_TEST; }
});
test('every tool is written the way models take them', () => { const names = TOOLS.map(t => t.name); assert.equal(new Set(names).size, names.length); for (const t of TOOLS) assert.match(t.name, /^[a-z_]{1,64}$/); assert.ok(JSON.stringify(TOOLS).length < 45_000, `${JSON.stringify(TOOLS).length}`); });

test('full control: settings by path, laid over what is there, and never its own permissions', async () => {
  const r = room(), t = [...TOOLS, ...fullTools(pretend(r.store, {}, r.dir, r.calls, () => undefined, f => f()))], go = (n: string, i: object) => runTool(r.c, n, i, t);
  try {
    assert.equal(new Set(t.map(x => x.name)).size, t.length); for (const x of t) assert.match(x.name, /^[a-z_]{1,64}$/);
    const a = r.store.show.screens[0], n = r.store.show.screens.length;
    assert.match((await go('read_app', { path: `show.screens.${a.name}.role` })).text, /audience|stage/); assert.ok(!('ai' in JSON.parse((await go('read_app', {})).text)));
    assert.ok(!(await go('change_settings', { where: 'library', values: { screens: [{ id: a.id, mediaFit: 'fit' }] } })).failed); assert.equal(r.store.show.screens.length, n); assert.equal(r.store.show.screens[0].mediaFit, 'fit'); assert.equal(r.store.show.screens[0].name, a.name);
    assert.ok(!(await go('change_settings', { where: 'outputs', values: { surfaces: [{ id: 's1', delay: 250 }] } })).failed); assert.deepEqual(r.calls.at(-1), ['setSurfaces', [{ id: 's1', name: 'Wall', delay: 250, regions: [] }]]);
    await go('change_settings', { where: 'computer', values: { control: { osc: { port: 53000 } } } }); assert.deepEqual(r.calls.at(-1), ['setPrefs', { control: { osc: { on: false, port: 53000 } } }]);
    const so = r.calls.length;
    for (const [name, i] of [['change_settings', { where: 'computer', values: { ai: { full: false } } }], ['app_command', { name: 'setPrefs', args: [{ ai: {} }] }], ['app_command', { name: 'setKey', args: ['anthropic', ''] }], ['app_command', { name: 'aiUndo' }], ['app_command', { name: 'toString' }]] as const) assert.ok((await go(name, i)).failed, name);
    assert.equal(r.calls.length, so); await go('app_command', { name: 'setOutputsOn', args: [true] }); assert.deepEqual(r.calls.at(-1), ['setOutputsOn', true]);
    assert.equal((await go('see', { output: 'wall' })).picture, 'QUJD'); assert.ok((await go('see', { output: 'none' })).failed);
    assert.match((await go('app_help', {})).text, /setOutputsOn\(on: boolean\)[^]*Types: .*Prefs/); const one = typesNamed((await fs.promises.readFile(path.join(import.meta.dirname, '../src/core/api.ts'), 'utf8')), ['AIReady']); assert.match(one, /signIn/); assert.ok(!/BibleInfo/.test(one));
  } finally { r.end(); }
});
test('full control: files anywhere, except keys and what the app has in hand', async () => {
  const r = room(), f = filesFor({ settings: path.join(r.dir, 'settings'), library: () => r.store.root, media: () => r.store.mediaDir, trash: async x => { r.calls.push(x); }, stop: () => undefined }), out = fs.mkdtempSync(path.join(os.tmpdir(), 'ai-out-')), at = (n: string) => path.join(out, n);
  try {
    fs.mkdirSync(path.join(r.dir, 'settings')); const keys = path.join(r.dir, 'settings', 'keys.json'); fs.writeFileSync(keys, '{}');
    await f.write(at('a/notes.txt'), 'one', false); await f.write(at('a/notes.txt'), ' two', true); assert.equal(await f.read(at('a/notes.txt'), 0), 'one two');
    assert.match(JSON.stringify(await f.list(out, true, 'note')), /notes\.txt.*"bytes":7/); await f.move(at('a/notes.txt'), at('b.txt'), true); await assert.rejects(f.move(at('a/notes.txt'), at('b.txt'), false), /already/);
    await f.move(at('b.txt'), at('c.txt'), false); assert.deepEqual(fs.readdirSync(out).sort(), ['a', 'c.txt']); await f.trash(at('c.txt')); assert.deepEqual(r.calls, [at('c.txt')]);
    for (const g of [() => f.read(keys, 0), () => f.move(keys, at('k'), true), () => f.move(path.join(r.dir, 'settings'), at('s'), true), () => f.write(path.join(r.store.root, 'show.json'), '{}', false), () => f.trash(r.store.root), () => f.write(path.join(r.dir, 'settings', 'plugins', 'x', 'main.js'), '', false), () => f.trash(r.dir), () => f.read('notes.txt', 0)]) await assert.rejects(async () => g());
    if (process.platform !== 'win32') { fs.symlinkSync(keys, at('link')); await assert.rejects(f.read(at('link'), 0).then(() => {}), /keys/); }
    await f.write(path.join(r.store.mediaDir, 'x.txt'), 'fine', false);
    assert.match(await f.run('echo hello', out, 20), /^hello/); assert.match(await f.run(process.platform === 'win32' ? 'Start-Sleep 20' : 'sleep 20', undefined, 1), /stopped after 1 seconds/);
  } finally { fs.rmSync(out, { recursive: true, force: true }); r.end(); }
});
for (const kind of ['openai', 'claude'] as const) test(`full control with ${kind === 'openai' ? 'another model, one that takes no pictures' : 'a Claude key'}: nothing is asked, a backup first, pictures`, async () => {
  const m = await stub(kind, [{ tool: ['new_song', { name: 'Praise Song', lyrics: 'Praise God' }] }, { tool: ['delete', { what: 'presentation', names: ['Praise Song'] }] }, { tool: ['see', {}] }, ...(kind === 'openai' ? [400] : []), { text: 'It looks right.' }, { tool: ['see', {}] }, { text: 'I need full control for that.' }]);
  process.env.SCREENS_TEST = '1'; process.env.SCREENS_TEST_CLAUDE = m.url;
  const prefs: AIPrefs = { ...(kind === 'openai' ? { engine: 'other', url: `${m.url}/v1`, models: { other: 'tiny' } } : { engine: 'claude' }), full: true }, r = room(prefs, { othermodel: 'k', anthropic: 'k' });
  try {
    r.ai.say('Check it', [], {}); let s = await r.until(x => !x.busy && x.turns.length > 1);
    assert.equal(s.turns[1].error, undefined); assert.equal(s.turns[1].text, 'It looks right.'); assert.deepEqual(s.turns[1].steps!.map(x => x.kind), ['did', 'did', 'looked']); assert.ok(r.store.backups().some(b => /before the AI/.test(b.name)));
    const sent = m.got.map(g => JSON.stringify(g.body)); assert.match(sent[0], /run_command/); assert.ok(sent[0].includes(JSON.stringify(FULL).slice(5, 80))); assert.ok(!/Deleting always asks/.test(sent[0])); assert.match(sent[3], /QUJD/); if (kind === 'openai') assert.ok(!/QUJD/.test(sent[4]));
    prefs.full = false; r.ai.say('And now', [], {}); s = await r.until(x => !x.busy && x.turns.length > 3);
    assert.equal(s.turns[3].steps![0].kind, 'failed'); const last = JSON.stringify(m.got.at(-1).body); assert.ok(!/run_command/.test(last)); assert.match(last, /Earlier in this chat/);
  } finally { r.end(); m.end(); delete process.env.SCREENS_TEST; }
});
