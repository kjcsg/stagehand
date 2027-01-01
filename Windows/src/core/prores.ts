// Draws a ProRes picture as RGBA, from the way SMPTE RDD 36 describes it.
const CHOICE_DC = [0x04, 0x28, 0x28, 0x4d, 0x4d, 0x70, 0x70], RUNS = [0x06, 0x06, 0x05, 0x05, 0x04, 0x29, 0x29, 0x29, 0x29, 0x28, 0x28, 0x28, 0x28, 0x28, 0x28, 0x4c], LEVELS = [0x04, 0x0a, 0x05, 0x06, 0x04, 0x28, 0x28, 0x28, 0x28, 0x4c];
const WHOLE = [0, 1, 8, 9, 2, 3, 10, 11, 16, 17, 24, 25, 18, 19, 26, 27, 4, 5, 12, 20, 13, 6, 7, 14, 21, 28, 29, 22, 15, 23, 30, 31, 32, 33, 40, 48, 41, 34, 35, 42, 49, 56, 57, 50, 43, 36, 37, 44, 51, 58, 59, 52, 45, 38, 39, 46, 53, 60, 61, 54, 47, 55, 62, 63];
const WOVEN = [0, 8, 1, 9, 16, 24, 17, 25, 2, 10, 3, 11, 18, 26, 19, 27, 32, 40, 33, 34, 41, 48, 56, 49, 42, 35, 43, 50, 57, 58, 51, 59, 4, 12, 5, 6, 13, 20, 28, 21, 14, 7, 15, 22, 29, 36, 44, 37, 30, 23, 31, 38, 45, 52, 60, 53, 46, 39, 47, 54, 61, 62, 55, 63];
/** How much each wave adds to each of eight points. */
const COS = new Float32Array(64); for (let x = 0; x < 8; x++) for (let u = 0; u < 8; u++) COS[x * 8 + u] = (u ? 0.5 : Math.SQRT1_2 / 2) * Math.cos(((2 * x + 1) * u * Math.PI) / 16);

class Bits {
  at = 0; end: number; private b: Uint8Array;
  constructor(b: Uint8Array) { this.b = b; this.end = b.length * 8; }
  /** The next 32, with zeros past the end. */
  peek() { const b = this.b, i = this.at >> 3, s = this.at & 7, w = (((b[i] ?? 0) << 24) | ((b[i + 1] ?? 0) << 16) | ((b[i + 2] ?? 0) << 8) | (b[i + 3] ?? 0)) >>> 0; return s ? ((w << s) | ((b[i + 4] ?? 0) >> (8 - s))) >>> 0 : w; }
  take(n: number) { if (!n) return 0; const v = this.peek() >>> (32 - n); this.at += n; return v; }
  /** One number, in the mix of short and growing codes `c` stands for. */
  code(c: number) {
    const rice = c >> 5, grow = (c >> 2) & 7, turn = c & 3, q = Math.clz32(this.peek());
    if (q > turn) { const n = grow - turn + (q << 1); if (n > 32) throw new Error('The picture is damaged'); return this.take(n) - (1 << grow) + ((turn + 1) << rice); }
    this.at += q + 1; return rice ? (q << rice) + this.take(rice) : q;
  }
  get more() { const left = this.end - this.at; return left > 0 && (left >= 32 || this.peek() !== 0); }
}

