// Undo and redo inside a window that keeps its changes to itself until it is saved.
import { CTRL } from '../core/platform.ts';
import { useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { call } from './bridge.ts';

interface Undoer { at: () => Element | null; undo: () => void; redo: () => void }
const all = new Set<Undoer>();

const Buttons = ({ undo, redo, back, on, at }: { undo: () => void; redo: () => void; back: boolean; on: boolean; at?: React.Ref<HTMLSpanElement> }) => <span className="undoers" ref={at}><button title={`Undo (${CTRL}+Z)`} disabled={!back} onClick={undo}>Undo</button><button title="Redo (Ctrl+Y)" disabled={!on} onClick={redo}>Redo</button></span>;
/** For windows whose changes go straight into the library. */
export const LibraryUndo = ({ s }: { s?: { canUndo: boolean; canRedo: boolean } }) => <Buttons undo={() => void call('undo')} redo={() => void call('redo')} back={s?.canUndo ?? true} on={s?.canRedo ?? true} />;

/** Watches `now` and can put back what it was. What changes in one go, like a drag or a word being typed, is one step. */
export function useUndo<T extends object>(now: T, put: (t: T) => void, /** Set when the next change isn't the person's. */ quiet?: RefObject<boolean>, /** What comes in this long after an undo is still part of it. */ settle = 0): ReactNode {
  const past = useRef<T[]>([]), next = useRef<T[]>([]), was = useRef(now), last = useRef(0), going = useRef(false), put0 = useRef(0), at = useRef<HTMLSpanElement>(null), [, draw] = useState(0);
  const same = (a: T, b: T) => (Object.keys(a) as (keyof T)[]).every(k => a[k] === b[k] || JSON.stringify(a[k]) === JSON.stringify(b[k]));
  useLayoutEffect(() => {
    if (same(now, was.current)) return;
    if (quiet?.current) quiet.current = false;
    else if (going.current || Date.now() - put0.current < settle) going.current = false;
    else { const t = Date.now(); if (t - last.current > 700) past.current = [...past.current.slice(-199), was.current]; last.current = t; next.current = []; }
    was.current = now; draw(n => n + 1);
  });
  const go = (from: typeof past, to: typeof past) => { const b = from.current.at(-1); if (!b) return; from.current = from.current.slice(0, -1); to.current = [...to.current, was.current]; last.current = 0; if (same(b, was.current)) return draw(n => n + 1); going.current = true; put0.current = Date.now(); put(b); };
  const latest = useRef({ undo: () => {}, redo: () => {} }); latest.current = { undo: () => go(past, next), redo: () => go(next, past) };
  useLayoutEffect(() => { const u: Undoer = { at: () => at.current, undo: () => latest.current.undo(), redo: () => latest.current.redo() }; all.add(u); return () => { all.delete(u); }; }, []);
  return <Buttons at={at} undo={() => latest.current.undo()} redo={() => latest.current.redo()} back={past.current.length > 0} on={next.current.length > 0} />;
}

/** One line boxes undo their own typing until they are left. */
export const typesItself = (t: EventTarget | null) => t instanceof HTMLInputElement && !['range', 'checkbox', 'radio', 'color', 'button'].includes(t.type);
/** Undoes in the window in front, or in the library when none keeps its own changes. */
export function undoHere(what: 'undo' | 'redo', from: Element | null) {
  const modal = [...document.querySelectorAll('dialog:modal')].at(-1), d = modal ?? from?.closest('dialog');
  const u = d && [...all].find(x => x.at()?.closest('dialog') === d);
  if (u) u[what](); else if (!modal) void call(what);
}
