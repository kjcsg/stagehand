// Finds how many frames a second a video has, from the notes at the start or end of the file.

export type Reader = (at: number, length: number) => Promise<Uint8Array>;
const u32 = (b: Uint8Array, i: number) => ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;
const name = (b: Uint8Array, i: number) => String.fromCharCode(b[i], b[i + 1], b[i + 2], b[i + 3]);

/** Boxes inside a part of an MP4 or MOV file. */
function* boxes(b: Uint8Array, from = 0, to = b.length): Generator<{ type: string; from: number; to: number }> {
  for (let i = from; i + 8 <= to;) {
    let size = u32(b, i), head = 8;
    if (size === 1 && i + 16 <= to) { size = u32(b, i + 8) * 2 ** 32 + u32(b, i + 12); head = 16; }
    if (size === 0) size = to - i;
    if (size < head || i + size > to) return;
    yield { type: name(b, i + 4), from: i + head, to: i + size };
    i += size;
  }
}
const inside = (b: Uint8Array, at: { from: number; to: number } | undefined, ...path: string[]) => path.reduce<{ from: number; to: number } | undefined>((p, t) => (p ? [...boxes(b, p.from, p.to)].find(x => x.type === t) : undefined), at);

async function mp4(read: Reader, size: number): Promise<number | undefined> {
  for (let at = 0; at + 8 <= size;) {
    const h = await read(at, 16);
    let n = u32(h, 0);
    if (n === 1) n = u32(h, 8) * 2 ** 32 + u32(h, 12);
    if (n === 0) n = size - at;
    if (n < 8) return undefined;
    if (name(h, 4) === 'moov') {
      if (n > 100e6) return undefined;
      const b = await read(at, n), moov = [...boxes(b)][0];
      for (const t of moov ? boxes(b, moov.from, moov.to) : []) {
        const kind = t.type === 'trak' && inside(b, t, 'mdia', 'hdlr'), clock = kind && inside(b, t, 'mdia', 'mdhd'), times = kind && inside(b, t, 'mdia', 'minf', 'stbl', 'stts');
        if (!kind || name(b, kind.from + 8) !== 'vide' || !clock || !times) continue;
        const scale = u32(b, clock.from + (b[clock.from] === 1 ? 20 : 12));
        let frames = 0, ticks = 0;
        for (let i = 0, p = times.from + 8; i < u32(b, times.from + 4) && p + 8 <= times.to; i++, p += 8) { frames += u32(b, p); ticks += u32(b, p) * u32(b, p + 4); }
        return ticks ? (scale * frames) / ticks : undefined;
      }
      return undefined;
    }
    at += n;
  }
  return undefined;
}

/** WebM and MKV. The tracks come before the pictures, so the first part of the file is enough. */
function webm(b: Uint8Array): number | undefined {
  const number = (i: number, keep: boolean) => { let n = 1; while (n < 9 && !(b[i] & (0x80 >> (n - 1)))) n++; let v = keep ? b[i] : b[i] & (0xff >> n); for (let k = 1; k < n; k++) v = v * 256 + b[i + k]; return { v, n }; };
  const look = (from: number, to: number): number | undefined => {
    let video = false, ns = 0;
    for (let i = from; i < to;) {
      const id = number(i, true), size = number(i + id.n, false), at = i + id.n + size.n, end = Math.min(to, at + size.v);
      if (id.n > 4 || size.n > 8) return undefined;
      if (id.v === 0x18538067 || id.v === 0x1654ae6b || id.v === 0xae) { const r = look(at, end); if (r) return r; }
      if (id.v === 0x83) video = b[at] === 1;
      if (id.v === 0x23e383) for (let k = at; k < end; k++) ns = ns * 256 + b[k];
      i = at + size.v;
    }
    return video && ns ? 1e9 / ns : undefined;
  };
  return look(0, b.length);
}

const USUAL = [24000 / 1001, 24, 25, 30000 / 1001, 30, 48, 50, 60000 / 1001, 60, 100, 120000 / 1001, 120];
export async function frameRate(read: Reader, size: number): Promise<number | undefined> {
  const start = await read(0, Math.min(size, 4)), n = start.length === 4 && u32(start, 0) === 0x1a45dfa3 ? webm(await read(0, Math.min(size, 1 << 20))) : await mp4(read, size);
  if (!n || !Number.isFinite(n) || n < 1 || n > 1000) return undefined;
  // Files round their times, so a rate a hair off a usual one is that one.
  const near = USUAL.reduce((a, x) => (Math.abs(x - n) < Math.abs(a - n) ? x : a));
  return Math.abs(near - n) / n < 0.0004 ? near : n;
}
