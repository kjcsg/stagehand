// Ways in from outside the app: the remote page for phones, text over TCP and UDP, OSC and RossTalk. Each is off until
// it is turned on. Text, OSC and RossTalk have no password, so they answer only this computer unless others are let
// in; the remote answers other computers only once it has a password.
import http from 'node:http';
import net from 'node:net';
import dgram from 'node:dgram';
import os from 'node:os';
import { createHash, timingSafeEqual } from 'node:crypto';
import type { Control, ControlState } from '../core/api.ts';
import { rossTrigger, type Trigger } from '../core/commands.ts';
import { decodeOSC, isRelease, oscCommands } from '../core/osc.ts';

export const PORTS = { http: 57133, tcp: 57130, udp: 57131, osc: 57132, ross: 7788 };
export type Service = keyof typeof PORTS;
const SERVICES = Object.keys(PORTS) as Service[];
const LONGEST = 64 << 10;

export interface ControlDeps {
  settings: () => Control; password: () => string | undefined;
  /** Runs words, or a trigger; says whether anything knew what to do with them. */
  run: (words: string, source: string) => boolean | Promise<boolean>; trigger: (t: Trigger, source: string) => boolean;
  /** Answers the remote's questions; undefined when there is no such thing. */
  read: (what: string, q: URLSearchParams) => unknown;
  page: (name: 'remote' | 'stage') => string;
  changed: () => void;
}

/** "::ffff:192.168.1.20%eth0" is 192.168.1.20. */
export const address = (raw = '') => raw.trim().toLowerCase().replace(/%.*$/, '').replace(/^\[|\]$/g, '').replace(/^::ffff:(?=\d+\.)/, '');
export const isHere = (a: string) => a === '::1' || a === 'localhost' || /^127\./.test(a);
export const addresses = () => Object.values(os.networkInterfaces()).flatMap(l => (l ?? []).filter(a => a.family === 'IPv4' && !a.internal && !a.address.startsWith('169.254.')).map(a => a.address));

/** Slows down guessing: five wrong passwords in a minute shut that address out for a minute. */
export class Guard {
  private misses = new Map<string, number[]>(); private until = new Map<string, number>();
  shut(who: string, now = Date.now()) { return (this.until.get(who) ?? 0) > now; }
  missed(who: string, now = Date.now()) {
    const l = [...(this.misses.get(who) ?? []).filter(t => now - t < 60_000), now];
    if (l.length >= 5) { this.until.set(who, now + 60_000); this.misses.delete(who); } else this.misses.set(who, l);
    if (this.misses.size > 500) this.misses.clear();
  }
  passed(who: string) { this.misses.delete(who); }
}
const same = (a: string, b: string) => { const h = (s: string) => createHash('sha256').update(s).digest(); return timingSafeEqual(h(a), h(b)); };

/** What only a web page from somewhere else would send. Without this, any site open in a browser here could press Next. */
export function fromElsewhere(h: http.IncomingHttpHeaders): boolean {
  const host = (h.host ?? '').toLowerCase(), name = host.startsWith('[') ? host.slice(1, host.indexOf(']')) : host.replace(/:\d+$/, ''), mine = os.hostname().toLowerCase();
  if (name && !(name === 'localhost' || net.isIP(name) || name === mine || name.endsWith('.local') || name.startsWith(mine + '.'))) return true;
  if (h.origin && h.origin.toLowerCase() !== `http://${host}`) return true;
  return ['cross-site', 'same-site'].includes(String(h['sec-fetch-site'] ?? ''));
}

export class ControlServer {
  private open = new Map<Service, { key: string; close: () => void }>();
  private notes: Partial<Record<Service, string>> = {};
  private recent: ControlState['recent'] = [];
  private guard = new Guard();
  private deps: ControlDeps;
  constructor(deps: ControlDeps) { this.deps = deps; }

  state(): ControlState { return { notes: this.notes, recent: this.recent, addresses: addresses(), host: os.hostname() }; }
  /** Notes something that came in, for the list in Settings. */
  told(source: string, text: string, ok: boolean) { this.recent = [...this.recent.slice(-39), { at: Date.now(), source, text: text.slice(0, 200), ok }]; this.deps.changed(); }
  private note(s: Service, t: string) { this.notes = { ...this.notes, [s]: t }; this.deps.changed(); }

  /** Starts, stops and moves each one until they match the settings. */
  apply() {
    const c = this.deps.settings(), pass = !!this.deps.password();
    for (const s of SERVICES) {
      const on = !!c[s]?.on, port = c[s]?.port || PORTS[s], wide = s === 'http' ? pass : !!c.others, key = JSON.stringify([port, wide, s === 'http' ? this.deps.password() : c.hosts]), was = this.open.get(s);
      if (was && (!on || was.key !== key)) { was.close(); this.open.delete(s); }
      if (!on) { if (this.notes[s]) this.note(s, ''); continue; }
      if (this.open.has(s)) continue;
      const host = wide ? '0.0.0.0' : '127.0.0.1', bad = (e: NodeJS.ErrnoException) => { this.open.get(s)?.close(); this.open.delete(s); this.note(s, e.code === 'EADDRINUSE' ? `Another program is using port ${port}. Choose a different one.` : `Couldn't start: ${e.message}`); };
      const up = () => this.note(s, wide ? 'On' : 'On, for this computer only');
      this.open.set(s, { key, close: s === 'http' ? this.web(port, host, up, bad) : s === 'udp' || s === 'osc' ? this.packets(s, port, host, up, bad) : this.lines(s, port, host, up, bad) });
    }
  }
  stop() { for (const o of this.open.values()) o.close(); this.open.clear(); }

