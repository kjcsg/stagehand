// The sort button beside a list. Each list keeps its own order, on this computer.
import { useSyncExternalStore } from 'react';
import { ORDERS, ordered, type Order } from '../core/sort.ts';
import { MenuButton } from './kit.tsx';

const watching = new Set<() => void>(), watch = (f: () => void) => { watching.add(f); return () => { watching.delete(f); }; };
const read = (id: string, usual: Order) => { const v = localStorage.getItem(`sort ${id}`); return ORDERS.some(o => o.id === v) ? (v as Order) : usual; };
/** `date` says what newest means, when it is something else than the order things were added in. */
export function useSort(id: string, { usual = 'as' as Order, date }: { usual?: Order; date?: string } = {}) {
  const order = useSyncExternalStore(watch, () => read(id, usual));
  const set = (o: Order) => { localStorage.setItem(`sort ${id}`, o); watching.forEach(f => f()); };
  const button = <MenuButton className="quiet sort" label="⇅" title={`Sort: ${ORDERS.find(o => o.id === order)!.title}`} items={() => ORDERS.filter(o => o.id !== 'as' || usual === 'as').map(o => ({ title: date && (o.id === 'new' || o.id === 'old') ? `${o.title}, ${date}` : o.title, on: o.id === order, run: () => set(o.id) }))} />;
  return { order, set, button, sort: <T,>(l: T[], name: (x: T) => string, when?: (x: T) => string | undefined) => ordered(l, order, name, when) };
}
/** Folders follow the list's names; by date they stay in order of name. */
export const folderOrder = (o: Order): Order => (o === 'za' ? 'za' : o === 'as' ? 'as' : 'az');