const coefs = new Int32Array(64 * 32), half = new Float32Array(64);
/** The numbers of one color of a slice. */
function numbers(b: Uint8Array, blocks: number, scan: number[]) {
  coefs.fill(0, 0, blocks * 64); if (!b.length) return;
  const r = new Bits(b), first = r.code(0xb8); let dc = (first >> 1) ^ -(first & 1), code = 5, sign = 0; coefs[0] = dc;
  for (let i = 1; i < blocks; i++) { code = r.code(CHOICE_DC[Math.min(code, 6)]); if (code) sign ^= -(code & 1); else sign = 0; dc += (((code + 1) >> 1) ^ sign) - sign; coefs[i * 64] = dc; }
  const shift = 31 - Math.clz32(blocks), most = blocks * 64;
  for (let pos = blocks - 1, run = 4, level = 2; r.more;) {
    run = r.code(RUNS[Math.min(run, 15)]); pos += run + 1; if (pos >= most) throw new Error('The picture is damaged');
    level = r.code(LEVELS[Math.min(level, 9)]) + 1;
    coefs[((pos & (blocks - 1)) << 6) + scan[pos >> shift]] = r.take(1) ? -level : level;
  }
}
/** Turns one block's numbers into 64 points, 10 bits deep. */
function drawn(from: number, scale: Float32Array, out: Int16Array, to: number, stride: number) {
  let only = true; for (let i = 1; i < 64; i++) if (coefs[from + i]) { only = false; break; }
  if (only) { const v = Math.round(512 + (coefs[from] * scale[0]) / 8); for (let y = 0; y < 8; y++) out.fill(v, to + y * stride, to + y * stride + 8); return; }
  for (let v = 0; v < 8; v++) {
    const at = from + v * 8, c0 = coefs[at] * scale[v * 8], c1 = coefs[at + 1] * scale[v * 8 + 1], c2 = coefs[at + 2] * scale[v * 8 + 2], c3 = coefs[at + 3] * scale[v * 8 + 3], c4 = coefs[at + 4] * scale[v * 8 + 4], c5 = coefs[at + 5] * scale[v * 8 + 5], c6 = coefs[at + 6] * scale[v * 8 + 6], c7 = coefs[at + 7] * scale[v * 8 + 7];
    for (let x = 0; x < 4; x++) { const k = x * 8, a = c0 * COS[k] + c2 * COS[k + 2] + c4 * COS[k + 4] + c6 * COS[k + 6], b = c1 * COS[k + 1] + c3 * COS[k + 3] + c5 * COS[k + 5] + c7 * COS[k + 7]; half[v * 8 + x] = a + b; half[v * 8 + 7 - x] = a - b; }
  }
  for (let x = 0; x < 8; x++) {
    const h0 = half[x], h1 = half[x + 8], h2 = half[x + 16], h3 = half[x + 24], h4 = half[x + 32], h5 = half[x + 40], h6 = half[x + 48], h7 = half[x + 56];
    for (let y = 0; y < 4; y++) { const k = y * 8, a = 512 + h0 * COS[k] + h2 * COS[k + 2] + h4 * COS[k + 4] + h6 * COS[k + 6], b = h1 * COS[k + 1] + h3 * COS[k + 3] + h5 * COS[k + 5] + h7 * COS[k + 7]; out[to + y * stride + x] = Math.round(a + b); out[to + (7 - y) * stride + x] = Math.round(a - b); }
  }
}
function seeThrough(b: Uint8Array, bits: number, n: number, out: Uint8Array) {
  const r = new Bits(b), mask = (1 << bits) - 1, short = bits === 16 ? 7 : 4, down = bits - 8; let a = mask, i = 0;
  while (i < n) {
    do {
      let v: number; if (r.take(1)) v = r.take(bits); else { v = r.take(short); const neg = v & 1; v = (v + 2) >> 1; if (neg) v = -v; }
      a = (a + v) & mask; out[i++] = a >> down;
    } while (i < n && r.at < r.end && r.take(1));
    if (i >= n) break;
    let same = r.take(4); if (!same) same = r.take(11); same = Math.min(same, n - i); out.fill(a >> down, i, i + same); i += same;
    if (r.at >= r.end && !same) { out.fill(a >> down, i, n); break; }
  }
}

