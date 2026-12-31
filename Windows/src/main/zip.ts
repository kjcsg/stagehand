// Reads a zip file where it is, without unpacking it all: exports from ProPresenter can be several gigabytes.
import fs from 'node:fs';
import { pipeline } from 'node:stream/promises';
import zlib from 'node:zlib';

export interface ZipEntry { name: string; size: number; read(): Buffer; writeTo(file: string): Promise<void> }

export function openZip(file: string): { entries: ZipEntry[]; close(): void } {
  const fd = fs.openSync(file, 'r'), length = fs.fstatSync(fd).size, bad = () => new Error("This file is damaged, or isn't one ProPresenter exported.");
  const at = (from: number, n: number) => { if (from < 0 || n < 0 || from + n > length) throw bad(); const b = Buffer.alloc(n); fs.readSync(fd, b, 0, n, from); return b; };
  try {
    const tail = Math.min(length, 65_557), end = at(length - tail, tail), e = end.lastIndexOf(Buffer.from('PK\x05\x06', 'latin1'));
    if (e < 0) throw bad();
    let count = end.readUInt16LE(e + 10), size = end.readUInt32LE(e + 12), start = end.readUInt32LE(e + 16);
    if (count === 0xffff || size === 0xffffffff || start === 0xffffffff) {
      if (e < 20 || end.readUInt32LE(e - 20) !== 0x07064b50) throw bad();
      const big = at(Number(end.readBigUInt64LE(e - 12)), 56);
      if (big.readUInt32LE(0) !== 0x06064b50) throw bad();
      count = Number(big.readBigUInt64LE(32)); size = Number(big.readBigUInt64LE(40)); start = Number(big.readBigUInt64LE(48));
    }
    const dir = at(start, size), entries: ZipEntry[] = [];
    for (let i = 0, p = 0; i < count; i++) {
      if (p + 46 > dir.length || dir.readUInt32LE(p) !== 0x02014b50) throw bad();
      const method = dir.readUInt16LE(p + 10), n = dir.readUInt16LE(p + 28), extra = dir.readUInt16LE(p + 30), note = dir.readUInt16LE(p + 32), name = dir.toString('utf8', p + 46, p + 46 + n).replace(/\\/g, '/');
      let packed = dir.readUInt32LE(p + 20), full = dir.readUInt32LE(p + 24), place = dir.readUInt32LE(p + 42);
      for (let x = p + 46 + n, stop = x + extra; x + 4 <= stop;) {
        const kind = dir.readUInt16LE(x), long = dir.readUInt16LE(x + 2); let q = x + 4;
        if (kind === 1) { if (full === 0xffffffff) { full = Number(dir.readBigUInt64LE(q)); q += 8; } if (packed === 0xffffffff) { packed = Number(dir.readBigUInt64LE(q)); q += 8; } if (place === 0xffffffff) place = Number(dir.readBigUInt64LE(q)); }
        x += 4 + long;
      }
      p += 46 + n + extra + note;
      if (name.endsWith('/')) continue;
      const from = () => { const h = at(place, 30); if (h.readUInt32LE(0) !== 0x04034b50 || (method !== 0 && method !== 8)) throw bad(); return place + 30 + h.readUInt16LE(26) + h.readUInt16LE(28); };
      entries.push({
        name, size: full,
        read() { if (full > 200_000_000) throw bad(); const b = at(from(), packed); return method ? zlib.inflateRawSync(b, { maxOutputLength: Math.max(1, full) }) : b; },
        async writeTo(to) {
          if (!full) return fs.promises.writeFile(to, '');
          const source = fs.createReadStream(file, { start: from(), end: from() + packed - 1 }), out = fs.createWriteStream(to);
          await (method ? pipeline(source, zlib.createInflateRaw(), out) : pipeline(source, out));
        },
      });
    }
    return { entries, close: () => fs.closeSync(fd) };
  } catch (e) { fs.closeSync(fd); throw e; }
}
