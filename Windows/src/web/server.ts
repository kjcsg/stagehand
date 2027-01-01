// The web page for working on rooms from a phone or tablet. It runs on the server the shared rooms are on, and never
// has anything to do with the screens. `node server.cjs`, set by these: STAGEHAND_ROOMS is the folder the shared rooms
// are in, STAGEHAND_DATA where the people are kept, STAGEHAND_PORT what it answers on.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createHash } from 'node:crypto';
import zlib from 'node:zlib';
import { address } from '../main/control.ts';
import { lookFor } from '../main/rooms.ts';
import { Desks, read } from './desks.ts';
import { may, People, type Person } from './people.ts';
import { Room, Said, type Change } from './room.ts';

const LONGEST = 64 << 10, COOKIE = 'stagehand';
export interface Options { rooms: string; data: string; page: string; /** The folder with Stagehand's own window built for a browser. Without it there is only the small page. */ files?: string; version?: string; log?: (t: string) => void }

export function serve(o: Options) {
  const people = new People(o.data), log = o.log ?? console.log, desks = o.files ? new Desks({ data: o.data, files: o.files, version: o.version ?? '' }) : undefined; let rooms: Room[] = [], looked = 0, looking: Promise<void> | undefined;
  if (people.fresh) log(`Nobody can sign in yet. Open the page and type this code to set it up: ${people.code}`);
  /** The rooms that are there, looked for again now and then. Ones already known keep what was read of them. */
  const look = (again = false) => (looking ??= (async () => {
    if (!again && Date.now() - looked < 60_000) return;
    const was = new Map(rooms.map(r => [r.folder, r])), { rooms: found } = await lookFor(o.rooms), next: Room[] = [];
    for (const f of found) try { const r = new Room(f.folder), old = was.get(f.folder), use = old?.id === r.id ? old : r; if (!next.some(x => x.id === use.id)) next.push(use); else log(`${f.folder} is a copy of another room, so it is left out.`); } catch (e) { log(`${f.folder}: ${(e as Error).message}`); }
    rooms = next; looked = Date.now();
  })().catch(e => { log(`The rooms can't be reached: ${(e as Error).message}`); throw new Said(503, "The server can't reach the rooms' folder right now."); }).finally(() => { looking = undefined; }));

  const body = async (q: http.IncomingMessage): Promise<any> => { const t = await read(q, LONGEST, 30_000); try { const v = JSON.parse(t.toString('utf8')); if (v && typeof v === 'object' && !Array.isArray(v)) return v; } catch { /* said below */ } throw new Said(400, "That wasn't understood."); };
  /** The window's own files. Their names don't say what is in them, so a browser asks each time whether they changed. */
  const files = new Map((o.files ? fs.readdirSync(o.files) : []).filter(f => /^[\w.-]+\.(js|css|woff2|png)$/.test(f)).map(f => { const b = fs.readFileSync(path.join(o.files!, f)), type = { js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', woff2: 'font/woff2', png: 'image/png' }[f.split('.').pop()!]!; return [f, { b, type, z: /js|css/.test(type) ? zlib.gzipSync(b) : undefined, tag: `"${createHash('sha1').update(b).digest('hex')}"` }]; }));
  const window = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content"><meta name="theme-color" content="#1c1f22"><title>Stagehand</title><link rel="icon" href="/files/icon.png"><link rel="apple-touch-icon" href="/files/icon.png"><link rel="stylesheet" href="/files/operator.css"></head><body class="operator web"><div id="root"><p class="wait">Opening the room…</p></div><script src="/files/fonts.js" defer></script><script src="/files/window.js" defer></script><script src="/files/operator.js" defer></script></body></html>`;
  const token = (q: http.IncomingMessage) => new RegExp(`(?:^|;\\s*)${COOKIE}=([0-9a-f]{64})`).exec(q.headers.cookie ?? '')?.[1];
  const me = async (p: Person | undefined) => { if (!p) return { fresh: people.fresh }; await look(); return { name: p.name, admin: p.admin, window: !!desks, rooms: rooms.filter(r => may(p, r.id)).map(r => ({ id: r.id, name: r.name })) }; };

  async function answer(q: http.IncomingMessage, r: http.ServerResponse) {
    const head = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY', 'referrer-policy': 'no-referrer' }, url = new URL(q.url ?? '/', 'http://x'), at = url.pathname, who = address(q.socket.remoteAddress);
    const send = (v: unknown, cookie?: string) => { r.writeHead(200, { ...head, 'content-type': 'application/json; charset=utf-8', ...(cookie !== undefined ? { 'set-cookie': `${COOKIE}=${cookie}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${cookie ? 60 * 86_400 : 0}${q.headers['x-forwarded-proto'] === 'https' ? '; Secure' : ''}` } : {}) }); r.end(JSON.stringify(v)); };
    try {
      const post = q.method === 'POST'; if (!post && q.method !== 'GET') throw new Said(405, 'Not allowed.');
      if (at === '/' && !post) { r.writeHead(200, { ...head, 'content-type': 'text/html; charset=utf-8', 'content-security-policy': "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'" }); return void r.end(o.page); }
      if (desks && !post && /^\/room\/[\w-]+$/.test(at)) { r.writeHead(200, { ...head, 'content-type': 'text/html; charset=utf-8', 'content-security-policy': "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'" }); return void r.end(window); }
      if (!post && at.startsWith('/files/')) {
        const f = files.get(at.slice(7)); if (!f) throw new Said(404, 'Not found.'); const same = q.headers['if-none-match'] === f.tag, z = f.z && /\bgzip\b/.test(String(q.headers['accept-encoding'] ?? ''));
        r.writeHead(same ? 304 : 200, { ...head, 'cache-control': 'no-cache', etag: f.tag, vary: 'accept-encoding', 'content-type': f.type, ...(z && !same ? { 'content-encoding': 'gzip' } : {}) }); return void r.end(same ? undefined : z ? f.z : f.b);
      }
      // Only this page sends JSON, or files with a header of its own, from its own address. A page from elsewhere can do neither without asking first.
      if (post && (!(/^application\/json\b/.test(q.headers['content-type'] ?? '') || q.headers['x-stagehand'] === '1') || (q.headers.origin && new URL(q.headers.origin).host !== q.headers.host) || ['cross-site', 'same-site'].includes(String(q.headers['sec-fetch-site'] ?? '')))) throw new Said(403, 'Refused.');
      if (at === '/api/first' && post) { const b = await body(q), t = await people.first(b.code, b.name, b.password, who); return send(await me(people.who(t)), t); }
      if (at === '/api/in' && post) { const b = await body(q), t = await people.signIn(b.name, b.password, who); return send(await me(people.who(t)), t); }
      if (at === '/api/out' && post) { people.signOut(token(q)); return send({}, ''); }
      const p = people.who(token(q)); if (at === '/api/me' && !post) return send(await me(p));
      if (!p) throw new Said(401, 'Sign in first.');
      const [, , what, id, more, one] = at.split('/').map(x => decodeURIComponent(x));
      if (what === 'people') {
        if (!p.admin) throw new Said(403, 'Only those who manage people can do that.');
        if (post) { const b = await body(q); if (!id) await people.add(b); else if (b.remove) people.remove(id); else await people.set(id, b); }
        await look(); return send({ people: people.list(), rooms: rooms.map(x => ({ id: x.id, name: x.name })), me: p.id });
      }
      if (at.startsWith('/desk/')) {
        await look(); const list = () => rooms.filter(x => may(p, x.id)).map(x => ({ id: x.id, name: x.name })), [, , one, ...rest] = at.split('/').map(x => decodeURIComponent(x)), room = rooms.find(x => x.id === one && may(p, x.id)); if (!room || !desks) throw new Said(404, "That room isn't here, or isn't one of yours.");
        return await desks.answer(q, r, url, p, room, rest, head, list, () => { const now = people.who(token(q)); return !!now && may(now, room.id); });
      }
      if (what === 'room' && id) {
        await look(); const room = rooms.find(x => x.id === id && may(p, x.id)); if (!room) throw new Said(404, "That room isn't here, or isn't one of yours.");
        if (post && more === 'change') { const c = await body(q) as Change, done = await room.change(c); log(`${p.name}: ${c.do} in ${room.name}`); return send({ ...done, version: room.version() }); }
        if (!post && !more) return send({ ...room.overview(), version: room.version() });
        if (!post && more === 'version') return send({ version: room.version() });
        if (!post && more === 'find') return send({ found: room.find(url.searchParams.get('q')?.slice(0, 200) ?? '') });
        if (!post && more === 'service' && one) return send({ ...room.service(one), version: room.version() });
        if (!post && more === 'song' && one) return send(room.song(one, url.searchParams.get('arrangement') ?? undefined));
      }
      throw new Said(404, 'Not found.');
    } catch (e) {
      const code = e instanceof Said ? e.code : e instanceof URIError ? 400 : 500; if (code === 500) log((e as Error).stack ?? String(e));
      if (r.headersSent) return void r.destroy();
      r.writeHead(code, { ...head, 'content-type': 'application/json; charset=utf-8', ...(q.complete ? {} : { connection: 'close' }) }); r.end(JSON.stringify({ error: e instanceof Said ? e.message : 'Something went wrong on the server.' }));
    }
  }
  const server = http.createServer((q, r) => void answer(q, r)); server.requestTimeout = 12 * 3600_000; server.headersTimeout = 30_000; server.maxConnections = 300;
  return { server, people, look, close: async () => { await desks?.close(); } };
}
