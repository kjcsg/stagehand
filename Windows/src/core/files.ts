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
