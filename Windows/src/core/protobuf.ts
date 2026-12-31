// Reads the protobuf wire format without a schema, for ProPresenter 7 files. A missing or damaged field reads as
// undefined or empty, never an error.
type Value = { n: number; num?: bigint; bytes?: Uint8Array; f64?: number; f32?: number };

export class PB {
  fields: Value[] = [];
  constructor(b: Uint8Array) {
    const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
    let i = 0;
    const varint = (): bigint | undefined => {
      let r = 0n, shift = 0n;
      while (i < b.length && shift <= 70n) { const c = b[i++]; r |= BigInt(c & 0x7f) << shift; if (c < 0x80) return BigInt.asUintN(64, r); shift += 7n; }
      return undefined;
    };
    while (i < b.length) {
      const key = varint();
      if (key === undefined) break;
      const n = Number(key >> 3n), type = Number(key & 7n);
      if (n <= 0) break;
      if (type === 0) { const v = varint(); if (v === undefined) break; this.fields.push({ n, num: v }); }
      else if (type === 1) { if (i + 8 > b.length) break; this.fields.push({ n, f64: view.getFloat64(i, true) }); i += 8; }
      else if (type === 5) { if (i + 4 > b.length) break; this.fields.push({ n, f32: view.getFloat32(i, true) }); i += 4; }
      else if (type === 2) {
        const len = varint();
        if (len === undefined || len > BigInt(b.length - i)) break;
        this.fields.push({ n, bytes: b.subarray(i, i + Number(len)) }); i += Number(len);
      } else break;
    }
  }
  private first(n: number) { return this.fields.find(f => f.n === n); }
  has(n: number) { return !!this.first(n); }
  bytes(n: number) { return this.first(n)?.bytes; }
  string(n: number) { const b = this.bytes(n); return b && new TextDecoder().decode(b); }
  message(n: number) { const b = this.bytes(n); return b && new PB(b); }
  messages(n: number) { return this.fields.filter(f => f.n === n && f.bytes).map(f => new PB(f.bytes!)); }
  int(n: number) { const v = this.first(n)?.num; return v === undefined ? undefined : Number(BigInt.asIntN(64, v)); }
  bool(n: number) { return !!this.first(n)?.num; }
  double(n: number) { const f = this.first(n); return f && (f.f64 ?? f.f32 ?? (f.num === undefined ? undefined : Number(f.num))); }
}
