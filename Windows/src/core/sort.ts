// The order lists are looked at in. It never changes the library: what plays, and in what order, stays as it is.
export type Order = 'as' | 'az' | 'za' | 'new' | 'old';
export const ORDERS: { id: Order; title: string }[] = [{ id: 'as', title: 'As arranged' }, { id: 'az', title: 'Name, A to Z' }, { id: 'za', title: 'Name, Z to A' }, { id: 'new', title: 'Newest first' }, { id: 'old', title: 'Oldest first' }];
const names = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true });
export const byName = (a: string, b: string) => names.compare(a, b);
/** For drop-downs and menus of things people named: always by name, with numbers in counting order. */
export const az = <T extends string | { name: string }>(l: T[]): T[] => [...l].sort((a, b) => byName(typeof a === 'string' ? a : a.name, typeof b === 'string' ? b : b.name));
/** Newest goes by `when`. Things without a date count as new as they were added, since new ones go at the end; among dated things those without one come last. */
export function ordered<T>(list: T[], order: Order, name: (x: T) => string, when?: (x: T) => string | undefined): T[] {
  if (order === 'as') return list;
  if (order === 'az' || order === 'za') { const l = [...list].sort((a, b) => byName(name(a), name(b))); return order === 'az' ? l : l.reverse(); }
  if (!when) return order === 'old' ? list : [...list].reverse();
  const at = new Map(list.map(x => [x, Date.parse(when(x) ?? '')])), way = order === 'new' ? -1 : 1;
  return [...list].sort((a, b) => { const x = at.get(a)!, y = at.get(b)!; return (Number.isNaN(x) ? 1 : 0) - (Number.isNaN(y) ? 1 : 0) || (Number.isNaN(x) ? 0 : (x - y) * way) || byName(name(a), name(b)); });
}
