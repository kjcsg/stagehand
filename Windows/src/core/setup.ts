// A computer's own setup in a file: its outputs, and the choices that aren't in the library. It can be put back on the
// computer it came from, or opened on another one with every output as a test window, to see what that place sees.
// Passwords, keys and the shared folder are never in it.
import type { Prefs, Surface } from './api.ts';
import type { Values } from './plugins.ts';

export interface Setup { stagehandSetup: 1; name: string; saved?: string; surfaces: Surface[]; screensOff: string[]; prefs: Partial<Prefs>; plugins: { id: string; name: string; values: Values }[] }
/** What a setup holds, and how it fits this computer and the library that is open. */
export interface SetupFound { name: string; saved?: string; outputs: string[]; /** It was saved here. */ here: boolean; /** Outputs this library doesn't know. */ unknown: string[]; plugins: string[] }

/** What belongs to one library or one person's leave, and stays as it is when a setup comes in. */
const STAYS = ['sync', 'copyFolder', 'copiedAt', 'searchFolders', 'importFolder', 'ai', 'testVersions'] as const;
export const shareable = (p: Prefs): Partial<Prefs> => { const r: Partial<Prefs> = structuredClone(p); for (const k of STAYS) delete r[k]; return r; };

type Raw = Record<string, any>;
const num = (v: unknown, or: number, lo: number, hi: number) => (Number.isFinite(Number(v)) && v !== null ? Math.min(hi, Math.max(lo, Number(v))) : or), str = (v: unknown, or = '') => (typeof v === 'string' ? v.slice(0, 200) : or), obj = (v: unknown): Raw => (v && typeof v === 'object' && !Array.isArray(v) ? v as Raw : {}), list = (v: unknown): Raw[] => (Array.isArray(v) ? v.filter(x => x && typeof x === 'object') : []);
const display = (v: unknown) => { const d = obj(v); return Number.isFinite(d.id) ? { id: d.id as number, name: str(d.name), width: num(d.width, 1920, 1, 16384), height: num(d.height, 1080, 1, 16384), ...(typeof d.port === 'string' ? { port: str(d.port) } : {}) } : undefined; };
const corners = (v: unknown): v is NonNullable<Surface['corners']> => Array.isArray(v) && v.length === 4 && v.every(c => Array.isArray(c) && c.length === 2 && c.every(Number.isFinite));
function surface(v: Raw): Surface[] {
  const width = num(v.width, 1920, 16, 16384), height = num(v.height, 1080, 16, 16384), kind = ['display', 'ndi', 'window'].includes(v.kind) ? v.kind : 'window', d = display(v.display), k = display(v.keyDisplay);
  const regions = list(v.regions).filter(r => typeof r.screenID === 'string').map(r => ({ screenID: str(r.screenID), ...(typeof r.name === 'string' ? { name: str(r.name) } : {}), x: num(r.x, 0, 0, 16384), y: num(r.y, 0, 0, 16384), w: num(r.w, width, 1, 16384), h: num(r.h, height, 1, 16384) }));
  if (typeof v.id !== 'string' || !regions.length) return [];
  return [{ id: str(v.id), name: str(v.name, 'Output'), kind, on: v.on !== false, width, height, fps: num(v.fps, 60, 1, 240), keying: ['keyfill', 'alpha'].includes(v.keying) ? v.keying : 'none', regions, ...(d ? { display: d } : {}), ...(k ? { keyDisplay: k } : {}), ...(v.straight === true ? { straight: true } : {}), ...(v.delay !== undefined ? { delay: num(v.delay, 0, 0, 10_000) } : {}), ...(corners(v.corners) ? { corners: v.corners } : {}), ...(v.tint && typeof v.tint === 'object' ? { tint: Object.fromEntries(Object.entries(v.tint).filter(([, n]) => Number.isFinite(n))) } : {}), ...(v.sound === true ? { sound: true } : {}) }];
}
/** Outputs as they came from outside, with only what an output can have. */
export const surfacesOf = (v: unknown): Surface[] => list(v).flatMap(surface);
/** Reads a setup, or the settings file an earlier version kept. */
export function readSetup(text: string, called: string): Setup {
  let v: Raw; try { v = obj(JSON.parse(text.replace(/^\uFEFF/, ''))); } catch { throw new Error("That file isn't a Stagehand setup."); }
  const surfaces = list(v.surfaces).flatMap(surface);
  if (!surfaces.length || (v.stagehandSetup !== 1 && !v.prefs)) throw new Error(v.stagehandSetup === 1 ? 'That setup has no outputs in it.' : "That file isn't a Stagehand setup.");
  if (v.stagehandSetup !== undefined && v.stagehandSetup !== 1) throw new Error('That setup is from a newer version of Stagehand.');
  return { stagehandSetup: 1, name: str(v.name) || list(v.rooms).find(r => r.id === v.room)?.name || called, ...(typeof v.saved === 'string' ? { saved: str(v.saved) } : {}), surfaces, screensOff: Array.isArray(v.screensOff) ? v.screensOff.filter((x: unknown) => typeof x === 'string') : [], prefs: shareable(obj(v.prefs) as Prefs), plugins: list(v.plugins).filter(p => typeof p.id === 'string').map(p => ({ id: str(p.id), name: str(p.name, str(p.id)), values: obj(p.values) })) };
}
/** The same outputs as windows on this desktop. Corners and colors make up for a projector, which a window doesn't have. */
export const asWindows = (l: Surface[]): Surface[] => l.map(({ display, keyDisplay, corners, tint, sound, ...s }) => ({ ...structuredClone(s), kind: 'window', keying: s.keying === 'keyfill' ? 'keyfill' : 'none' }));
