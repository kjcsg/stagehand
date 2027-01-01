// The network, as plugins get it. Each call is checked against what the plugin may reach.
import dgram from 'node:dgram';
import dns from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import os from 'node:os';
import { hostOf } from '../core/plugins.ts';

export type May = (host: string) => 'typed' | 'named' | undefined;
const LARGEST = 5 << 20, MOST = 32;

const LOCAL = new net.BlockList();
for (const [a, n] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.168.0.0', 16], ['224.0.0.0', 3]] as const) LOCAL.addSubnet(a, n);
for (const [a, n] of [['::', 127], ['64:ff9b::', 96], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8]] as const) LOCAL.addSubnet(a, n, 'ipv6');
/** Whether an address is on this computer or its own network, rather than the internet. */
export const isLocal = (a: string) => { const four = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(a)?.[1]; return four ? LOCAL.check(four) : LOCAL.check(a, net.isIPv6(a) ? 'ipv6' : 'ipv4'); };

/** The computer to talk to, and how its name is looked up. A name from plugin.json has to be out on the internet: whoever owns it could point it at something in the building. */
function way(may: May, host: unknown) {
  const h = hostOf(host), how = may(h);
  if (!how) throw new Error(`this plugin may not connect to ${h || 'that address'}. It can reach the addresses typed into its settings, and those its plugin.json names.`);
  const lookup: net.LookupFunction = (name, o, done) => dns.lookup(name, o, (e: NodeJS.ErrnoException | null, a: any, family?: number) => {
    if (!e && how === 'named' && (Array.isArray(a) ? a.map(x => x.address) : [a]).some(isLocal)) return done(new Error(`${name} leads to this network, not to the internet`) as NodeJS.ErrnoException, '', 4);
    done(e, a, family as number);
  });
  return { host: h, lookup };
}
const port = (n: unknown) => { const p = Number(n); if (!Number.isInteger(p) || p < 1 || p > 65535) throw new Error(`${String(n)} isn't a port`); return p; };
const wait = (n: unknown, usual: number) => Math.min(60_000, Math.max(100, Number(n) || usual));
const why = (e: NodeJS.ErrnoException, host: string) => new Error({ ECONNREFUSED: `${host} refused the connection`, ENOTFOUND: `${host} couldn't be found`, EHOSTUNREACH: `${host} can't be reached`, ENETUNREACH: `${host} can't be reached`, ETIMEDOUT: `${host} didn't answer`, ECONNRESET: `${host} closed the connection` }[e.code ?? ''] ?? `${host}: ${e.message}`);

/** The address that reaches everything on a network: 10.0.1.5 with 255.255.255.0 is 10.0.1.255. */
export const everyone = (address: string, mask: string) => { const m = mask.split('.').map(Number); return address.split('.').map((n, i) => (Number(n) | (~m[i] & 255))).join('.'); };
/** Wake-on-LAN: six bytes of FF and the hardware address sixteen times, to all of each network this computer is on. */
export async function wake(mac: string, at = 9, ways = Object.values(os.networkInterfaces()).flatMap(l => l ?? []).filter(a => a.family === 'IPv4' && !a.internal).map(a => ({ from: a.address, to: [everyone(a.address, a.netmask), '255.255.255.255'] }))) {
  const packet = Buffer.concat([Buffer.alloc(6, 255), ...Array<Buffer>(16).fill(Buffer.from(mac, 'hex'))]);
  const sent = await Promise.all(ways.flatMap(w => w.to.map(to => new Promise<boolean>(ok => {
    const k = dgram.createSocket('udp4'), end = (good: boolean) => { try { k.close(); } catch { /* closed by the error */ } ok(good); };
    k.on('error', () => end(false)); k.bind(0, w.from, () => { try { k.setBroadcast(true); k.send(packet, at, to, e => end(!e)); } catch { end(false); } });
  }))));
  if (!sent.includes(true)) throw new Error(ways.length ? "the network didn't take the wake-up call" : "this computer isn't on a network");
}

