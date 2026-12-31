// Where sound goes: which channels of the sound device, how late, and whether NDI outputs carry it too.
import type { Prefs, Surface } from './api.ts';

/** Which channels of the device left and right come out of, counted from 0, and how long they wait. */
export interface Route { left?: number; right?: number; mono?: boolean; delay?: number }
export interface Mix extends Route { kind: 'video' | 'music'; ndi: boolean }
/** Undefined when sound goes straight out, which is the surest way and needs nothing in between. */
export function mixOf(p: Prefs, surfaces: Surface[], on: boolean, kind: Mix['kind']): Mix | undefined {
  const r = p.routes?.[kind] ?? {}, ndi = on && surfaces.some(s => s.on && s.kind === 'ndi' && s.sound);
  return ndi || r.delay || r.mono || (r.left ?? 0) !== 0 || (r.right ?? 1) !== 1 ? { ...r, kind, ndi } : undefined;
}

/** Adds up the sound of several windows, whose pieces arrive in their own time. */
export class Mixer {
  private from = new Map<string, { at: number; left: Float32Array[]; have: number }>();
  private out: (samples: Float32Array) => void;
  constructor(out: (samples: Float32Array) => void) { this.out = out; }
  /** Two channels, the second after the first. */
  add(source: string, piece: Float32Array, now = Date.now()) {
    const size = piece.length / 2;
    for (const [k, v] of this.from) if (now - v.at > 200) this.from.delete(k);
    const s = this.from.get(source) ?? { at: now, left: [], have: 0 }; this.from.set(source, s);
    s.at = now; s.left.push(piece); s.have++;
    // One that runs ahead is let go rather than made ever later.
    while (s.left.length > 12) s.left.shift();
    const all = [...this.from.values()];
    while (all.every(v => v.left.length)) {
      const sum = new Float32Array(size * 2);
      for (const v of all) { const p = v.left.shift()!; for (let i = 0; i < sum.length; i++) sum[i] += p[i] ?? 0; }
      this.out(sum);
    }
  }
}

/** What fits a picture to a screen that isn't square on: how far each corner moves, as parts of the width and height. */
export type Corners = [number, number][];
export interface Tint { brightness?: number; contrast?: number; gamma?: number; saturation?: number; red?: number; green?: number; blue?: number }
/** A CSS matrix that takes a w by h box to those corners: top left, top right, bottom right, bottom left. */
export function pin(c: Corners | undefined, w: number, h: number): string | undefined {
  if (!c || c.every(([x, y]) => !x && !y)) return undefined;
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([x, y], i) => [(x + c[i][0]) * w, (y + c[i][1]) * h]);
  const dx1 = x1 - x2, dx2 = x3 - x2, dx3 = x0 - x1 + x2 - x3, dy1 = y1 - y2, dy2 = y3 - y2, dy3 = y0 - y1 + y2 - y3, d = dx1 * dy2 - dx2 * dy1;
  if (Math.abs(d) < 1e-6) return undefined;
  const g = (dx3 * dy2 - dx2 * dy3) / d, k = (dx1 * dy3 - dx3 * dy1) / d;
  // Corners pulled past each other would turn the picture inside out.
  if (1 + g <= 0 || 1 + k <= 0 || 1 + g + k <= 0) return undefined;
  const m = [(x1 - x0 + g * x1) / w, (y1 - y0 + g * y1) / w, 0, g / w, (x3 - x0 + k * x3) / h, (y3 - y0 + k * y3) / h, 0, k / h, 0, 0, 1, 0, x0, y0, 0, 1];
  return `matrix3d(${m.map(n => Number(n.toFixed(12))).join()})`;
}
export const plain = (t?: Tint) => !t || ((t.brightness ?? 0) === 0 && [t.contrast, t.gamma, t.saturation, t.red, t.green, t.blue].every(v => (v ?? 1) === 1));
