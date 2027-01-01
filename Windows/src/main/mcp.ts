// The app's tools over the Model Context Protocol, for Claude Code. Only this computer can reach it, only with a word
// made up each time the app starts, and it isn't there until the AI is first used.
import { randomBytes, timingSafeEqual } from 'node:crypto';
import http from 'node:http';
import type { Tool } from '../core/aitools.ts';

type Any = any;
export interface MCPDeps { tools: () => Tool[]; version: string; run: (name: string, input: unknown) => Promise<{ text: string; failed?: boolean; picture?: string }> }
const same = (a: string, b: string) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };

export class MCP {
  readonly word = randomBytes(32).toString('hex');
  private server?: http.Server; private starting?: Promise<string>; private d: MCPDeps;
  constructor(d: MCPDeps) { this.d = d; }

  /** Its address, once it listens. */
  start(): Promise<string> {
    return (this.starting ??= new Promise((done, bad) => {
      const s = (this.server = http.createServer((q, r) => void this.answer(q, r).catch(() => { if (!r.headersSent) r.writeHead(400); r.end(); })));
      s.on('error', e => { this.starting = undefined; bad(e); });
      s.listen(0, '127.0.0.1', () => done(`http://127.0.0.1:${(s.address() as { port: number }).port}/mcp`));
    }));
  }
  stop() { this.server?.closeAllConnections(); this.server?.close(); this.server = undefined; this.starting = undefined; }

  private async answer(q: http.IncomingMessage, r: http.ServerResponse) {
    const no = (code: number) => { r.writeHead(code); r.end(); };
    // A web page can send requests here too, but not with the right word, nor without saying where it is from.
    if (q.headers.origin || !/^127\.0\.0\.1:\d+$/.test(q.headers.host ?? '') || !same(q.headers.authorization ?? '', `Bearer ${this.word}`)) return no(403);
    if (q.method !== 'POST') return no(405);
    let body = ''; q.setEncoding('utf8');
    for await (const d of q) { body += d; if (body.length > 8_000_000) return no(413); }
    let m: Any; try { m = JSON.parse(body); } catch { return no(400); }
    if (!m || typeof m !== 'object' || Array.isArray(m)) return no(400);
    if (m.id === undefined || !m.method) return no(202);
    const reply = (x: object) => JSON.stringify({ jsonrpc: '2.0', id: m.id, ...x });
    if (m.method !== 'tools/call') {
      const result = m.method === 'initialize' ? { protocolVersion: m.params?.protocolVersion ?? '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'screens', version: this.d.version } }
        : m.method === 'ping' ? {} : m.method === 'tools/list' ? { tools: this.d.tools().map(t => ({ name: t.name, description: t.description, inputSchema: t.input_schema })) } : undefined;
      r.writeHead(200, { 'content-type': 'application/json' });
      return void r.end(reply(result ? { result } : { error: { code: -32601, message: 'Not known here' } }));
    }
    // Someone may take a while to say yes, so the line is kept open.
    r.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' }); r.write(': waiting\n\n');
    const keep = setInterval(() => r.write(': waiting\n\n'), 10_000);
    try { const x = await this.d.run(String(m.params?.name), m.params?.arguments); r.end(`event: message\ndata: ${reply({ result: { content: [{ type: 'text', text: x.text }, ...(x.picture ? [{ type: 'image', data: x.picture, mimeType: 'image/jpeg' }] : [])], ...(x.failed ? { isError: true } : {}) } })}\n\n`); } finally { clearInterval(keep); }
  }
}
