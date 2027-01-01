import { contextBridge, ipcRenderer } from 'electron';
// All that the strip above a song site can do.
contextBridge.exposeInMainWorld('songs', { ask: (what: string) => ipcRenderer.send('songbar', what), on: (f: (b: unknown) => void) => { ipcRenderer.on('songbar', (_, b) => f(b)); ipcRenderer.send('songbar-ready'); } });
