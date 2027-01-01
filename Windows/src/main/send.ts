// Sends what a slide, macro or control says to other equipment. Nothing waits for an answer; what goes wrong is told
// to the operator.
import dgram from 'node:dgram';
import net from 'node:net';
import type * as M from '../core/model.ts';
import { midiBytes } from '../core/commands.ts';
import { encodeOSC } from '../core/osc.ts';

export function sendOut(a: M.Action, how: { midi: (port: string, bytes: number[]) => void; problem: (t: string) => void }) {
  const k = Object.keys(a)[0], v = a[k], at = `${v.host}:${v.port}`, clean = (s: unknown) => String(s ?? '').replace(/[\r\n]+/g, ' '), good = (p: number) => Number.isInteger(p) && p > 0 && p < 65536;
  if (k === 'sendMIDI') return how.midi(String(v.port ?? ''), midiBytes(v));
  if (k === 'http') {
    if (!/^https?:\/\//i.test(v.url ?? '')) return how.problem(`"${v.url}" isn't a web address.`);
    const method = (v.method || 'GET').toUpperCase(), body = v.body && !['GET', 'HEAD'].includes(method) ? v.body : undefined;
    return void fetch(v.url, { method, body, signal: AbortSignal.timeout(10_000), ...(body ? { headers: { 'content-type': /^\s*[[{]/.test(body) ? 'application/json' : 'text/plain' } } : {}) }).then(r => { if (!r.ok) how.problem(`${v.url} answered with an error (${r.status}).`); }, () => how.problem(`${v.url} couldn't be reached.`));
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
