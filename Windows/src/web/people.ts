// Who may use the web page, and in which rooms. Kept in one file on the server. Passwords are only kept scrambled.
import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Guard } from '../main/control.ts';
import { writeWhole } from '../main/store.ts';
import { Said } from './room.ts';

export interface Person { id: string; name: string; admin: boolean; /** By id, or every one, also those made later. */ rooms: 'all' | string[] }
interface Kept extends Person { salt: string; hash: string }
interface File { people: Kept[]; visits: { hash: string; person: string; until: number }[] }
const DAYS = 60 * 86_400_000, LEAST = 8;
const scramble = (password: string, salt: string) => new Promise<Buffer>((ok, no) => scrypt(password.normalize('NFC'), salt, 32, { N: 32768, r: 8, p: 1, maxmem: 64 << 20 }, (e, k) => (e ? no(e) : ok(k))));
const short = (t: string) => createHash('sha256').update(t).digest('hex');
const open = ({ id, name, admin, rooms }: Kept): Person => ({ id, name, admin, rooms });

export class People {
  private file: string; private d: File = { people: [], visits: [] }; private guard = new Guard();
  /** Typed by the first person, who reads it in the server's log. Without it, whoever found the page first would own it. */
  readonly code = randomBytes(5).toString('hex');
  constructor(dir: string) {
    fs.mkdirSync(dir, { recursive: true }); this.file = path.join(dir, 'people.json');
    // A file that can't be read isn't a first start: anyone with the log's code could then take over.
    if (fs.existsSync(this.file)) this.d = JSON.parse(fs.readFileSync(this.file, 'utf8'));
  }
  private save() { writeWhole(this.file, JSON.stringify(this.d, null, 2)); fs.chmodSync(this.file, 0o600); }
  get fresh() { return !this.d.people.length; }
  list() { return this.d.people.map(open); }

  private async check(name: unknown, password: unknown, other?: string) {
    const n = typeof name === 'string' ? name.trim().slice(0, 60) : ''; if (!n) throw new Said(400, 'Type a name.');
    if (this.d.people.some(p => p.id !== other && p.name.toLowerCase() === n.toLowerCase())) throw new Said(400, 'Somebody already has that name.');
    if (typeof password !== 'string' || password.length < LEAST || password.length > 200) throw new Said(400, `Use a password of at least ${LEAST} characters.`);
    const salt = randomBytes(16).toString('hex'); return { name: n, salt, hash: (await scramble(password, salt)).toString('hex') };
  }
  async first(code: unknown, name: unknown, password: unknown, who: string) {
    if (!this.fresh) throw new Said(403, 'This page is already set up. Sign in.');
    if (this.guard.shut(who)) throw new Said(429, 'Too many wrong codes. Wait a minute.');
    if (typeof code !== 'string' || !timingSafeEqual(Buffer.from(short(code.trim().toLowerCase())), Buffer.from(short(this.code)))) { this.guard.missed(who); throw new Said(401, "That isn't the code in the server's log."); }
    const p = { id: randomBytes(8).toString('hex'), admin: true, rooms: 'all' as const, ...(await this.check(name, password)) };
    if (!this.fresh) throw new Said(403, 'This page is already set up. Sign in.');
    this.d.people.push(p); return this.visit(p);
  }
  async signIn(name: unknown, password: unknown, who: string) {
    const n = String(name ?? '').trim().toLowerCase().slice(0, 60), key = `${who} ${n}`; if (this.guard.shut(key)) throw new Said(429, 'Too many wrong passwords. Wait a minute.');
    // As much work for a name that isn't there, so the time taken doesn't say which names are.
    const p = this.d.people.find(x => x.name.toLowerCase() === n), got = await scramble(String(password ?? '').slice(0, 200), p?.salt ?? 'nobody');
    if (!p || !timingSafeEqual(got, Buffer.from(p.hash, 'hex'))) { this.guard.missed(key); throw new Said(401, "That name and password don't go together."); }
    this.guard.passed(key); return this.visit(p);
  }
  private visit(p: Kept) { const token = randomBytes(32).toString('hex'), now = Date.now(); this.d.visits = [...this.d.visits.filter(v => v.until > now).slice(-500), { hash: short(token), person: p.id, until: now + DAYS }]; this.save(); return token; }
  who(token?: string): Person | undefined { if (!token) return undefined; const h = short(token), v = this.d.visits.find(x => x.hash === h && x.until > Date.now()), p = v && this.d.people.find(x => x.id === v.person); return p && open(p); }
  signOut(token?: string) { if (token) { const h = short(token); this.d.visits = this.d.visits.filter(v => v.hash !== h); this.save(); } }

  private rooms(v: unknown): Person['rooms'] { return v === 'all' ? 'all' : Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, 200) : []; }
  async add(x: { name?: unknown; password?: unknown; admin?: unknown; rooms?: unknown }) { const c = await this.check(x.name, x.password); this.d.people.push({ id: randomBytes(8).toString('hex'), admin: x.admin === true, rooms: x.admin === true ? 'all' : this.rooms(x.rooms), ...c }); this.save(); }
  /** A new password signs that person out everywhere. */
  async set(id: string, x: { password?: unknown; admin?: unknown; rooms?: unknown }) {
    const p = this.d.people.find(y => y.id === id); if (!p) throw new Said(404, 'That person is no longer on the list.');
    const c = x.password ? await this.check(p.name, x.password, id) : undefined, admin = typeof x.admin === 'boolean' ? x.admin : p.admin; if (!admin) this.last(p);
    Object.assign(p, c, { admin, rooms: admin ? 'all' : x.rooms !== undefined ? this.rooms(x.rooms) : p.rooms }); if (c) this.d.visits = this.d.visits.filter(v => v.person !== id); this.save();
  }
  remove(id: string) { const p = this.d.people.find(y => y.id === id); if (!p) return; this.last(p); this.d.people = this.d.people.filter(y => y !== p); this.d.visits = this.d.visits.filter(v => v.person !== id); this.save(); }
  private last(p: Kept) { if (p.admin && !this.d.people.some(x => x !== p && x.admin)) throw new Said(400, 'Somebody has to be able to manage people. Let another person do that first.'); }
}
export const may = (p: Person, room: string) => p.rooms === 'all' || p.rooms.includes(room);