  private welcome(raw?: string) {
    const c = this.deps.settings(), a = address(raw), list = (c.hosts ?? []).map(address).filter(Boolean);
    return isHere(a) || addresses().includes(a) || (!!c.others && (!list.length || list.includes(a)));
  }
  private async words(line: string, source: string) { const ok = await this.deps.run(line, source); this.told(source, line, ok); return ok; }

  private lines(s: 'tcp' | 'ross', port: number, host: string, up: () => void, bad: (e: Error) => void) {
    const all = new Set<net.Socket>(), source = s === 'tcp' ? 'TCP' : 'RossTalk';
    const server = net.createServer(k => {
      if (!this.welcome(k.remoteAddress) || all.size >= 32) return k.destroy();
      let had = ''; all.add(k); k.setEncoding('utf8');
      k.on('close', () => all.delete(k)); k.on('error', () => k.destroy());
      let turn = Promise.resolve();
      k.on('data', (d: string) => {
        had += d;
        if (had.length > LONGEST) return k.destroy();
        const l = had.split(/\r\n|\r|\n/); had = l.pop()!;
        for (const line of l.map(x => x.trim()).filter(Boolean)) turn = turn.then(async () => {
          const t = s === 'ross' ? rossTrigger(line) : undefined, ok = t ? this.deps.trigger(t, source) : await this.words(line, source);
          if (t) this.told(source, line, ok);
          if (s === 'tcp' && !k.destroyed) k.write(ok ? 'OK\r\n' : 'ERR unknown command\r\n');
        }).catch(() => {});
      });
    });
    server.on('error', bad); server.listen(port, host, up);
    return () => { all.forEach(k => k.destroy()); server.close(); };
  }

  private packets(s: 'udp' | 'osc', port: number, host: string, up: () => void, bad: (e: Error) => void) {
    const k = dgram.createSocket('udp4');
    k.on('error', bad);
    k.on('message', (d, from) => {
      if (!this.welcome(from.address)) return;
      if (s === 'udp') { for (const l of d.toString('utf8').split(/[\r\n]+/).map(x => x.trim()).filter(Boolean).slice(0, 20)) void this.words(l, 'UDP').catch(() => {}); return; }
      for (const m of decodeOSC(d)) {
        if (isRelease(m)) continue;
        void (async () => {
          let ok = this.deps.trigger({ osc: { _0: m.address } }, 'OSC');
          for (const c of oscCommands(m)) { if (ok) break; ok = await this.deps.run(c, 'OSC'); }
          this.told('OSC', [m.address, ...m.args].join(' '), ok);
        })().catch(() => {});
      }
    });
    k.bind(port, host, up);
    return () => { try { k.close(); } catch { /* it never opened */ } };
  }

  private web(port: number, host: string, up: () => void, bad: (e: Error) => void) {
    const server = http.createServer((q, r) => void this.answer(q, r).catch(() => { if (!r.headersSent) r.writeHead(500); r.end(); }));
    server.requestTimeout = 10_000; server.maxConnections = 200;
    server.on('error', bad); server.listen(port, host, up);
    return () => { server.closeAllConnections(); server.close(); };
  }
  private async answer(q: http.IncomingMessage, r: http.ServerResponse) {
    const send = (code: number, body: string, type = 'application/json') => { r.writeHead(code, { 'content-type': `${type}; charset=utf-8`, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY', 'referrer-policy': 'no-referrer', ...(type === 'text/html' ? { 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; img-src data:; base-uri 'none'; form-action 'none'" } : {}) }); r.end(q.method === 'HEAD' ? undefined : body); };
    const no = (code: number, error: string) => send(code, JSON.stringify({ ok: false, error })), url = new URL(q.url ?? '/', 'http://x'), at = url.pathname.replace(/(.)\/+$/, '$1'), who = address(q.socket.remoteAddress);
    if (fromElsewhere(q.headers)) return no(403, 'refused');
    if (!['GET', 'HEAD', 'POST'].includes(q.method ?? '')) return no(405, 'not allowed');
    if (at === '/' || at === '/remote') return send(200, this.deps.page('remote'), 'text/html');
    if (at === '/stage') return send(200, this.deps.page('stage'), 'text/html');
    if (!at.startsWith('/api/')) return no(404, 'not found');
    const pass = this.deps.password();
    if (!pass && !isHere(who)) return no(401, 'set a password first');
    if (pass) {
      if (this.guard.shut(who)) return no(429, 'too many wrong passwords');
      const given = String(q.headers['x-password'] ?? '');
      let clear = given; try { clear = decodeURIComponent(given); } catch { /* sent as it is */ }
      if (!same(clear, pass) && !same(given, pass)) { if (given) this.guard.missed(who); return no(401, 'password'); }
      this.guard.passed(who);
    }
    if (at === '/api/command') {
      let text = url.searchParams.get('c') ?? '';
      if (q.method === 'POST' && !text) for await (const d of q) { text += d; if (text.length > LONGEST) return no(413, 'too long'); }
      const lines = text.split(/[\r\n]+/).map(x => x.trim()).filter(Boolean);
      if (!lines.length) return no(400, 'no command');
      let ok = true;
      for (const l of lines) ok = (await this.words(l, 'Remote')) && ok;
      return ok ? send(200, '{"ok":true}') : no(400, 'unknown command');
    }
    const found = this.deps.read(at.slice(5), url.searchParams);
    return found === undefined ? no(404, 'not found') : send(200, JSON.stringify(found));
  }
}
