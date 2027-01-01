// What a plugin says about itself in its plugin.json, what it may reach, and how what it can do is kept in a macro.
// How plugins are made is in ../../../plugins/README.md.
import type { PanelRow, Values } from '../../../plugins/stagehand.d.ts';
import type { Action } from './model.ts';

export type { PanelRow, Values };
/** What a plugin can be given. Raised when there is more, and a plugin that needs it says so. 2 has `datagrams`. */
export const API = 2;

export interface Field {
  id: string; title: string; note?: string; type: 'text' | 'number' | 'switch' | 'choice' | 'address' | 'password' | 'list'; default?: unknown;
  min?: number; max?: number; step?: number; options?: { id: string; title: string }[];
  /** A choice of the rows in a list in the settings, and what all of them together are called. */
  from?: string; all?: string;
  /** What the running plugin offers to pick from, by this name. Anything else can still be typed. */
  offers?: string;
  /** What one row of a list is called, and what is in it. */
  item?: string; fields?: Field[];
}
export interface PluginAction { id: string; title: string; fields: Field[] }
export interface PluginSpec {
  id: string; name: string; version: string; api: number; main: string; author: string; description: string; license: string;
  /** Names of computers it may reach. "settings" stands for the addresses typed into its own settings. */
  network: string[]; show: 'none' | 'read' | 'run'; settings: Field[]; actions: PluginAction[];
}
export interface PluginInfo extends Omit<PluginSpec, 'api' | 'main' | 'network' | 'show'> {
  on: boolean; state: 'off' | 'starting' | 'running' | 'stopped'; error?: string; /** What it may do, in words. */ may: string[];
  /** Passwords are only told as being there. */ values: Values; panel: PanelRow[]; offers: Offers; log: string[]; /** The folder it is being worked on in. */ folder?: string;
}
export interface ShopPlugin { id: string; name: string; version: string; author: string; description: string; may: string[]; /** Only when this version of the app can run it. */ fits: boolean }

export type Offers = Record<string, { id: string; title: string }[]>;

const TYPES = ['text', 'number', 'switch', 'choice', 'address', 'password', 'list'];
const plain = (v: unknown): v is Record<string, any> => !!v && typeof v === 'object' && !Array.isArray(v);
const ID = /^[a-z0-9][a-z0-9-]{1,48}$/, KEY = /^[a-zA-Z][\w-]{0,48}$/, WEB = /^(?=.{1,253}$)[a-z0-9-]+(\.[a-z0-9-]+)*$/;

