// Which media files a library uses.
import type { MediaRef } from './model.ts';

/** Every picture, video and sound mentioned anywhere in some library data. */
export function mediaIn(data: unknown, out: MediaRef[] = []): MediaRef[] {
  if (Array.isArray(data)) for (const x of data) mediaIn(x, out);
  else if (data && typeof data === 'object') {
    const o = data as Record<string, unknown>;
    if (typeof o.path === 'string' && typeof o.kind === 'string' && o.path && !['color', 'camera', 'ndi', 'window'].includes(o.kind)) out.push(o as unknown as MediaRef);
    for (const v of Object.values(o)) mediaIn(v, out);
  }
  return out;
}
/** The pictures and videos among these files and uses that aren't listed yet, each once. */
export function unlisted(listed: MediaRef[], files: string[], used: MediaRef[]): string[] {
  const same = (p: string) => p.replace(/\\/g, '/').toLowerCase(), have = new Set(listed.map(m => same(m.path)));
  return [...files, ...used.map(m => m.path)].filter(p => { const k = same(p); return !have.has(k) && have.add(k); });
}
const last = (p: string) => p.split(/[\\/]/).pop()!.toLowerCase();
/** Files nothing mentions. Any text that ends in a file's name counts as a mention, so a doubtful file is kept. */
export function unused(files: string[], data: unknown): string[] {
  const named = new Set<string>(), walk = (v: unknown) => { if (typeof v === 'string') { named.add(last(v)); try { named.add(last(decodeURIComponent(v))); } catch { /* not an address */ } } else if (v && typeof v === 'object') Object.values(v).forEach(walk); };
  walk(data);
  return files.filter(f => !named.has(last(f)));
}

/** Every file something here uses, each once: media, pictures on slides and logos. */
export function filesIn(data: unknown): string[] {
  const out = new Set(mediaIn(data).map(m => m.path)), walk = (v: unknown) => { if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) if ((k === 'imagePath' || k === 'logoPath') && typeof x === 'string' && x) out.add(x); else walk(x); };
  walk(data); return [...out];
}
/** Whether a file is somewhere else than in this folder. */
export function isOutside(dir: string, p: string) { const n = (s: string) => s.replace(/\\/g, '/').replace(/\/+$/, '').normalize('NFC').toLowerCase(); return !n(p).startsWith(n(dir) + '/'); }
/** The same things with files at their new places. What doesn't change stays the very same object. */
export function moved<T>(v: T, to: Map<string, string>): T {
  if (typeof v === 'string') return (to.get(v) ?? v) as T;
  if (Array.isArray(v)) { const n = v.map(x => moved(x, to)); return n.some((x, i) => x !== v[i]) ? (n as T) : v; }
  if (v && typeof v === 'object') { let n: Record<string, unknown> | undefined; const old = v as Record<string, unknown>; for (const [k, x] of Object.entries(v)) { const y = moved(x, to); if (y !== x) (n ??= { ...old })[k] = y; } return (n as T) ?? v; }
  return v;
}
