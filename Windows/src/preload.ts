import { contextBridge, ipcRenderer, webUtils } from 'electron';

const on = (channel: string) => (f: (v: any) => void) => {
  const g = (_: unknown, v: unknown) => f(v);
  ipcRenderer.on(channel, g);
  return () => { ipcRenderer.off(channel, g); };
};
contextBridge.exposeInMainWorld('screens', {
  call: (name: string, ...args: unknown[]) => ipcRenderer.invoke('command', name, args),
  onPatch: on('patch'), onView: on('view'), onMidi: on('midi'),
  ready: () => ipcRenderer.send('ready'),
  ended: (kind: 'media' | 'audio', id: string) => ipcRenderer.send('ended', kind, id),
  key: (name: 'next' | 'previous') => ipcRenderer.send('key', name),
  midi: (name: string, bytes: number[]) => ipcRenderer.send('midi', name, bytes),
  pathFor: (f: File) => webUtils.getPathForFile(f),
});
