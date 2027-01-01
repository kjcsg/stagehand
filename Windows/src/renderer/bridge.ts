import type { CommandName, Commands, Patch } from '../core/api.ts';
import type { WallView } from '../core/view.ts';

interface Bridge {
  /** Where media comes from, when it isn't the app's own address for it. */
  media?: string;
  call(name: string, ...args: unknown[]): Promise<any>;
  onPatch(f: (p: Patch) => void): () => void; onView(f: (v: WallView) => void): () => void;
  onMidi(f: (m: { port: string; bytes: number[] }) => void): () => void; midi(name: string, bytes: number[]): void;
  /** The clock of what is playing should be this many milliseconds later, or earlier. */
  clock(id: string, by: number): void; heard(kind: string, piece: Float32Array): void; openFeeds(): void; ready(): void; ended(kind: 'media' | 'audio', id: string): void; key(k: 'next' | 'previous'): void; pathFor(f: File): string;
}
export const bridge = (window as unknown as { screens: Bridge }).screens;
export const call = <K extends CommandName>(name: K, ...args: Parameters<Commands[K]>): Promise<ReturnType<Commands[K]>> => bridge.call(name, ...args);
/** Files that couldn't be played when the app opened and now can. Their address changes, as what was there is remembered. */
let turned: string[] = []; const hear = new Set<() => void>();
export const turnedNow = (l: string[] = []) => { if (l.length === turned.length) return; turned = l; hear.forEach(f => f()); };
export const onTurned = (f: () => void) => { hear.add(f); return () => void hear.delete(f); }, turnedBy = () => turned.length;
export const stillURL = (id: string) => `${bridge.media ?? 'media://'}still/${id}`;
export const mediaURL = (path: string) => `${bridge.media ?? 'media://'}file/${encodeURIComponent(path)}${turned.includes(path) ? '?turned' : ''}`;
