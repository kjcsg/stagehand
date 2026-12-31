// Sends what a slide, macro or control says to other equipment. Nothing waits for an answer; what goes wrong is told
// to the operator.
import dgram from 'node:dgram';
import net from 'node:net';
import type * as M from '../core/model.ts';
import { midiBytes } from '../core/commands.ts';
import { encodeOSC } from '../core/osc.ts';

/** A line held open to Onyx, so a cue goes out at once. It closes after a minute of quiet. */
class Onyx {
  private k?: net.Socket; private to = ''; private had = ''; private waiting: ((s: string) => void)[] = [];
  private line(host: string, port: number) {
    const to = `${host}:${port}`;
    if (this.k && !this.k.destroyed && this.to === to) return this.k;
    this.k?.destroy(); this.to = to; this.had = '';
    const k = net.connect({ host, port }); this.k = k;
    k.setEncoding('latin1'); k.setNoDelay(true); k.setTimeout(60_000, () => k.end());
    k.on('data', (d: string) => { this.had = (this.had + d).slice(-200_000); if (/(^|\n)\.\s*$/.test(this.had) || /^200 Welcome[^\n]*\r?\n?$/i.test(this.had)) this.settle(); });
    k.on('close', () => this.settle());
    return k;
  }
  private settle() { const s = this.had; if (/^200 Welcome[^\n]*\r?\n?$/i.test(s)) { this.had = ''; return; } this.had = ''; this.waiting.shift()?.(s); }
  say(host: string, port: number, words: string, wait = 3000): Promise<string> {
    return new Promise((ok, no) => {
      const k = this.line(host, port), fail = (e: Error) => { done(); this.k = undefined; k.destroy(); no(e); }, answer = (s: string) => { done(); ok(s); };
      const t = setTimeout(() => (k.connecting ? fail(new Error('it took too long to answer')) : answer(this.had)), wait);
      const done = () => { clearTimeout(t); k.off('error', fail); const i = this.waiting.indexOf(answer); if (i >= 0) this.waiting.splice(i, 1); };
      k.on('error', fail); this.waiting.push(answer);
      k.write(words + '\r\n');
    });
  }
}
const onyx = new Onyx();
/** Lines like "00012 - Walk in". */
export function cuelists(reply: string) {
  return reply.split(/\r?\n/).flatMap(l => { const m = /^\s*0*(\d+)\s*-+\s*(.+?)\s*$/.exec(l); return m && !/^(unknown command|ok)\b/i.test(m[2]) ? [{ n: Number(m[1]), name: m[2] }] : []; });
}
export const askOnyx = (host: string, port: number, words: string) => onyx.say(host, port, words);

export function sendOut(a: M.Action, how: { midi: (port: string, bytes: number[]) => void; onyx: () => { host: string; port: number } | undefined; problem: (t: string) => void }) {
  const k = Object.keys(a)[0], v = a[k], at = `${v.host}:${v.port}`, clean = (s: unknown) => String(s ?? '').replace(/[\r\n]+/g, ' '), good = (p: number) => Number.isInteger(p) && p > 0 && p < 65536;
  if (k === 'sendMIDI') return how.midi(String(v.port ?? ''), midiBytes(v));
  if (k === 'http') {
    if (!/^https?:\/\//i.test(v.url ?? '')) return how.problem(`"${v.url}" isn't a web address.`);
    const method = (v.method || 'GET').toUpperCase(), body = v.body && !['GET', 'HEAD'].includes(method) ? v.body : undefined;
    return void fetch(v.url, { method, body, signal: AbortSignal.timeout(10_000), ...(body ? { headers: { 'content-type': /^\s*[[{]/.test(body) ? 'application/json' : 'text/plain' } } : {}) }).then(r => { if (!r.ok) how.problem(`${v.url} answered with an error (${r.status}).`); }, () => how.problem(`${v.url} couldn't be reached.`));
  }
  if (v.device === 'onyx') {
    // The address is looked up now, so moving the lighting computer doesn't mean changing every slide.
    const to = how.onyx() ?? (v.host ? { host: v.host, port: v.port } : undefined);
    if (!to) return how.problem("Onyx isn't set up. Add its address in Settings, Devices.");
    return void onyx.say(to.host, to.port, clean(v.text)).then(r => { if (/not found|unknown command/i.test(r)) how.problem(`Onyx didn't know "${v.text}".`); }, e => how.problem(`Onyx couldn't be reached at ${to.host}:${to.port}: ${e.message}`));
  }
  if (!v.host || !good(v.port)) return how.problem(`${at} isn't an address something can be sent to.`);
  if (k === 'sendUDP' || k === 'sendOSC') {
    const s = dgram.createSocket('udp4'), d = k === 'sendUDP' ? Buffer.from(String(v.text ?? '')) : encodeOSC(v.address || '/', v.args ?? []);
    s.on('error', e => { how.problem(`Couldn't send to ${at}: ${e.message}`); s.close(); });
    return void s.send(d, v.port, v.host, e => { if (e) how.problem(`Couldn't send to ${at}: ${e.message}`); try { s.close(); } catch { /* closed by the error */ } });
  }
  const c = net.connect({ host: v.host, port: v.port }, () => c.end(clean(k === 'sendTCP' ? v.text : v.command) + '\r\n'));
  c.setTimeout(5000, () => { how.problem(`${at} didn't answer.`); c.destroy(); }); c.on('error', e => how.problem(`Couldn't send to ${at}: ${e.message}`)); c.resume();
}
