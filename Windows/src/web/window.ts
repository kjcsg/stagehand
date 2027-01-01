// What Stagehand's own window talks to when it is a web page, in place of the app: the same commands, sent to the
// server in the order they were given, and news of changes from it. What is changed shows at once, before the server has answered.
import type { AppState, Patch } from '../core/api.ts';
import * as M from '../core/model.ts';
import type { Word } from './desk.ts';
import { touch } from './touch.ts';

const room = location.pathname.split('/')[2], base = `/desk/${room}/`, me = [...crypto.getRandomValues(new Uint8Array(16))].map(x => x.toString(16).padStart(2, '0')).join('');
// Browsers leave this out of pages that came without encryption, as on a local network.
if (!crypto.randomUUID) crypto.randomUUID = () => { const b = crypto.getRandomValues(new Uint8Array(16)); b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128; const h = [...b].map(x => x.toString(16).padStart(2, '0')).join(''); return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`; };

type Call = { name: string; args: unknown[]; ok: (v: any) => void; no: (e: Error) => void };
let queue: Call[] = [], sending = false, seq = 0, seen = -1, held: Word[] = [], need = 0, flight = 0, /** Goes up when the server no longer knows what this window had asked. */ life = 0, state: AppState | undefined, opened!: (s: AppState) => void, gone = false;
const first = new Promise<AppState>(ok => { opened = ok; }), hear = new Set<(p: Patch) => void>(), tell = (p: Patch) => hear.forEach(f => f(p)), wait = (ms: number) => new Promise(r => setTimeout(r, ms));
/** What a server says went wrong, or that it couldn't be reached. */
class Refused extends Error { code: number; constructor(code: number, text: string) { super(text); this.code = code; } }
async function post(what: string, body: BodyInit, type: string, signal?: AbortSignal): Promise<any> {
  const r = await fetch(base + what, { method: 'POST', body, signal, headers: { 'content-type': type, 'x-stagehand': '1' } }), v = await r.json().catch(() => undefined);
  if (r.status === 401) { location.href = '/'; }
  if (!r.ok) throw new Refused(r.status, v?.error ?? `The server answered ${r.status}.`); return v;
}

// MARK: Whether the server answers

const bar = document.createElement('div'); bar.className = 'web-line'; bar.setAttribute('role', 'status'); bar.hidden = true;
let trouble = '', troubled: ReturnType<typeof setTimeout> | undefined;
/** Short gaps aren't worth saying. */
function line(t: string) { if (t === trouble) return; trouble = t; if (!t) { clearTimeout(troubled); troubled = undefined; bar.hidden = true; } else if (!bar.hidden) bar.textContent = t; else troubled ??= setTimeout(() => { troubled = undefined; bar.textContent = trouble; bar.hidden = false; }, 2500); }

// MARK: News

function take(w: Word) {
  if (w.now !== undefined) { const off = w.now - clock(); skew = Math.abs(off) > 400 ? off : 0; }
  if (w.state) { const news = !state; state = w.state; seen = w.n; if (news) opened(state); else tell(w.state); return; }
  if (w.patch && state) {
    const { part, ...p } = w.patch; seen = w.n;
    if (part) { const show: any = { ...state.show }; for (const [k, v] of Object.entries(part)) if (v === null) delete show[k]; else show[k] = v; (p as Patch).show = show; }
    mine(p); tell(p);
  } else if (w.n > seen) seen = w.n;
}
/** Keeps the library as this page has it. */
function mine(p: Patch) {
  if (!state) return; const { presentation: x, deleted, say: _s, menu: _m, ...rest } = p; let l = rest.presentations ?? state.presentations;
  if (x) l = l.some(y => y.id === x.id) ? l.map(y => (y.id === x.id ? x : y)) : [...l, x]; if (deleted) l = l.filter(y => y.id !== deleted);
  state = { ...state, ...rest, presentations: l };
}
// What is live is worked out on the server, by its clock.
const clock = Date.now.bind(Date); let skew = 0; Date.now = () => clock() + skew;

let news: EventSource | undefined, back = 500, quiet: ReturnType<typeof setTimeout> | undefined;
function listen() {
  clearTimeout(quiet); news?.close(); if (gone) return;
  const n = (news = new EventSource(`${base}news?window=${me}&had=${seen}`));
  n.onmessage = e => { back = 500; line(''); const w = JSON.parse(e.data) as Word; if (w.fresh) { held = []; need = 0; life++; if (state && (queue.length || sending)) { queue.splice(0).forEach(c => c.no(new Error(''))); tell({ say: 'The server started again. Check your last change, which may not have been saved.' }); } take(w); } else { held.push(w); release(); } };
  n.onerror = () => { if (news !== n) return; n.close(); line('Not connected to the server. Trying again…'); void fetch('/api/me').then(r => r.json()).then(v => { if (!v.name) location.href = '/'; else if (!v.rooms.some((x: { id: string }) => x.id === room)) { gone = true; line("This room isn't one of yours any more, or isn't on the server."); } }, () => {}); quiet = setTimeout(listen, back); back = Math.min(back * 2, 8000); };
}
// A phone that was asleep finds its line dead without being told.
document.addEventListener('visibilitychange', () => { if (!document.hidden) listen(); }); addEventListener('online', listen);

// MARK: Commands

/** These change nothing, so they needn't wait for what is being changed. */
const ASIDE = new Set(['still', 'missingMedia', 'farMedia', 'otherMedia', 'frameRate', 'bibles', 'scripture']);
/** Shows a change before the server has it. Undo and what goes live are worked out there. */
function ahead(name: string, a: any[]) {
  if (!state) return; const show = (p: Patch) => { mine(p); tell(p); };
  if (name === 'editShow') show({ show: { ...state.show, ...a[0] } }); else if (name === 'update') show({ presentation: a[0] }); else if (name === 'remove') show({ deleted: a[0] }); else if (name === 'moveSlides') (a[0] as M.Presentation[]).forEach(p => show({ presentation: p }));
  else if (name === 'setPrefs') show({ prefs: { ...state.prefs, ...a[0] } });
}
/** News waits while something is on its way, and until it has come as far as the last answer. What was typed since would else go back for a moment. */
function release() { if (sending || queue.length || !held.length || held.at(-1)!.n < need) return; const h = held; held = []; h.forEach(take); }
async function pump() {
  if (sending) return; sending = true;
  try {
    while (queue.length) {
      const now = queue.slice(0, 60), body = JSON.stringify({ seq: ++seq, seen, calls: now.map(c => [c.name, c.args]) }), then = life; flight = now.length; let done: ({ ok?: unknown } | { no: string })[] | undefined;
      for (let pause = 400; !done; pause = Math.min(pause * 2, 5000)) {
        if (life !== then) break;
        try { const r = await post(`ask?window=${me}`, body, 'application/json'); done = r.done; need = r.n; } catch (e) {
          const code = e instanceof Refused ? e.code : 0; if (code && code < 500 && code !== 410) { queue.splice(0, now.length).forEach(c => c.no(e as Error)); break; }
          // Asked again with the same number, so that it is done once. When the server doesn't know this window any more, its news says so.
          line('Not connected to the server. Your changes are kept here and go in when it answers.'); if (code === 410) listen(); for (let t = 0; t < pause && life === then; t += 200) await wait(200);
        }
      }
      if (!done || life !== then) continue; line(''); queue.splice(0, now.length); now.forEach((c, i) => { const r = done![i] as any; if (r && 'no' in r) { c.no(new Error(r.no)); tell({ say: r.no }); } else c.ok(r?.ok ?? undefined); });
    }
  } finally { sending = false; flight = 0; }
  release();
}
function call(name: string, ...args: any[]): Promise<any> {
  if (name === 'state') return first.then(() => state);
  if (name === 'keepStill') return post(`still/${args[0]}`, args[1], 'application/octet-stream');
  if (name === 'addMedia') return choose(M.MEDIA_EXTENSIONS, true).then(send).then(r => { if (r.failed.length) throw new Error(r.failed.join('; ')); return r.media; });
  if (name === 'importSongs') return choose(SONGS, true).then(async l => (l.length ? send(l) : undefined));
  if (name === 'chooseLogo') return choose(M.MEDIA_EXTENSIONS.filter(x => M.kindOfFile(`a.${x}`) === 'image'), false).then(send).then(r => { if (r.failed.length) throw new Error(r.failed[0]); if (r.media[0]) void call('editShow', { logo: r.media[0] }); });
  if (name === 'addFiles') return send((args[0] as string[]).map(k => dropped.get(k)).filter((f): f is File => !!f)).finally(() => dropped.clear());
  if (name === 'roomOpen') { location.href = `/room/${encodeURIComponent(args[0])}`; return Promise.resolve(); }
  if (ASIDE.has(name)) return post(`peek?window=${me}`, JSON.stringify([name, args]), 'application/json').then(x => { if ('no' in x) throw new Error(x.no); return x.ok; });
  const asked = new Promise((ok, no) => {
    ahead(name, args); const last = queue.at(-1);
    // Typing and dragging give the same thing again and again. Only the last of those that are still waiting is sent.
    if (name === 'update' && last?.name === 'update' && queue.length > flight && (last.args[0] as M.Presentation).id === args[0].id) { const was = last; queue[queue.length - 1] = { name, args, ok: v => { was.ok(v); ok(v); }, no: e => { was.no(e); no(e); } }; } else queue.push({ name, args, ok, no });
    void pump();
  });
  // What went wrong is said above, also when whoever asked doesn't listen for it.
  asked.catch(() => {}); return asked;
}

// MARK: Files

const SONGS = ['pro', 'pro6', 'txt', 'cho', 'chordpro', 'chopro', 'crd', 'xml'], dropped = new Map<string, File>();
/** Asks for files. A phone offers its photos and its camera for these. */
function choose(kinds: string[], many: boolean): Promise<File[]> {
  return new Promise(ok => {
    const i = document.createElement('input'); i.type = 'file'; i.multiple = many; const k = new Set(kinds.map(x => M.kindOfFile(`a.${x}`)));
    i.accept = [...['image', 'video', 'audio'].filter(x => k.has(x as 'image')).map(x => `${x}/*`), ...(k.size > 1 || !k.has('image') ? kinds.map(x => `.${x}`) : [])].join(','); i.hidden = true; document.body.append(i);
    const end = (l: File[]) => { i.remove(); ok(l); }; i.onchange = () => end([...(i.files ?? [])]); i.oncancel = () => end([]); i.click();
  });
}
async function send(l: File[]) {
  const added: string[] = [], failed: string[] = [], media: M.MediaRef[] = [];
  try {
    for (const [i, f] of l.entries()) {
      const name = f.name || 'Photo.jpg', say = (part: number) => { bar.textContent = `Sending ${l.length > 1 ? `${i + 1} of ${l.length}: ` : ''}${name}${part > 0 ? `, ${Math.floor(part * 100)}%` : ''}`; bar.hidden = false; };
      say(0);
      try { const r = await up(f, name, say); added.push(...r.added); media.push(...r.media); } catch (e) { failed.push(`${name}: ${(e as Error).message}`); }
    }
  } finally { bar.hidden = !trouble; if (trouble) bar.textContent = trouble; }
  return { added, failed, media };
}
/** `fetch` can't say how far it has come. */
const up = (f: File, name: string, say: (part: number) => void) => new Promise<{ added: string[]; media: M.MediaRef[] }>((ok, no) => {
  const x = new XMLHttpRequest(); x.open('POST', `${base}send?window=${me}&name=${encodeURIComponent(name)}`); x.setRequestHeader('x-stagehand', '1'); x.setRequestHeader('content-type', 'application/octet-stream');
  x.upload.onprogress = e => { if (e.lengthComputable) say(e.loaded / e.total); }; x.onerror = () => no(new Error("the server couldn't be reached"));
  x.onload = () => { let v: any; try { v = JSON.parse(x.responseText); } catch { /* said below */ } if (x.status === 200 && v) ok(v); else no(new Error(v?.error ?? `the server answered ${x.status}`)); }; x.send(f);
});

addEventListener('beforeunload', e => { if (queue.length || state?.library.unsaved) e.preventDefault(); });
const nothing = () => () => {};
(window as any).screens = {
  call, media: `${base}`, onPatch: (f: (p: Patch) => void) => { hear.add(f); return () => void hear.delete(f); }, onView: nothing, onMidi: nothing,
  midi() {}, clock() {}, heard() {}, openFeeds() {}, ready() {}, key() {}, ended: (kind: string, id: string) => void post(`ended?window=${me}`, JSON.stringify({ kind, id }), 'application/json').catch(() => {}),
  pathFor: (f: File) => { const k = `${dropped.size} ${f.name}`; dropped.set(k, f); return k; },
};
document.body.append(bar); touch(); listen();
