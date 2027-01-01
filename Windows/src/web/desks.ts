// The browser windows that have a room open, and what they ask the server for: their own line of news, what they
// change, the room's media, and files they send.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import type http from 'node:http';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import zlib from 'node:zlib';
import { Bible } from '../core/bible.ts';
import { rangeOf, typeOf } from '../core/mime.ts';
import { Stills } from '../main/stills.ts';
import { Desk, inMedia, type Ask, type Word } from './desk.ts';
import type { Person } from './people.ts';
import { Said, type Room } from './room.ts';

const MOST = 30, EACH = 6, AWAY = 15 * 60_000, LONGEST = 48 << 20, STILL = 4 << 20;
const zip = (q: http.IncomingMessage) => /\bgzip\b/.test(String(q.headers['accept-encoding'] ?? ''));
/** Everything that is sent, up to a size. */
export async function read(q: http.IncomingMessage, most: number, soon = 60_000) {
  const l: Buffer[] = []; let n = 0; const t = setTimeout(() => q.destroy(), soon);
  try { for await (const b of q) { n += (b as Buffer).length; if (n > most) throw new Said(413, 'That is too long.'); l.push(b as Buffer); } } finally { clearTimeout(t); }
  return Buffer.concat(l);
}

export class Desks {
  private all = new Map<string, Desk>(); private stills: Stills; private data: string; private files: string; private version: string; private bible?: Bible; private timers: NodeJS.Timeout[];
  /** `files` is the folder with the built window and the King James Bible. */
  constructor(o: { data: string; files: string; version: string }) {
    this.data = o.data; this.files = o.files; this.version = o.version; this.stills = new Stills(path.join(o.data, 'stills'), async () => undefined);
    this.timers = [setInterval(() => { for (const d of this.all.values()) d.tick(); }, 250), setInterval(() => {
      for (const [k, d] of this.all) if (d.there) d.look(); else if (!d.pending && Date.now() - d.left > AWAY) { d.close(); this.all.delete(k); }
    }, 2000)];
    for (const t of this.timers) t.unref();
  }
  /** Saves what is still waiting, when the server stops. */
  async close() { this.timers.forEach(clearInterval); await Promise.all([...this.all.values()].map(d => (d.pending ? d.save(4000) : undefined))); for (const d of this.all.values()) d.close(); this.all.clear(); }

  private open(key: string, p: Person, room: Room, rooms: () => { id: string; name: string }[]) {
    const mine = [...this.all].filter(([k, d]) => !d.there && !d.pending && (k.startsWith(`${p.id} `) || this.all.size >= MOST)).sort((a, b) => a[1].left - b[1].left);
    const own = [...this.all.keys()].filter(k => k.startsWith(`${p.id} `)).length; if ((own >= EACH || this.all.size >= MOST) && mine[0]) { mine[0][1].close(); this.all.delete(mine[0][0]); }
    if (this.all.size >= MOST) throw new Said(503, 'Too many windows are open on this server. Close one and try again.');
    const d = new Desk(room, { person: p, rooms, prefs: path.join(this.data, 'prefs', `${p.id}.json`), stills: this.stills, version: this.version, kjv: () => (this.bible ??= new Bible(JSON.parse(fs.readFileSync(path.join(this.files, 'KJV.json'), 'utf8')))) });
    this.all.set(key, d); return d;
  }