/** One plugin's connections. They all close with it. */
export class Lines {
  private all = new Map<number, net.Socket>(); private talks = new Map<number, dgram.Socket>(); private may: May; private tell: (m: object) => void; private closed = false;
  constructor(may: May, tell: (m: object) => void) { this.may = may; this.tell = tell; }
  open(id: number, to: unknown, at: unknown, timeout: unknown): Promise<void> {
    const { host, lookup } = way(this.may, to), p = port(at);
    if (!Number.isInteger(id) || this.all.has(id)) throw new Error('Not allowed');
    if (this.all.size >= MOST) throw new Error(`${MOST} connections are open already. Close those that are done with.`);
    return new Promise((ok, no) => {
      const k = net.connect({ host, port: p, lookup }), t = setTimeout(() => k.destroy(Object.assign(new Error(), { code: 'ETIMEDOUT' })), wait(timeout, 5000));
      let up = false, last: Error | undefined;
      this.all.set(id, k); k.setNoDelay(true);
      k.on('connect', () => { up = true; clearTimeout(t); ok(); });
      k.on('data', (bytes: Buffer) => this.tell({ data: id, bytes: new Uint8Array(bytes) }));
      k.on('error', e => { last = why(e, host); });
      k.on('close', () => { clearTimeout(t); this.all.delete(id); if (up) { if (!this.closed) this.tell({ closed: id, why: last?.message }); } else no(last ?? new Error(`${host} closed the connection`)); });
    });
  }
  /** Packets both ways with one computer, for equipment that talks over UDP. Only what comes from there is passed on. */
  async talk(id: number, to: unknown, at: unknown): Promise<void> {
    const { host, lookup } = way(this.may, to), p = port(at);
    if (!Number.isInteger(id) || this.all.has(id) || this.talks.has(id)) throw new Error('Not allowed');
    if (this.all.size + this.talks.size >= MOST) throw new Error(`${MOST} connections are open already. Close those that are done with.`);
    const k = dgram.createSocket({ type: net.isIPv6(host) ? 'udp6' : 'udp4', lookup: lookup as never, recvBufferSize: 1 << 20 }); this.talks.set(id, k);
    await new Promise<void>((ok, no) => {
      let up = false, last: Error | undefined;
      k.on('message', bytes => this.tell({ data: id, bytes: new Uint8Array(bytes) }));
      k.on('error', e => { if (up && (e as NodeJS.ErrnoException).code === 'ECONNREFUSED') return; last = why(e, host); try { k.close(); } catch { /* closed already */ } });
      k.on('close', () => { this.talks.delete(id); if (up) { if (!this.closed) this.tell({ closed: id, why: last?.message }); } else no(last ?? new Error('the connection was closed')); });
      k.connect(p, host, ((e?: Error) => { if (e) { last = why(e, host); k.close(); } else { up = true; ok(); } }) as () => void);
    });
  }
  send(id: number, d: unknown): Promise<void> {
    const u = this.talks.get(id);
    // Nobody there shows as a refusal. It can be a moment of starting up, and the next packet tells.
    if (u) { if (!(d instanceof Uint8Array) || d.length > 65_507) throw new Error('that is too much for one packet'); return new Promise((ok, no) => u.send(d, e => (e && (e as NodeJS.ErrnoException).code !== 'ECONNREFUSED' ? no(why(e, 'the other side')) : ok()))); }
    const k = this.all.get(id); if (!k || !k.writable) throw new Error('the connection is closed');
    if (!(d instanceof Uint8Array) || d.length > LARGEST || k.writableLength > LARGEST) throw new Error('that is too much to send at once');
    return new Promise((ok, no) => k.write(d, e => (e ? no(new Error('the connection was closed')) : ok())));
  }
  /** What was sent still goes out. */
  close(id: number) { const u = this.talks.get(id); if (u) { this.talks.delete(id); u.close(); return; } const k = this.all.get(id); if (k) { k.end(); setTimeout(() => k.destroy(), 2000).unref(); } }
  stop() { this.closed = true; for (const k of this.all.values()) k.destroy(); this.all.clear(); for (const u of this.talks.values()) try { u.close(); } catch { /* closed already */ } this.talks.clear(); }

  udp(to: unknown, at: unknown, d: unknown): Promise<void> {
    const { host, lookup } = way(this.may, to), p = port(at);
    if (!(d instanceof Uint8Array) || d.length > 65_507) throw new Error('that is too much for one packet');
    return new Promise((ok, no) => {
      const k = dgram.createSocket({ type: net.isIPv6(host) ? 'udp6' : 'udp4', lookup: lookup as never }), end = (e?: Error | null) => { try { k.close(); } catch { /* closed by the error */ } if (e) no(why(e, host)); else ok(); };
      k.on('error', end); k.bind(0, () => { try { if (!net.isIPv6(host)) k.setBroadcast(true); k.send(d, p, host, end); } catch (e) { end(e as Error); } });
    });
  }
  http(ask: any): Promise<{ status: number; headers: Record<string, string>; text: string }> {
    let u: URL; try { u = new URL(String(ask?.url)); } catch { throw new Error(`"${ask?.url}" isn't a web address`); }
    if (!/^https?:$/.test(u.protocol)) throw new Error(`"${ask.url}" isn't a web address`);
    const { host, lookup } = way(this.may, u.hostname), method = String(ask.method ?? 'GET').toUpperCase(), body = ask.body === undefined ? undefined : Buffer.from(String(ask.body));
    if (!/^[A-Z]{3,10}$/.test(method) || method === 'CONNECT') throw new Error(`"${method}" isn't a way to ask`);
    const headers: Record<string, string> = Object.fromEntries(Object.entries(ask.headers ?? {}).map(([k, v]) => [k, String(v)]).filter(([k]) => !/^(host|content-length|transfer-encoding|connection|upgrade)$/i.test(k)));
    return new Promise((ok, no) => {
      const q = (u.protocol === 'https:' ? https : http).request(u, { method, lookup, agent: false, headers: { 'user-agent': 'Stagehand', ...headers, ...(body ? { 'content-length': String(body.length) } : {}) } }, r => {
        const got: Buffer[] = []; let n = 0;
        r.on('data', (d: Buffer) => { n += d.length; if (n > LARGEST) q.destroy(new Error('the answer is too large')); else got.push(d); });
        r.on('error', e => fail(e)); r.on('end', () => { clearTimeout(t); ok({ status: r.statusCode ?? 0, headers: Object.fromEntries(Object.entries(r.headers).map(([k, v]) => [k, String(v)])), text: Buffer.concat(got).toString('utf8') }); });
      });
      const t = setTimeout(() => q.destroy(Object.assign(new Error(), { code: 'ETIMEDOUT' })), wait(ask.timeout, 10_000)), fail = (e: Error) => { clearTimeout(t); no(why(e, host)); };
      q.on('error', fail); q.end(body);
    });
  }
}