/** Reads a plugin.json. What is wrong with it is said so that its author can put it right. */
export function readSpec(text: string): PluginSpec {
  let j: any; try { j = JSON.parse(text.replace(/^\uFEFF/, '')); } catch (e) { throw new Error(`plugin.json isn't valid JSON: ${(e as Error).message}`); }
  if (!plain(j)) throw new Error("plugin.json doesn't describe a plugin.");
  const words = (v: unknown, what: string, most: number, need = true) => { if (v === undefined && !need) return ''; if (typeof v !== 'string' || (need && !v.trim()) || v.length > most) throw new Error(`plugin.json: ${what} has to be words, at most ${most} letters.`); return v.trim(); };
  const id = words(j.id, 'id', 49), version = words(j.version, 'version', 30), main = words(j.main ?? 'main.js', 'main', 100);
  if (!ID.test(id)) throw new Error('plugin.json: id can have small letters, numbers and hyphens, such as "projector-power".');
  if (!/^\d+\.\d+\.\d+(-[\w.]+)?$/.test(version)) throw new Error('plugin.json: version has to look like 1.0.0.');
  if (!Number.isInteger(j.api) || j.api < 1) throw new Error(`plugin.json: api is missing. It is ${API} for now.`);
  if (j.api > API) throw new Error('This plugin needs a newer version of Stagehand.');
  if (!inside(main) || !/\.m?js$/.test(main)) throw new Error('plugin.json: main has to be a .js file in the plugin.');
  const list = (v: unknown, what: string): any[] => { if (v === undefined) return []; if (!Array.isArray(v) || v.length > 100) throw new Error(`plugin.json: ${what} has to be a list.`); return v; };
  const once = (l: { id: string }[], what: string) => { const twice = l.find((x, i) => l.findIndex(y => y.id === x.id) !== i); if (twice) throw new Error(`plugin.json: ${what} has "${twice.id}" twice.`); };
  const fields = (v: unknown, what: string, types: string[]): Field[] => {
    const l = list(v, what).map((f): Field => {
      const at = `${what}, "${f?.id}"`;
      if (!plain(f) || typeof f.id !== 'string' || !KEY.test(f.id) || f.id === 'id' || f.id in {}) throw new Error(`plugin.json: each of ${what} needs an id of letters and numbers, other than "id".`);
      if (!types.includes(f.type)) throw new Error(`plugin.json: ${at} has the type "${f.type}". It can be ${types.join(', ')}.`);
      const o: Field = { id: f.id, type: f.type, title: words(f.title, `the title of ${at}`, 80) };
      if (f.note !== undefined) o.note = words(f.note, `the note of ${at}`, 400);
      if (f.default !== undefined) { if (f.type === 'password' || f.type === 'list') throw new Error(`plugin.json: ${at} can't have a default.`); o.default = f.default; }
      for (const k of ['min', 'max', 'step'] as const) if (f[k] !== undefined) { if (!Number.isFinite(f[k])) throw new Error(`plugin.json: ${k} of ${at} has to be a number.`); o[k] = f[k]; }
      if (f.offers !== undefined) { if (f.type !== 'text' && f.type !== 'number') throw new Error(`plugin.json: only text and numbers can have offers, and ${at} is a ${f.type}.`); o.offers = words(f.offers, `offers of ${at}`, 49); }
      if (f.type === 'choice') {
        if (f.from !== undefined) { o.from = words(f.from, `from of ${at}`, 49); if (f.all !== undefined) o.all = words(f.all, `all of ${at}`, 80); }
        else { o.options = list(f.options, `the options of ${at}`).map(x => ({ id: words(x?.id, `an option's id in ${at}`, 200), title: words(x?.title, `an option's title in ${at}`, 200) })); if (!o.options.length) throw new Error(`plugin.json: ${at} needs options.`); once(o.options, at); }
      }
      if (f.type === 'list') { o.item = words(f.item ?? 'Item', `item of ${at}`, 40); o.fields = fields(f.fields, `the fields of ${at}`, TYPES.filter(t => t !== 'list')); if (!o.fields.length) throw new Error(`plugin.json: ${at} needs fields.`); }
      return o;
    });
    once(l, what); return l;
  };
  const settings = fields(j.settings, 'settings', TYPES);
  const actions = list(j.actions, 'actions').map((a): PluginAction => { if (!plain(a) || typeof a.id !== 'string' || !KEY.test(a.id)) throw new Error('plugin.json: each action needs an id of letters and numbers.'); return { id: a.id, title: words(a.title, `the title of the action "${a.id}"`, 80), fields: fields(a.fields, `the fields of the action "${a.id}"`, TYPES.filter(t => t !== 'list' && t !== 'password')) }; });
  once(actions, 'actions');
  for (const f of [...settings, ...settings.flatMap(x => x.fields ?? []), ...actions.flatMap(a => a.fields)]) if (f.from && !settings.some(x => x.id === f.from && x.type === 'list')) throw new Error(`plugin.json: "${f.id}" takes its choices from "${f.from}", which isn't a list in the settings.`);
  const network = list(j.network, 'network').map(h => { const n = typeof h === 'string' ? h.toLowerCase() : ''; if (!WEB.test(n)) throw new Error(`plugin.json: network can have "settings" and names such as "api.example.com". "${h}" isn't one.`); return n; });
  const show = j.show ?? 'none'; if (!['none', 'read', 'run'].includes(show)) throw new Error('plugin.json: show can be "read" or "run".');
  return { id, name: words(j.name, 'name', 60), version, api: j.api, main, author: words(j.author, 'author', 80), description: words(j.description, 'description', 600), license: words(j.license, 'license', 60, false), network: [...new Set(network)], show, settings, actions };
}

/** A path that stays in the plugin's folder, on every system. */
export const inside = (p: string) => p.length < 200 && p.split('/').every(x => /^[\w][\w .-]*$/.test(x) && !/[. ]$/.test(x));

/** What it may do, in the words the person is asked to agree to. */
export function may(s: PluginSpec): string[] {
  const hosts = s.network.filter(h => h !== 'settings');
  return [
    ...(s.network.includes('settings') ? ['Connect to the addresses you type into its settings'] : []), ...(hosts.length ? [`Connect to ${hosts.join(', ')}`] : []),
    ...(s.show !== 'none' ? ["See what is on the screens, and the names and words in your library"] : []), ...(s.show === 'run' ? ['Run the screens: slides, looks, macros, timers and clears'] : []),
  ];
}

