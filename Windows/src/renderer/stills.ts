// The small copies that slides and media lists show in place of whole files. Each is made once, a few at a time, and
// what is on show now goes before what was asked for earlier.
import { useEffect, useState } from 'react';
import type { MediaRef } from '../core/model.ts';
import { call, mediaURL } from './bridge.ts';

const WIDE = 800, AT_ONCE = 6, VIDEOS = 3, PATIENCE = 30_000;
/** `whole` is for a file no small copy could be made of: it is shown as it is, or says it's missing. */
export interface Shown { src?: string; whole?: boolean; missing?: boolean }
const known = new Map<string, Shown>();
interface Job { key: string; path: string; video: boolean; at: number; id: string; for: Set<(s: Shown) => void>; on: boolean }
const jobs = new Map<string, Job>();

const soon = <T,>(p: Promise<T>) => new Promise<T>((ok, no) => { const t = setTimeout(() => no(new Error('too slow')), PATIENCE); p.then(ok, no).finally(() => clearTimeout(t)); });
const when = (e: HTMLElement, what: string) => new Promise<void>((ok, no) => { e.addEventListener(what, () => ok(), { once: true }); e.addEventListener('error', () => no(new Error('unreadable')), { once: true }); });
async function small(from: Blob | HTMLVideoElement) {
  const b = await createImageBitmap(from, { resizeWidth: WIDE, resizeQuality: 'medium' });
  const c = new OffscreenCanvas(b.width, b.height); c.getContext('2d')!.drawImage(b, 0, 0); b.close();
  return new Uint8Array(await (await c.convertToBlob({ type: 'image/webp', quality: 0.85 })).arrayBuffer());
}
/** Read and worked out away from the window's own thread, so nothing in it stutters meanwhile. */
async function picture(j: Job) {
  const r = await fetch(mediaURL(j.path), { signal: AbortSignal.timeout(PATIENCE * 2) }); if (!r.ok) throw new Error('unreadable');
  return small(await r.blob());
}
async function moment(j: Job) {
  const v = document.createElement('video'); v.crossOrigin = 'anonymous'; v.muted = true; v.preload = 'auto';
  try {
    const ready = when(v, 'loadeddata'); v.src = mediaURL(j.path); await soon(ready);
    const at = Math.min(j.at, Math.max(0, (Number.isFinite(v.duration) ? v.duration : j.at) - 0.05));
    if (Math.abs(v.currentTime - at) > 0.01) { const there = when(v, 'seeked'); v.currentTime = at; await soon(there); }
    return await small(v);
  } finally { v.removeAttribute('src'); v.load(); }
}
const tell = (j: Job, s: Shown) => { jobs.delete(j.key); known.set(j.key, s); j.for.forEach(f => f(s)); };
function next() {
  const on = [...jobs.values()].filter(j => j.on); let free = AT_ONCE - on.length, videos = VIDEOS - on.filter(j => j.video).length;
  for (const j of [...jobs.values()].reverse()) {
    if (free < 1) return; if (j.on || (j.video && videos < 1)) continue;
    j.on = true; free--; if (j.video) videos--;
    void (async () => {
      try { const b = await (j.video ? moment(j) : picture(j)); await call('keepStill', j.id, b); tell(j, { src: `media://still/${j.id}` }); } catch { tell(j, { whole: true }); }
      next();
    })();
  }
}

/** The small copy of a picture or video; nothing yet while it is being looked for or made. */
export function useStill(m: MediaRef, at: number, on: boolean): Shown {
  const video = m.kind === 'video', key = `${video ? at : ''}|${m.path}`, [s, set] = useState<Shown & { key?: string }>({});
  useEffect(() => {
    if (!on) return;
    let live = true, mine: Job | undefined; const show = (x: Shown) => { if (live) set({ ...x, key }); };
    void call('still', m.path, video ? at : 0).then(r => {
      if (!live) return;
      if (r.is === 'missing') { known.delete(key); return show({ missing: true }); }
      const src = `media://still/${r.id}`, k = known.get(key);
      if (r.is === 'here') { known.set(key, { src }); return show({ src }); }
      if (k?.whole) return show(k);
      mine = jobs.get(key); if (mine) { mine.for.add(show); return; }
      jobs.set(key, (mine = { key, path: m.path, video, at, id: r.id, for: new Set([show]), on: false })); next();
    }, () => show({ whole: true }));
    // Nobody is waiting for it any more: what hasn't been started is left.
    return () => { live = false; if (mine) { mine.for.delete(show); if (!mine.on && !mine.for.size && jobs.get(key) === mine) jobs.delete(key); } };
  }, [key, on]);
  return on ? (s.key === key ? s : known.get(key) ?? {}) : {};
}
