import { contextBridge, ipcRenderer, webUtils } from 'electron';

const on = (channel: string) => (f: (v: any) => void) => {
  const g = (_: unknown, v: unknown) => f(v);
  ipcRenderer.on(channel, g);
  return () => { ipcRenderer.off(channel, g); };
};
// Pictures from NDI come straight from the main process to the page, without being copied on the way.
ipcRenderer.on('feeds', e => window.postMessage('feeds', '*', e.ports));
// Only the hidden window that makes playable copies is answered.
contextBridge.exposeInMainWorld('turn', { next: () => ipcRenderer.invoke('turn-next'), write: (id: string, at: number, b: Uint8Array) => ipcRenderer.invoke('turn-write', id, at, b), done: (id: string, why?: string) => ipcRenderer.invoke('turn-done', id, why) });
contextBridge.exposeInMainWorld('screens', {
  call: (name: string, ...args: unknown[]) => ipcRenderer.invoke('command', name, args),
  onPatch: on('patch'), onView: on('view'), onMidi: on('midi'),
  ready: () => ipcRenderer.send('ready'),
  ended: (kind: 'media' | 'audio', id: string) => ipcRenderer.send('ended', kind, id),
  key: (name: 'next' | 'previous') => ipcRenderer.send('key', name),
  openFeeds: () => ipcRenderer.send('feeds'),
  clock: (id: string, by: number) => ipcRenderer.send('clock', id, by),
  heard: (kind: string, piece: Float32Array) => ipcRenderer.send('heard', kind, piece),
  midi: (name: string, bytes: number[]) => ipcRenderer.send('midi', name, bytes),
  pathFor: (f: File) => webUtils.getPathForFile(f),
});
