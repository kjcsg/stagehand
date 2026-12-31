// Looking at something in an editor as a screen of another size shows it, and giving it its own place there.
import { useState } from 'react';
import { az } from '../core/sort.ts';
import type * as M from '../core/model.ts';
import { reach, shapeOf, WIDE } from '../core/sizes.ts';
import { GridButton } from './grid.tsx';
import { Pick } from './kit.tsx';

export interface Size { screen?: M.ScreenConfig; /** Set while the screen isn't the shape things were laid out for: changes are for that shape alone. */ key?: string; aspect: number; /** The screen's corner on the canvas, where its own left and top are counted from. */ off: { x: number; y: number }; /** All of the screen, on the canvas. */ area: M.Box; id: string; set: (id: string) => void }
export function useSize(show: M.ShowConfig, base: { width: number; height: number } = { width: 1920, height: 1080 }): Size {
  const [id, set] = useState(''), screen = show.screens.find(c => c.id === id), at = screen ?? base, aspect = at.width / at.height, r = reach(aspect), shape = shapeOf(at);
  return { screen, key: shape !== shapeOf(base) ? shape : undefined, aspect, off: { x: r.x, y: r.y }, area: { x: -r.x, y: -r.y, w: r.w, h: r.h }, id, set };
}
/** `usual` is the size it is laid out for. `own` is whether anything has a place of its own on this shape. */
export function SizeBar({ size, show, role, usual, own, spread, plain }: { size: Size; show: M.ShowConfig; role?: M.ScreenConfig['role']; usual?: string; own: boolean; spread: () => void; plain: () => void }) {
  return <div className="size-bar"><div className="row"><span className="muted">See it as</span><Pick label="See it as" value={size.id} set={size.set} options={[{ id: '', title: usual ?? 'Standard, 1920 × 1080' }, ...az(show.screens.filter(c => !role || c.role === role)).map(c => ({ id: c.id, title: `${c.name}, ${c.width} × ${c.height}` }))]} />
    {size.key && <><button onClick={spread} title="Moves and stretches every box so it sits on this whole screen the way it sits on the standard one">Spread to fill this screen</button><button disabled={!own} onClick={plain}>Same as standard</button></>}<GridButton /></div>
    {size.key && <small className="muted">Moving, turning, letter size and spacing here change only screens this shape. Everything else changes on all of them.</small>}</div>;
}
export const hasOwn = (key: string | undefined, l: ({ bySize?: Record<string, unknown> } | undefined)[]) => !!key && l.some(x => x?.bySize?.[key]);
export { WIDE };
