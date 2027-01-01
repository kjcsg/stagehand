// What a plugin is given, made on top of the one line it has to the app. It runs in the plugin's own shut-in page, so
// nothing here is trusted: the app checks again whatever is asked for.
import type { Connection, Datagrams, PanelRow, Stagehand, Values } from '../../../plugins/stagehand.d.ts';

export interface Line { call(name: string, ...args: unknown[]): Promise<any>; on(f: (m: any) => void): void }
type Work = (v: any) => unknown;
const text = (e: unknown) => String((e as Error)?.message ?? e).replace(/^Error invoking remote method '\w+': (Error: )?/, '');

export function makeStagehand(line: Line): { stagehand: Stagehand; begin(first: { settings: Values }): void } {
  let settings: Values = {}, serial = 0;
  const actions = new Map<string, Work>(), buttons = new Map<string, Work>(), onSettings: Work[] = [], onLive: Work[] = [], open = new Map<number, { data(b: Uint8Array): void; closed(why?: string): void }>();
  const call = (name: string, ...a: unknown[]) => line.call(name, ...a).catch(e => { throw new Error(text(e)); });
  const log = (...w: unknown[]) => void call('log', w.map(x => (x instanceof Error ? x.stack ?? x.message : typeof x === 'string' ? x : JSON.stringify(x))).join(' ')).catch(() => {});
  /** One of its own functions going wrong is noted, and the rest goes on. */
  const tell = (l: Work[], v: unknown) => { for (const f of l) void (async () => f(v))().catch(log); };
  const bytes = (d: string | Uint8Array, as?: string) => (typeof d !== 'string' ? new Uint8Array(d) : as === 'latin1' ? Uint8Array.from(d, c => c.charCodeAt(0) & 255) : new TextEncoder().encode(d));
  line.on(m => {
    if (m.settings) { settings = m.settings; tell(onSettings, settings); }
    else if (m.live) tell(onLive, m.live);
    else if (m.data) open.get(m.data)?.data(m.bytes);
    else if (m.closed) open.get(m.closed)?.closed(m.why);
    else if (m.work) void (async () => { const f = (m.kind === 'action' ? actions : buttons).get(m.id); if (!f) throw new Error(`it has nothing for "${m.id}" yet`); await f(m.value); })().then(() => call('done', m.work), e => { log(e); return call('done', m.work, text(e) || 'it failed'); }).catch(() => {});
  });

  async function connect({ host, port, encoding = 'utf8', timeout = 5000 }: Parameters<Stagehand['connect']>[0]): Promise<Connection> {
    const id = ++serial, empty = () => (encoding === 'bytes' ? new Uint8Array() : ''), decode = encoding === 'utf8' ? new TextDecoder() : undefined, heard: Work[] = [], over: (() => void)[] = [];
    let had: any = empty(), ended: string | undefined, waiting: (() => void) | undefined;
    const join = (a: any, b: any) => { if (typeof a === 'string') return a + b; const r = new Uint8Array(a.length + b.length); r.set(a); r.set(b, a.length); return r; };
    open.set(id, {
      data(b) { const d = encoding === 'bytes' ? b : decode ? decode.decode(b, { stream: true }) : Array.from(b, c => String.fromCharCode(c)).join(''); if (heard.length) { tell(heard, d); return; } had = join(had, d); if (had.length > 1 << 22) had = had.slice(-(1 << 22)); waiting?.(); },
      closed(why) { open.delete(id); ended = why || 'the connection was closed'; waiting?.(); tell(over, undefined); },
    });
    try { await call('open', id, host, port, timeout); } catch (e) { open.delete(id); throw e; }
    const take = (until?: string) => {
      if (until === undefined) { if (!had.length) return undefined; const r = had; had = empty(); return r; }
      const mark = encoding === 'bytes' ? bytes(until) : until, at = typeof had === 'string' ? had.indexOf(until) : had.findIndex((_: number, i: number) => i + mark.length <= had.length && [...mark as Uint8Array].every((c, k) => had[i + k] === c));
      if (at < 0) return undefined; const r = had.slice(0, at); had = had.slice(at + mark.length); return r;
    };
    return {
      send: d => call('send', id, bytes(d, encoding)),
      read: ({ until, timeout: wait = timeout } = {}) => new Promise((ok, no) => {
        if (waiting) return no(new Error('this connection is being read already'));
        const end = () => { clearTimeout(t); waiting = undefined; }, look = () => { const r = take(until); if (r !== undefined) { end(); ok(r); } else if (ended) { end(); no(new Error(ended)); } };
        const t = setTimeout(() => { end(); no(new Error(`${host} didn't answer in time`)); }, wait);
        waiting = look; look();
      }),
      onData(f) { heard.push(f); if (had.length) { const r = had; had = empty(); tell([f], r); } },
      onClose(f) { if (ended) tell([f], undefined); else over.push(f); },
      close() { void call('close', id).catch(() => {}); },
    };
  }

  async function datagrams({ host, port }: Parameters<Stagehand['datagrams']>[0]): Promise<Datagrams> {
    const id = ++serial, heard: Work[] = [], over: (() => void)[] = []; let early: Uint8Array[] = [], ended = false;
    open.set(id, { data(b) { if (heard.length) tell(heard, b); else if (early.push(b) > 1000) early.shift(); }, closed() { open.delete(id); ended = true; tell(over, undefined); } });
    try { await call('talk', id, host, port); } catch (e) { open.delete(id); throw e; }
    return {
      send: d => call('send', id, bytes(d)), onData(f) { heard.push(f); const l = early; early = []; for (const b of l) tell([f], b); }, onClose(f) { if (ended) tell([f], undefined); else over.push(f); },
      close() { open.delete(id); void call('close', id).catch(() => {}); },
    };
  }

  const stagehand: Stagehand = {
    get settings() { return settings; },
    onSettings: f => void onSettings.push(f), onLive: f => { onLive.push(f); void call('live').then(v => tell([f], v), log); },
    action: (id, f) => void actions.set(id, f), button: (id, f) => void buttons.set(id, f),
    panel: (rows: PanelRow[]) => void call('panel', JSON.parse(JSON.stringify(rows ?? []))).catch(log), offer: (list, l) => void call('offer', String(list), JSON.parse(JSON.stringify(l ?? []))).catch(log), say: t => void call('say', String(t)).catch(log), log,
    save: v => call('save', JSON.stringify(v) ?? 'null'), load: () => call('load').then(t => (t === undefined ? undefined : JSON.parse(t))),
    wake: mac => call('wake', mac),
    connect, datagrams, udp: ({ host, port, data }) => call('udp', host, port, bytes(data)), http: ask => call('http', { ...ask }), hash: (kind, t) => call('hash', kind, t),
    live: () => call('live'), library: () => call('library'), run: c => call('run', c),
  };
  return { stagehand: Object.freeze(stagehand), begin(first) { settings = first.settings; } };
}