const planes = { size: 0, y: new Int16Array(0), u: new Int16Array(0), v: new Int16Array(0), a: new Uint8Array(0) }, alphas = new Uint8Array(256 * 8);
export function prores(b: Uint8Array, px: Uint8ClampedArray, width: number, height: number) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  if (b.length < 28 || v.getUint32(4) !== 0x69637066) throw new Error("This isn't a ProRes picture");
  const head = v.getUint16(8), w = v.getUint16(16), h = v.getUint16(18), full = b[20] >> 6 === 3, weave = (b[20] >> 2) & 3, matrix = b[24], alpha = b[25] & 15, flags = b[27];
  if (w !== width || h !== height) throw new Error("The picture isn't the size the file says");
  let q = 28; const luma = new Uint8Array(64).fill(4); if (flags & 2) { luma.set(b.subarray(q, q + 64)); q += 64; } const chroma = new Uint8Array(luma); if (flags & 1) chroma.set(b.subarray(q, q + 64));
  const across = (w + 15) >> 4, stride = across * 16, tall = ((h + 31) >> 5) * 32, cs = full ? stride : stride / 2, size = stride * tall;
  if (planes.size !== size) Object.assign(planes, { size, y: new Int16Array(size), u: new Int16Array(size), v: new Int16Array(size), a: new Uint8Array(size) });
  if (!alpha) planes.a.fill(255);
  const sy = new Float32Array(64), sc = new Float32Array(64), scan = weave ? WOVEN : WHOLE;
  let at = 8 + head;
  for (let field = 0; field < (weave ? 2 : 1); field++) {
    // Two fields, each with every other line.
    const step = weave ? 2 : 1, off = weave ? (weave === 1 ? field : 1 - field) : 0, lines = weave ? (off ? h >> 1 : (h + 1) >> 1) : h, rows = (lines + 15) >> 4;
    const ph = b[at] >> 3, psize = v.getUint32(at + 1), count = v.getUint16(at + 5), wide = 1 << (b[at + 7] >> 4); let table = at + ph, data = table + count * 2;
    for (let my = 0; my < rows; my++) for (let mx = 0, n = wide; mx < across; mx += n) {
      while (across - mx < n) n >>= 1;
      const len = v.getUint16(table); table += 2; const s = b.subarray(data, data + len); data += len; if (len < 6) continue;
      const sv = new DataView(s.buffer, s.byteOffset, s.length), sh = s[0] >> 3, q0 = Math.min(224, Math.max(1, s[1])), scale = (q0 > 128 ? (q0 - 96) << 2 : q0) / 4, ly = sv.getUint16(2), lu = sv.getUint16(4), lv = sh > 7 ? sv.getUint16(6) : len - sh - ly - lu;
      for (let i = 0; i < 64; i++) { sy[i] = luma[i] * scale; sc[i] = chroma[i] * scale; }
      const top = (my * 16 * step + off), line = stride * step, cl = cs * step;
      numbers(s.subarray(sh, sh + ly), n * 4, scan);
      for (let m = 0; m < n; m++) for (let k = 0; k < 4; k++) drawn((m * 4 + k) * 64, sy, planes.y, top * stride + (mx + m) * 16 + (k & 1) * 8 + (k >> 1) * 8 * line, line);
      const per = full ? 4 : 2;
      for (const [plane, from, l] of [[planes.u, sh + ly, lu], [planes.v, sh + ly + lu, lv]] as const) {
        numbers(s.subarray(from, from + l), n * per, scan);
        for (let m = 0; m < n; m++) for (let k = 0; k < per; k++) drawn((m * per + k) * 64, sc, plane, top * cs + (mx + m) * (full ? 16 : 8) + (k >> 1) * 8 + (k & 1) * 8 * cl, cl);
      }
      if (alpha) {
        const from = sh + ly + lu + lv; seeThrough(s.subarray(from), alpha === 1 ? 8 : 16, n * 256, alphas);
        for (let y = 0; y < 16; y++) planes.a.set(alphas.subarray(y * n * 16, (y + 1) * n * 16), top * stride + y * line + mx * 16);
      }
    }
    at += psize;
  }
  const old = matrix === 5 || matrix === 6, R = old ? 1.402 : 1.5748, GU = old ? 0.344136 : 0.187324, GV = old ? 0.714136 : 0.468124, B = old ? 1.772 : 1.8556, ky = 255 / 876, kc = 255 / 896;
  for (let y = 0, o = 0; y < h; y++) for (let x = 0, i = y * stride, c = y * cs; x < w; x++, o += 4) {
    const j = full ? c + x : c + (x >> 1), yy = (planes.y[i + x] - 64) * ky, u = (planes.u[j] - 512) * kc, vv = (planes.v[j] - 512) * kc;
    px[o] = yy + R * vv; px[o + 1] = yy - GU * u - GV * vv; px[o + 2] = yy + B * u; px[o + 3] = planes.a[i + x];
  }
}
