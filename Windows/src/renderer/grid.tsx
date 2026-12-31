// The grid for laying things out. It is chosen once for every editor on this computer.
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { GRID, type Grid } from '../core/arrange.ts';
import { Check, Field, Num, Pick, Slider } from './kit.tsx';

const KEY = 'layout grid', told = new Set<() => void>();
let grid: Grid = (() => { try { return { ...GRID, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }; } catch { return GRID; } })();
const setGrid = (x: Partial<Grid>) => { grid = { ...grid, ...x }; try { localStorage.setItem(KEY, JSON.stringify(grid)); } catch { /* It holds until the app closes. */ } told.forEach(f => f()); };
export const useGrid = () => useSyncExternalStore(f => { told.add(f); return () => { told.delete(f); }; }, () => grid);

const READY: [string, Partial<Grid>][] = [['Halves', { kind: 'parts', across: 2, down: 2 }], ['Thirds', { kind: 'parts', across: 3, down: 3 }], ['Quarters', { kind: 'parts', across: 4, down: 4 }], ['12 × 6', { kind: 'parts', across: 12, down: 6 }]];
export function GridButton() {
  const g = useGrid(), [open, setOpen] = useState(false), ref = useRef<HTMLDivElement>(null);
  useEffect(() => { if (!open) return; const f = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); }; addEventListener('pointerdown', f, true); return () => removeEventListener('pointerdown', f, true); }, [open]);
  return <div className="grid-box" ref={ref}><button aria-pressed={g.on} title="Show a grid while editing. It never shows on an output." onClick={() => setGrid({ on: !g.on })}>Grid</button><button aria-label="Grid options" title="Grid options" aria-expanded={open} onClick={() => setOpen(!open)}>▾</button>
    {open && <div className="grid-options"><Check label="Show the grid" on={g.on} set={on => setGrid({ on })} /><Check label="Snap to it" on={g.snap} set={snap => setGrid({ snap })} />
      <div className="row">{READY.map(([title, x]) => <button key={title} aria-pressed={g.kind === 'parts' && g.across === x.across && g.down === x.down} onClick={() => setGrid({ ...x, on: true })}>{title}</button>)}</div>
      <Field label="Made of"><Pick label="Grid made of" value={g.kind} set={kind => setGrid({ kind, on: true })} options={[{ id: 'parts', title: 'Columns and rows' }, { id: 'squares', title: 'Squares, from the middle' }]} /></Field>
      {g.kind === 'parts' ? <div className="row"><Field label="Columns"><Num label="Columns" value={g.across} min={1} max={60} set={across => setGrid({ across })} /></Field><Field label="Rows"><Num label="Rows" value={g.down} min={1} max={60} set={down => setGrid({ down })} /></Field></div>
        : <Field label="Size of a square"><Num label="Size of a square" value={g.size} min={10} max={960} step={10} set={size => setGrid({ size })} /></Field>}
      <Slider label="How strong it shows" value={g.strength} min={0.1} max={1} reset={GRID.strength} unit="%" set={strength => setGrid({ strength })} /></div>}</div>;
}
