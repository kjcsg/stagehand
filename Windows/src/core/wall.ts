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

// Windows tells rates in whole numbers, cut short.
const exact = (hz: number) => ({ 23: 23.976, 29: 29.97, 59: 59.94, 119: 119.88 })[hz] ?? hz;
/** What to say when the main display's refresh rate doesn't suit the outputs. On Windows every window is drawn at the
 *  pace of the main display, so at 59.95 Hz an output of 30 or 60 Hz misses or repeats a frame now and then. At a high
 *  rate there is always a refresh close enough. */
export function rateAdvice(main: { name: string; hz: number } | undefined, outs: { name: string; hz: number }[]): string | undefined {
  if (!main || main.hz < 2 || main.hz >= 100) return undefined;
  const odd = outs.filter(o => { const n = exact(main.hz) / exact(o.hz); return o.hz > 1 && (n < 0.999 || Math.abs(n - Math.round(n)) > 0.0005); });
  if (!odd.length) return undefined;
  const rates = [...new Set(odd.map(o => o.hz))].sort((a, b) => a - b).join(' and ');
  return `Videos may stutter now and then: your main display, ${main.name}, runs at ${main.hz} Hz and ${odd.length === 1 ? 'an output runs' : 'outputs run'} at ${rates} Hz. Set the main display to 120 Hz, or to the same rate as the outputs, in Windows Settings, System, Display, Advanced display. Then restart Stagehand.`;
}
