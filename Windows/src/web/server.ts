// The web page for working on rooms from a phone or tablet. It runs on the server the shared rooms are on, and never
// has anything to do with the screens. `node server.cjs`, set by these: STAGEHAND_ROOMS is the folder the shared rooms
// are in, STAGEHAND_DATA where the people are kept, STAGEHAND_PORT what it answers on.
import http from 'node:http';
import { address } from '../main/control.ts';
import { lookFor } from '../main/rooms.ts';
import { may, People, type Person } from './people.ts';
import { Room, Said, type Change } from './room.ts';

const LONGEST = 64 << 10, COOKIE = 'stagehand';
export interface Options { rooms: string; data: string; page: string; log?: (t: string) => void }

export function serve(o: Options) {
  const people = new People(o.data), log = o.log ?? console.log; let rooms: Room[] = [], looked = 0, looking: Promise<void> | undefined;
  if (people.fresh) log(`Nobody can sign in yet. Open the page and type this code to set it up: ${people.code}`);
  /** The rooms that are there, looked for again now and then. Ones already known keep what was read of them. */
  const look = (again = false) => (looking ??= (async () => {
    if (!again && Date.now() - looked < 60_000) return;
    const was = new Map(rooms.map(r => [r.folder, r])), { rooms: found } = await lookFor(o.rooms), next: Room[] = [];
    for (const f of found) try { const r = new Room(f.folder), old = was.get(f.folder), use = old?.id === r.id ? old : r; if (!next.some(x => x.id === use.id)) next.push(use); else log(`${f.folder} is a copy of another room, so it is left out.`); } catch (e) { log(`${f.folder}: ${(e as Error).message}`); }
    rooms = next; looked = Date.now();
  })().catch(e => { log(`The rooms can't be reached: ${(e as Error).message}`); throw new Said(503, "The server can't reach the rooms' folder right now."); }).finally(() => { looking = undefined; }));

  const body = async (q: http.IncomingMessage): Promise<any> => { let t = ''; q.setEncoding('utf8'); for await (const d of q) { t += d; if (t.length > LONGEST) throw new Said(413, 'That is too long.'); } try { const v = JSON.parse(t); if (v && typeof v === 'object' && !Array.isArray(v)) return v; } catch { /* said below */ } throw new Said(400, "That wasn't understood."); };
  const token = (q: http.IncomingMessage) => new RegExp(`(?:^|;\\s*)${COOKIE}=([0-9a-f]{64})`).exec(q.headers.cookie ?? '')?.[1];
  const me = async (p: Person | undefined) => { if (!p) return { fresh: people.fresh }; await look(); return { name: p.name, admin: p.admin, rooms: rooms.filter(r => may(p, r.id)).map(r => ({ id: r.id, name: r.name })) }; };

  async function answer(q: http.IncomingMessage, r: http.ServerResponse) {
    const head = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY', 'referrer-policy': 'no-referrer' }, url = new URL(q.url ?? '/', 'http://x'), at = url.pathname, who = address(q.socket.remoteAddress);
    const send = (v: unknown, cookie?: string) => { r.writeHead(200, { ...head, 'content-type': 'application/json; charset=utf-8', ...(cookie !== undefined ? { 'set-cookie': `${COOKIE}=${cookie}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${cookie ? 60 * 86_400 : 0}${q.headers['x-forwarded-proto'] === 'https' ? '; Secure' : ''}` } : {}) }); r.end(JSON.stringify(v)); };
    try {
      const post = q.method === 'POST'; if (!post && q.method !== 'GET') throw new Said(405, 'Not allowed.');
      if (at === '/' && !post) { r.writeHead(200, { ...head, 'content-type': 'text/html; charset=utf-8', 'content-security-policy': "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'" }); return void r.end(o.page); }
      // Only this page sends JSON from its own address. A page from elsewhere can do neither without asking first.
      if (post && (!/^application\/json\b/.test(q.headers['content-type'] ?? '') || (q.headers.origin && new URL(q.headers.origin).host !== q.headers.host) || ['cross-site', 'same-site'].includes(String(q.headers['sec-fetch-site'] ?? '')))) throw new Said(403, 'Refused.');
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
      if (r.headersSent) return void r.end();
      r.writeHead(code, { ...head, 'content-type': 'application/json; charset=utf-8', ...(q.complete ? {} : { connection: 'close' }) }); r.end(JSON.stringify({ error: e instanceof Said ? e.message : 'Something went wrong on the server.' }));
    }
  }
  const server = http.createServer((q, r) => void answer(q, r)); server.requestTimeout = 30_000; server.maxConnections = 300;
  return { server, people, look };
}
