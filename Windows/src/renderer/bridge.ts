import type { CommandName, Commands, Patch } from '../core/api.ts';
import type { WallView } from '../core/view.ts';

interface Bridge {
  call(name: string, ...args: unknown[]): Promise<any>;
  onPatch(f: (p: Patch) => void): () => void; onView(f: (v: WallView) => void): () => void;
  onMidi(f: (m: { port: string; bytes: number[] }) => void): () => void; midi(name: string, bytes: number[]): void;
  /** The clock of what is playing should be this many milliseconds later, or earlier. */
  clock(id: string, by: number): void; heard(kind: string, piece: Float32Array): void; openFeeds(): void; ready(): void; ended(kind: 'media' | 'audio', id: string): void; key(k: 'next' | 'previous'): void; pathFor(f: File): string;
}
export const bridge = (window as unknown as { screens: Bridge }).screens;
export const call = <K extends CommandName>(name: K, ...args: Parameters<Commands[K]>): Promise<ReturnType<Commands[K]>> => bridge.call(name, ...args);
export const mediaURL = (path: string) => `media://file/${encodeURIComponent(path)}`;
