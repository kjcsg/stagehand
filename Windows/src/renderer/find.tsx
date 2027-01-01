// A box to find something by name, for the lists that can get long.
import { useState } from 'react';

/** Every word typed has to be somewhere in the names given. */
export const matcher = (typed: string) => { const words = typed.toLowerCase().split(/\s+/).filter(Boolean); return (...names: (string | undefined)[]) => { const all = names.join(' ').toLowerCase(); return words.every(w => all.includes(w)); }; };
/** `many`: how many things there are. The box is there once looking through them by eye gets slow, or always without it. */
export function useFind(label: string, { many, focus, enter }: { many?: number; focus?: boolean; enter?: () => void } = {}) {
  const [typed, set] = useState(''), there = many === undefined || many > 6, now = there ? typed.trim() : '';
  return { on: !!now, has: matcher(now), clear: () => set(''),
    box: there ? <input type="search" className="grow find" placeholder="Find" aria-label={label} value={typed} autoFocus={focus} onChange={e => set(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); enter?.(); } if (e.key === 'Escape' && typed) { e.preventDefault(); e.stopPropagation(); set(''); } }} /> : null,
    none: <p className="muted">Nothing found.</p> };
}
