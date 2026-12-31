// The lines between the parts of the main window: drag one to give a part more room. Kept on this computer.
import { useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';

export interface Sizes { left?: number; right?: number; tree?: number; picture?: number }
export type SizeKey = keyof Sizes;
const LEAST: Record<SizeKey, number> = { left: 190, right: 280, tree: 70, picture: 70 };

export function useSizes() {
  const [sizes, setSizes] = useState<Sizes>(() => { try { return JSON.parse(localStorage.getItem('sizes') ?? '{}') as Sizes; } catch { return {}; } });
  const set = (k: SizeKey, v?: number) => setSizes(was => { const n = { ...was, [k]: v === undefined ? undefined : Math.round(Math.max(LEAST[k], v)) }; localStorage.setItem('sizes', JSON.stringify(n)); return n; });
  // The styles hold each size to what fits, so a smaller window never hides a part.
  const style = Object.fromEntries(Object.entries(sizes).filter(([, v]) => typeof v === 'number').map(([k, v]) => [`--${k}`, `${v}px`])) as CSSProperties;
  return { style, set };
}

/** `measure` is the part it sizes, looked up in the same sidebar. `back` is for one that grows as the line goes left. */
export function Divider({ of, name, set, measure, back }: { of: SizeKey; name: string; set: (k: SizeKey, v?: number) => void; measure: string; back?: boolean }) {
  const wide = of === 'left' || of === 'right';
  const now = () => { const r = document.querySelector(measure)!.getBoundingClientRect(); return wide ? r.width : r.height; };
  const down = (e: PointerEvent<HTMLElement>) => {
    if (e.button) return;
    e.preventDefault();
    const bar = e.currentTarget, from = wide ? e.clientX : e.clientY, size = now(), move = (m: globalThis.PointerEvent) => set(of, size + ((wide ? m.clientX : m.clientY) - from) * (back ? -1 : 1));
    bar.setPointerCapture(e.pointerId);
    const up = () => { bar.removeEventListener('pointermove', move); bar.removeEventListener('pointerup', up); bar.removeEventListener('pointercancel', up); };
    bar.addEventListener('pointermove', move); bar.addEventListener('pointerup', up); bar.addEventListener('pointercancel', up);
  };
  const key = (e: KeyboardEvent) => {
    const d = { [wide ? 'ArrowLeft' : 'ArrowUp']: -16, [wide ? 'ArrowRight' : 'ArrowDown']: 16 }[e.key];
    if (d) { e.preventDefault(); e.stopPropagation(); set(of, now() + d * (back ? -1 : 1)); }
  };
  return <div role="separator" tabIndex={0} aria-orientation={wide ? 'vertical' : 'horizontal'} aria-label={name} title="Drag to resize, double-click for the usual size" className={`divider ${wide ? 'wide' : ''} at-${of}`} onPointerDown={down} onDoubleClick={() => set(of)} onKeyDown={key} />;
}