/** The computer in an address, however it was typed: "http://10.0.0.5:80/x" is 10.0.0.5. */
export function hostOf(v: unknown): string {
  const t = String(v ?? '').trim(); if (!t) return '';
  try { return new URL(/^[a-z]+:\/\//i.test(t) ? t.replace(/^[a-z]+:/i, 'http:') : `http://${/^[^[]*:[^:]*:/.test(t) ? `[${t}]` : t}`).hostname.replace(/\.$/, '').replace(/^\[|\]$/g, ''); } catch { return ''; }
}
/** How a plugin may reach a computer: its person typed it in, or the plugin said so when it was added. */
export function reaches(s: PluginSpec, values: Values, host: string): 'typed' | 'named' | undefined {
  const h = hostOf(host); if (!h) return undefined;
  const typed = (l: Field[], v: Values): string[] => l.flatMap(f => (f.type === 'address' ? [hostOf(v[f.id])] : f.type === 'list' ? (v[f.id] ?? []).flatMap((r: Values) => typed(f.fields!, r)) : []));
  if (s.network.includes('settings') && typed(s.settings, values).includes(h)) return 'typed';
  return h !== 'settings' && s.network.includes(h) ? 'named' : undefined;
}

/** A hardware address as twelve letters, however it was typed. Undefined when it isn't one. */
export const macOf = (v: unknown) => { const t = String(v ?? '').trim().toLowerCase(); return /^[0-9a-f]{12}$|^([0-9a-f]{2}-){5}[0-9a-f]{2}$|^([0-9a-f]{2}:){5}[0-9a-f]{2}$/.test(t) ? t.replace(/[:-]/g, '') : undefined; };
/** Only equipment whose hardware address its person typed in can be woken. */
export function wakes(s: PluginSpec, values: Values, mac: string): boolean {
  const typed = (l: Field[], v: Values): boolean => l.some(f => (f.type === 'text' ? macOf(v[f.id]) === mac : f.type === 'list' && (v[f.id] ?? []).some((r: Values) => typed(f.fields!, r))));
  return s.network.includes('settings') && typed(s.settings, values);
}

/** Stands for a password that is saved, in place of the password itself. */
export const KEPT = '\u2022\u2022\u2022\u2022\u2022\u2022';
/** The values for these fields and nothing else, each of its own kind. A password told as kept stays what it was. */
export function valuesFor(fields: Field[], given: unknown, before: Values = {}): Values {
  const g = plain(given) ? given : {}, out: Values = {};
  for (const f of fields) {
    const v = Object.hasOwn(g, f.id) ? g[f.id] : f.default;
    if (f.type === 'number') { const n = Number(v ?? f.min ?? 0); out[f.id] = Math.min(f.max ?? Infinity, Math.max(f.min ?? -Infinity, Number.isFinite(n) ? n : 0)); }
    else if (f.type === 'switch') out[f.id] = v === true;
    else if (f.type === 'list') { const seen = new Set<string>(); out[f.id] = (Array.isArray(v) ? v : []).filter(plain).slice(0, 200).flatMap(r => { const id = typeof r.id === 'string' && /^[\w-]{1,60}$/.test(r.id) ? r.id : ''; if (!id || seen.has(id)) return []; seen.add(id); return [{ id, ...valuesFor(f.fields!, r, (before[f.id] ?? []).find((x: Values) => x.id === id)) }]; }); }
    else if (f.type === 'choice') out[f.id] = typeof v === 'string' ? v : f.from ? (f.all ? 'all' : '') : f.options![0].id;
    else { const t = String(v ?? '').slice(0, 10_000); out[f.id] = f.type === 'password' && t === KEPT ? (before[f.id] ?? '') : f.type === 'address' ? t.trim() : t; }
  }
  return out;
}
/** The same values with something else in place of each password. */
export function passwords(fields: Field[], v: Values, f: (p: any) => unknown): Values {
  return { ...v, ...Object.fromEntries(fields.flatMap(x => (x.type === 'password' && v[x.id] ? [[x.id, f(v[x.id])]] : x.type === 'list' ? [[x.id, (v[x.id] ?? []).map((r: Values) => passwords(x.fields!, r, f))]] : []))) };
}
export const choices = (f: Field, settings: Field[], values: Values): { id: string; title: string }[] => {
  if (!f.from) return f.options ?? [];
  const l = settings.find(x => x.id === f.from), names = ['text', 'address'].flatMap(t => l?.fields?.find(x => x.type === t)?.id ?? []);
  return [...(f.all ? [{ id: 'all', title: f.all }] : []), ...(values[f.from] ?? []).map((r: Values, i: number) => ({ id: r.id, title: String(names.map(n => r[n]).find(Boolean) ?? `${l?.item ?? 'Item'} ${i + 1}`) }))];
};

// MARK: In macros and on slides

/**
 * What a plugin does is kept as words to send nowhere. Every version of the library format has those, so the original
 * Mac app and older versions keep them when they save, and can't do anything with them.
 */
export const pluginAction = (plugin: string, action: string, values: Values = {}): Action => (plugin === 'onyx' && toOnyx(action, values)) || ({ sendTCP: { host: '', port: 1, text: `plugin:${plugin}/${action} ${JSON.stringify(values)}` } });
export function asPlugin(a: Action): { plugin: string; action: string; values: Values } | undefined {
  const v = a.sendTCP, lights = v && fromOnyx(v); if (lights) return { plugin: 'onyx', ...lights };
  const m = v && !v.host && /^plugin:([a-z0-9-]+)\/([\w-]+)(?: (.*))?$/s.exec(String(v.text ?? ''));
  if (!m) return undefined;
  let values: unknown; try { values = JSON.parse(m[3] || '{}'); } catch { /* changed by hand */ }
  return { plugin: m[1], action: m[2], values: plain(values) ? values : {} };
}

/**
 * Lighting was part of the app before it was a plugin. What it does is still kept the way it was then, so that libraries
 * shared with an older version go on working on both. Each is a command of Onyx's, and what goes with it.
 */
const ONYX: Record<string, { action: string; with?: 'cuelist' | 'cue' | 'level' }> = {
  GQL: { action: 'go', with: 'cuelist' }, GTQ: { action: 'goto', with: 'cue' }, PQL: { action: 'pause', with: 'cuelist' }, RQL: { action: 'release', with: 'cuelist' }, SQL: { action: 'level', with: 'level' },
  RAQL: { action: 'releaseAll' }, RAQLDF: { action: 'releaseDimmer' }, RAO: { action: 'releaseOverrides' }, RAQLO: { action: 'releaseBoth' }, CLRCLR: { action: 'clear' },
};
function toOnyx(action: string, v: Values): Action | undefined {
  const [word, x] = Object.entries(ONYX).find(([, y]) => y.action === action) ?? [], n = v.cuelist ?? 1;
  const text = action === 'command' ? String(v.text ?? '') : !word ? undefined : !x!.with ? word : `${word} ${n}${x!.with === 'cue' ? `,${v.cue ?? 1}` : x!.with === 'level' ? `,${Math.round((v.level ?? 100) * 2.55)}` : ''}`;
  return text === undefined ? undefined : { sendTCP: { host: '', port: 2323, device: 'onyx', text } };
}
function fromOnyx(v: any): { action: string; values: Values } | undefined {
  const text = String(v.text ?? ''), m = /^([A-Z]+)(?: (\d+)(?:,(\d+(?:\.\d+)?))?)?$/.exec(text.trim()), x = m && Object.hasOwn(ONYX, m[1]) ? ONYX[m[1]] : undefined, whole = x && !!m![2] === !!x.with && !!m![3] === (x.with === 'cue' || x.with === 'level');
  // The original Mac app leaves out the word that says what it is for.
  if (v.device !== 'onyx' && (v.device || v.host || v.port !== 2323 || !whole)) return undefined;
  if (!whole) return { action: 'command', values: { text } };
  return { action: x.action, values: { ...(m![2] ? { cuelist: Number(m![2]) } : {}), ...(x.with === 'cue' ? { cue: Number(m![3]) } : x.with === 'level' ? { level: Math.min(100, Math.round(Number(m![3]) / 0.255) / 10) } : {}) } };
}

/** The plugins on this computer, for naming what they do. */
let here: PluginInfo[] = [];
export const usePlugins = (l: PluginInfo[]) => { here = l; };
export const pluginsHere = () => here;
export function pluginWords(a: Action): string | undefined {
  const x = asPlugin(a); if (!x) return undefined;
  const p = here.find(y => y.id === x.plugin), act = p?.actions.find(y => y.id === x.action);
  if (!p || !act) return `${p?.name ?? x.plugin}: ${x.action} (${p ? 'not in this version of the plugin' : "the plugin isn't on this computer"})`;
  const v = valuesFor(act.fields, x.values), said = act.fields.flatMap(f => (f.type === 'switch' ? (v[f.id] ? [f.title] : []) : f.offers ? [p.offers?.[f.offers]?.find(o => o.id === String(v[f.id]))?.title ?? String(v[f.id])] : f.type === 'choice' ? [choices(f, p.settings, p.values).find(o => o.id === v[f.id])?.title ?? 'something deleted'] : v[f.id] === '' ? [] : [String(v[f.id])]));
  return `${p.name}: ${act.title}${said.length ? ` (${said.join(', ')})` : ''}`;
}
