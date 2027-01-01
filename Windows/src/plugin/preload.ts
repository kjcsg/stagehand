// The one line between a plugin's page and the app.
import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('line', {
  call: (name: string, ...args: unknown[]) => ipcRenderer.invoke('plugin', String(name), args),
  on: (f: (m: unknown) => void) => { ipcRenderer.on('plugin', (_, m) => f(m)); },
});