  /** Answers what comes in under a room. `still` says whether this person may still be here. */
  async answer(q: http.IncomingMessage, r: http.ServerResponse, url: URL, p: Person, room: Room, rest: string[], head: Record<string, string>, rooms: () => { id: string; name: string }[], still: () => boolean): Promise<void> {
    const post = q.method === 'POST', [what, one] = rest, send = (v: unknown) => { const t = Buffer.from(JSON.stringify(v)), z = zip(q) && t.length > 2000; r.writeHead(200, { ...head, 'content-type': 'application/json; charset=utf-8', ...(z ? { 'content-encoding': 'gzip' } : {}) }); r.end(z ? zlib.gzipSync(t, { level: 4 }) : t); };
    if (!post && what === 'file' && one) return this.media(q, r, room, one, head);
    if (!post && what === 'still' && one) {
      const f = this.stills.file(one), b = f && (await fs.promises.readFile(f).catch(() => undefined)); if (!b) throw new Said(404, 'Not found.');
      r.writeHead(200, { ...head, 'content-type': 'image/webp', 'cache-control': 'private, max-age=31536000, immutable' }); return void r.end(b);
    }
    if (post && what === 'still' && one) { const f = this.stills.file(one), b = await read(q, STILL); if (f && !fs.existsSync(f)) await this.stills.keep(one, b).catch(() => { throw new Said(400, 'Not a small picture.'); }); return send({}); }
    const id = url.searchParams.get('window') ?? ''; if (!/^[\w-]{8,64}$/.test(id)) throw new Said(400, "That wasn't understood.");
    const key = `${p.id} ${room.id} ${id}`; let d = this.all.get(key);
    if (!post && what === 'news') {
      const had = d ? Number(url.searchParams.get('had') ?? -1) : -1; const fresh = !d; d ??= this.open(key, p, room, rooms); const desk = d;
      r.writeHead(200, { ...head, 'content-type': 'text/event-stream; charset=utf-8', 'x-accel-buffering': 'no', ...(zip(q) ? { 'content-encoding': 'gzip' } : {}) });
      const z = zip(q) ? zlib.createGzip({ level: 4 }) : undefined, out = z ?? r; z?.pipe(r); z?.on('error', () => {});
      const put = (t: string) => { out.write(t); z?.flush(zlib.constants.Z_SYNC_FLUSH); };
      const off = desk.listen((w: Word) => { put(`data: ${JSON.stringify(w)}\n\n`); if (r.writableLength > 200 << 20) r.destroy(); }, had, fresh);
      // Said now and then, so that something in between doesn't take it for a line that has gone dead, and to ask again who this is.
      const beat = setInterval(() => { if (!still()) return void r.end(); put(': \n\n'); }, 20_000);
      return void r.on('close', () => { clearInterval(beat); off(); z?.destroy(); });
    }
    if (!d) throw new Said(410, 'The server started again.');
    if (post && what === 'ask') {
      let a: Ask; try { a = JSON.parse((await read(q, LONGEST)).toString('utf8')); } catch (e) { if (e instanceof Said) throw e; throw new Said(400, "That wasn't understood."); }
      if (!Number.isInteger(a?.seq) || !Array.isArray(a.calls) || !a.calls.every(c => Array.isArray(c) && typeof c[0] === 'string' && Array.isArray(c[1]))) throw new Said(400, "That wasn't understood.");
      const done = await d.ask(a); return send({ done, n: d.word });
    }
    if (post && what === 'peek') { const c = JSON.parse((await read(q, 64 << 10)).toString('utf8')); if (!Array.isArray(c) || !Array.isArray(c[1])) throw new Said(400, "That wasn't understood."); return send(await d.peek([String(c[0]), c[1]])); }
    if (post && what === 'ended') { const b = JSON.parse((await read(q, 2000)).toString('utf8')); d.ended(String(b.kind), String(b.id)); return send({}); }
    if (post && what === 'send') return send(await d.take(url.searchParams.get('name') ?? '', q));
    throw new Said(404, 'Not found.');
  }

  private async media(q: http.IncomingMessage, r: http.ServerResponse, room: Room, asked: string, head: Record<string, string>) {
    const file = inMedia(room.folder, asked); if (!file) throw new Said(404, 'Not found.');
    const s = await fs.promises.stat(file), { start, end, part, no } = rangeOf(q.headers.range, s.size), etag = `"${createHash('sha1').update(`${file} ${s.size} ${s.mtimeMs}`).digest('hex')}"`;
    // A drawing can hold a script. Nothing in a file from the library may run as this page.
    const h: Record<string, string> = { ...head, 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox", 'cache-control': 'private, no-cache', etag, 'accept-ranges': 'bytes', 'content-type': typeOf(file) };
    if (no) { r.writeHead(416, { ...h, 'content-range': `bytes */${s.size}` }); return void r.end(); }
    if (!part && q.headers['if-none-match'] === etag) { r.writeHead(304, h); return void r.end(); }
    r.writeHead(part ? 206 : 200, { ...h, 'content-length': String(Math.max(0, end - start + 1)), ...(part ? { 'content-range': `bytes ${start}-${end}/${s.size}` } : {}) });
    if (!s.size) return void r.end(); await pipeline(fs.createReadStream(file, { start, end, highWaterMark: 1 << 20 }), r).catch(() => {});
  }
}
