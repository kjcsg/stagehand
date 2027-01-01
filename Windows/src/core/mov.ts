// Finds the pictures inside a MOV file, for the formats editors save with see-through parts and browsers can't play.
export type Read = (at: number, n: number) => Promise<Uint8Array>;
export interface MovVideo { codec: string; width: number; height: number; depth: number; /** Its colors were already mixed with black. */ mixed: boolean; frames: { at: number; size: number; time: number; long: number }[]; sound: boolean }

/** What can be turned into something playable. */
export const TURNS: Record<string, string> = { 'rle ': 'QuickTime Animation', ap4h: 'ProRes 4444', ap4x: 'ProRes 4444 XQ', apch: 'ProRes 422 HQ', apcn: 'ProRes 422', apcs: 'ProRes 422 LT', apco: 'ProRes 422 Proxy', 'png ': 'PNG video' };

const view = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.byteLength), name = (b: Uint8Array, at: number) => String.fromCharCode(...b.subarray(at, at + 4));
/** The boxes directly inside a stretch of bytes. */
function boxes(b: Uint8Array): Map<string, Uint8Array[]> {
  const out = new Map<string, Uint8Array[]>(), v = view(b);
  for (let at = 0; at + 8 <= b.length;) {
    let n = v.getUint32(at), head = 8; if (n === 1 && at + 16 <= b.length) { n = Number(v.getBigUint64(at + 8)); head = 16; } if (!n) n = b.length - at;
    if (n < head || at + n > b.length) break;
    const k = name(b, at + 4); out.set(k, [...(out.get(k) ?? []), b.subarray(at + head, at + n)]); at += n;
  }
  return out;
}
/** The part of the file that says where everything is. It can be at the start or the end. */
async function index(read: Read, size: number): Promise<Uint8Array | undefined> {
  for (let at = 0, k = 0; at + 8 <= size && k < 1000; k++) {
    const h = await read(at, 16), v = view(h); if (h.length < 8) return undefined;
    let n = v.getUint32(0), head = 8; if (n === 1 && h.length >= 16) { n = Number(v.getBigUint64(8)); head = 16; } if (!n) n = size - at;
    if (n < head) return undefined;
    if (name(h, 4) === 'moov') return n > 200_000_000 ? undefined : read(at + head, n - head);
    at += n;
  }
  return undefined;
}

export async function movVideo(read: Read, size: number): Promise<MovVideo | undefined> {
  const moov = await index(read, size); if (!moov) return undefined;
  let found: MovVideo | undefined, sound = false;
  for (const trak of boxes(moov).get('trak') ?? []) {
    const mdia = boxes(trak).get('mdia')?.[0], md = mdia && boxes(mdia), hdlr = md?.get('hdlr')?.[0], mdhd = md?.get('mdhd')?.[0], minf = md?.get('minf')?.[0]; if (!hdlr || !mdhd || !minf) continue;
    const kind = name(hdlr, 8); if (kind === 'soun') sound = true; if (kind !== 'vide' || found) continue;
    const mi = boxes(minf), stbl = mi.get('stbl')?.[0]; if (!stbl) continue;
    const st = boxes(stbl), get = (k: string) => st.get(k)?.[0], d = get('stsd'), t = get('stts'), c = get('stsc'), z = get('stsz'), o = get('stco'), o64 = get('co64'); if (!d || !t || !c || !z || !(o || o64) || d.length < 94) continue;
    const scale = view(mdhd).getUint32(mdhd[0] === 1 ? 20 : 12) || 600, dv = view(d), vm = mi.get('vmhd')?.[0], frames: MovVideo['frames'] = [];
    const tv = view(t), cv = view(c), zv = view(z), ov = view((o ?? o64)!), one = zv.getUint32(4), many = zv.getUint32(8), chunks = ov.getUint32(4), runs = cv.getUint32(4);
    for (let chunk = 0, run = 0, i = 0; chunk < chunks && i < many; chunk++) {
      while (run + 1 < runs && cv.getUint32(8 + (run + 1) * 12) <= chunk + 1) run++;
      let at = o ? ov.getUint32(8 + chunk * 4) : Number(ov.getBigUint64(8 + chunk * 8));
      for (let n = cv.getUint32(12 + run * 12); n > 0 && i < many; n--, i++) { const s = one || zv.getUint32(12 + i * 4); frames.push({ at, size: s, time: 0, long: 0 }); at += s; }
    }
    let i = 0, time = 0; for (let k = 0, n = tv.getUint32(4); k < n; k++) { const long = tv.getUint32(12 + k * 8); for (let j = tv.getUint32(8 + k * 8); j > 0 && i < frames.length; j--, i++) { frames[i].time = time / scale; frames[i].long = long / scale; time += long; } }
    found = { codec: name(d, 12), width: dv.getUint16(40), height: dv.getUint16(42), depth: dv.getUint16(90), mixed: !!vm && view(vm).getUint16(4) === 0x102, frames, sound: false };
  }
  return found && { ...found, sound };
}

/** QuickTime Animation: each frame says only what changed, line by line. Draws it over the one before, as RGBA. */
export function animation(b: Uint8Array, px: Uint8ClampedArray, width: number, height: number, depth: number) {
  if (b.length < 8) return;
  const v = view(b), part = v.getUint16(4) & 8, first = part ? v.getUint16(6) : 0, lines = Math.min(height - first, part ? v.getUint16(10) : height), size = depth === 32 ? 4 : depth === 24 ? 3 : 2; let at = part ? 14 : 6;
  const put = (to: number, p: number) => { if (size === 4) { px[to] = b[p + 1]; px[to + 1] = b[p + 2]; px[to + 2] = b[p + 3]; px[to + 3] = b[p]; } else if (size === 3) { px[to] = b[p]; px[to + 1] = b[p + 1]; px[to + 2] = b[p + 2]; px[to + 3] = 255; } else { const c = (b[p] << 8) | b[p + 1]; px[to] = ((c >> 10) & 31) * 8.226; px[to + 1] = ((c >> 5) & 31) * 8.226; px[to + 2] = (c & 31) * 8.226; px[to + 3] = 255; } };
  for (let y = first; y < first + lines && at < b.length; y++) {
    const end = (y + 1) * width * 4; let to = (y * width + b[at++] - 1) * 4;
    for (;;) {
      if (at >= b.length) return; const code = (b[at++] << 24) >> 24;
      if (code === -1) break;
      if (code === 0) to += (b[at++] - 1) * 4;
      else if (code < 0) { for (let n = -code; n > 0; n--, to += 4) if (to < end) put(to, at); at += size; }
      else for (let n = code; n > 0; n--, to += 4, at += size) if (to < end) put(to, at);
    }
  }
}
