// Which displays can share one window. Everything in a window is drawn as one frame, so displays that share one
// always show the same moment.
export interface Rect { x: number; y: number; width: number; height: number }
export interface Spot extends Rect { id: number; scale: number }
export const around = (l: Rect[]): Rect => { const x = Math.min(...l.map(r => r.x)), y = Math.min(...l.map(r => r.y)); return { x, y, width: Math.max(...l.map(r => r.x + r.width)) - x, height: Math.max(...l.map(r => r.y + r.height)) - y }; };
/** A window over these covers nothing else: they fill their rectangle and are drawn at one scale. */
const whole = (l: Spot[]) => { const a = around(l); return l.every(d => d.scale === l[0].scale) && Math.abs(a.width * a.height - l.reduce((n, d) => n + d.width * d.height, 0)) < 4; };

/** Displays grouped into as few windows as will hold them, key and fill pairs first. `apart` is for a system where a window shows on one display only. */
export function walls(spots: Spot[], pairs: [number, number][] = [], apart = false): Spot[][] {
  if (!spots.length) return [];
  if (apart) return spots.map(d => [d]);
  if (whole(spots)) return [spots];
  let sets = spots.map(d => [d]);
  const join = (a: Spot[], b: Spot[]) => { if (a === b || !whole([...a, ...b])) return false; sets = [...sets.filter(s => s !== a && s !== b), [...a, ...b]]; return true; };
  const holding = (id: number) => sets.find(s => s.some(d => d.id === id));
  for (const [a, b] of pairs) { const x = holding(a), y = holding(b); if (x && y) join(x, y); }
  for (let more = true; more;) { more = false; for (const a of sets) { if (sets.some(b => join(a, b))) { more = true; break; } } }
  return sets;
}
