// Which display an output goes to. Two capture or output cards of one make look exactly alike to the system, so they
// are told apart by the connector they are on.
import type { DisplayInfo, DisplayRef } from './api.ts';

export interface Seen { id: number; name: string; width: number; height: number; port?: string }
export const refOf = (d: DisplayInfo): DisplayRef => ({ id: d.id, name: d.system ?? d.name, width: d.width, height: d.height, ...(d.port ? { port: d.port } : {}) });
/** What a display is called here: by its connector where that is known, as the system may number displays anew. */
export const nameKey = (d: { id: number; port?: string }) => d.port ?? String(d.id);

/**
 * The display that was chosen, or none. `others` are the ones other outputs were set to: when a display is unplugged, its
 * output must not move onto its twin that carries something else.
 */
export function choose<T extends Seen>(o: DisplayRef, all: T[], others: DisplayRef[] = []): T | undefined {
  const named = all.filter(d => d.name === o.name), on = o.port ? named.find(d => d.port === o.port) : undefined;
  if (on) return on;
  const free = all.filter(d => !(o.port && d.port && others.some(x => x.port === d.port && x.name === d.name))), byID = free.find(d => d.id === o.id);
  if (byID && byID.name === o.name) return byID;
  const alike = free.filter(d => d.name === o.name && d.width === o.width && d.height === o.height);
  return alike.length === 1 ? alike[0] : byID;
}

/** The connector in the name Windows has for a monitor: \\?\DISPLAY#BMD0001#5&2f3a1b&0&UID4352#{…}. */
export const portOf = (path: string) => /^\\\\\?\\DISPLAY#[^#]*#([^#]+)#/i.exec(path)?.[1].toLowerCase();

/** A name that two displays share tells nothing apart. */
export const single = (l: [number, string | undefined][]) => new Map(l.filter((x): x is [number, string] => !!x[1] && l.filter(y => y[1] === x[1]).length === 1));

const PATH = 72, MODE = 64;
export interface Target { adapter: Uint8Array; id: number; x: number; y: number; w: number; h: number }
/** Reads what Windows answers about the displays in use: each monitor with its place on the desktop. */
export function targets(paths: Uint8Array, modes: Uint8Array, np: number, nm: number): Target[] {
  const p = new DataView(paths.buffer, paths.byteOffset, paths.byteLength), m = new DataView(modes.buffer, modes.byteOffset, modes.byteLength), out: Target[] = [];
  for (let i = 0; i < np; i++) {
    const at = i * PATH, mode = p.getUint32(at + 12, true), k = mode * MODE;
    if (mode >= nm || m.getUint32(k, true) !== 1) continue;
    out.push({ adapter: paths.slice(at + 20, at + 28), id: p.getUint32(at + 28, true), w: m.getUint32(k + 16, true), h: m.getUint32(k + 20, true), x: m.getInt32(k + 28, true), y: m.getInt32(k + 32, true) });
  }
  return out;
}
