// The connector each display is on, from Windows. Anywhere else, or when Windows doesn't say, there are none and
// displays are told apart as well as their names and numbers allow.
import { screen, type Display } from 'electron';
import { portOf, targets, type Target } from '../core/displays.ts';
import { note } from './log.ts';

const ACTIVE = 2, NAME = 420;
let ask: (() => (Target & { port?: string })[]) | undefined | null;
function load() {
  const koffi: typeof import('koffi') = require('koffi'), user = koffi.load('user32.dll');
  const sizes = user.func('GetDisplayConfigBufferSizes', 'long', ['uint32_t', 'void *', 'void *']), query = user.func('QueryDisplayConfig', 'long', ['uint32_t', 'void *', 'void *', 'void *', 'void *', 'void *']), info = user.func('DisplayConfigGetDeviceInfo', 'long', ['void *']);
  return () => {
    const np = Buffer.alloc(4), nm = Buffer.alloc(4);
    if (sizes(ACTIVE, np, nm)) return [];
    const paths = Buffer.alloc(Math.max(1, np.readUInt32LE()) * 72), modes = Buffer.alloc(Math.max(1, nm.readUInt32LE()) * 64);
    if (query(ACTIVE, np, paths, nm, modes, null)) return [];
    return targets(paths, modes, np.readUInt32LE(), nm.readUInt32LE()).map(t => {
      // The question is asked in the memory the answer comes in: kind 2 is the monitor's own name.
      const b = Buffer.alloc(NAME); b.writeUInt32LE(2, 0); b.writeUInt32LE(NAME, 4); b.set(t.adapter, 8); b.writeUInt32LE(t.id, 16);
      return info(b) ? t : { ...t, port: portOf(b.toString('utf16le', 164).replace(/\0.*$/s, '')) };
    });
  };
}
let known: { of: string; ports: Map<number, string> } | undefined;
export function ports(all: Display[]): Map<number, string> {
  const none = new Map<number, string>();
  if (process.platform !== 'win32' || ask === null) return none;
  const of = JSON.stringify(all.map(d => [d.id, d.label, d.bounds, d.scaleFactor]));
  if (known?.of === of) return known.ports;
  try {
    ask ??= load();
    const found = ask(), ports = new Map<number, string>();
    for (const d of all) {
      const r = screen.dipToScreenRect(null, d.bounds), t = found.find(t => Math.abs(t.x - r.x) <= 2 && Math.abs(t.y - r.y) <= 2);
      if (t?.port) ports.set(d.id, t.port);
    }
    known = { of, ports };
    return ports;
  } catch (e) { ask = null; note(`The connectors of the displays can't be read: ${(e as Error).message}`); return none; }
}
