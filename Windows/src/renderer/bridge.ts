import type { CommandName, Commands, Patch } from '../core/api.ts';
import type { WallView } from '../core/view.ts';

interface Bridge {
  call(name: string, ...args: unknown[]): Promise<any>;
  onPatch(f: (p: Patch) => void): () => void; onView(f: (v: WallView) => void): () => void;
  ready(): void; ended(kind: 'media' | 'audio', id: string): void; key(k: 'next' | 'previous'): void; pathFor(f: File): string;
}
export const bridge = (window as unknown as { screens: Bridge }).screens;
export const call = <K extends CommandName>(name: K, ...args: Parameters<Commands[K]>): Promise<ReturnType<Commands[K]>> => bridge.call(name, ...args);
export const mediaURL = (path: string) => `media://file/${encodeURIComponent(path)}`;
