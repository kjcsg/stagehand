// What to look at before a service, as one list: the outputs, the files and letters the service needs, syncing and plugins.
import type { AppState } from './api.ts';
import * as M from './model.ts';
import { filesIn } from './files.ts';

/** Where each thing is put right. */
export type Place = 'outputs' | 'Media' | 'Sync' | 'Plugins' | 'service' | 'room';
export interface Found { how: 'bad' | 'look' | 'good'; title: string; note?: string; go?: Place }
export interface Around {
  service?: M.Playlist; missing: ReadonlySet<string>; bad: ReadonlySet<string>; /** Files are still being looked at. */ busy: boolean;
  /** The fonts of this computer. Without them nothing is said about fonts. */ fonts?: string[]; now: number;
}

const some = (l: string[], n = 4) => (l.length > n ? `${l.slice(0, n).join(', ')} and ${l.length - n} more` : l.join(', '));
const name = (p: string) => p.split(/[\\/]/).pop()!;
const many = (n: number, one: string, more = one + 's') => `${n} ${n === 1 ? one : more}`;
/** Every font named in something. */
function fontsIn(x: unknown, out = new Set<string>()): Set<string> {
  if (x && typeof x === 'object') for (const [k, v] of Object.entries(x)) if (k === 'font' && typeof v === 'string' && v) out.add(v); else fontsIn(v, out);
  return out;
}

export function check(s: Pick<AppState, 'show' | 'presentations' | 'surfaces' | 'surfaceStates' | 'outputsOn' | 'advice' | 'ndi' | 'sync' | 'prefs' | 'plugins' | 'trial' | 'library'>, a: Around): Found[] {
  const out: Found[] = [], on = s.surfaces.filter(x => x.on), state = (id: string) => s.surfaceStates.find(x => x.id === id);
  if (s.library.readOnly) out.push({ how: 'bad', title: 'Changes are not being saved', note: 'This library was opened without saving.' });
  else if (s.library.unsaved && s.library.problems.length) out.push({ how: 'look', title: "Some changes couldn't be saved", note: s.library.problems.at(-1) });
  if (s.trial) out.push({ how: 'bad', title: `The outputs are test windows of “${s.trial.name}”`, note: 'Go back to this computer\'s own outputs with the button at the top.' });

  // Outputs
  if (!s.surfaces.length) out.push({ how: 'bad', title: 'There are no outputs yet', go: 'outputs' });
  else if (!s.outputsOn) out.push({ how: 'bad', title: 'Outputs are turned off', note: 'Nothing is on the screens until they are on.', go: 'outputs' });
  else {
    const well: string[] = [];
    for (const x of on) {
      const y = state(x.id);
      if (!y?.open) out.push({ how: 'bad', title: `${x.name} isn't showing`, note: y?.notes.join(' ') || (x.kind === 'ndi' ? s.ndi : '') || undefined, go: 'outputs' });
      else if (y.notes.length) out.push({ how: 'look', title: x.name, note: y.notes.join(' '), go: 'outputs' });
      else well.push(x.name);
    }
    const off = s.surfaces.filter(x => !x.on);
    if (!on.length) out.push({ how: 'bad', title: 'Every output is turned off', go: 'outputs' });
    else if (off.length) out.push({ how: 'look', title: `Turned off: ${some(off.map(x => x.name))}`, go: 'outputs' });
    if (well.length) out.push({ how: 'good', title: `Showing: ${some(well, 8)}` });
    for (const t of [s.advice.rate, s.advice.apart]) if (t) out.push({ how: 'look', title: 'Video may not run smoothly', note: t, go: 'outputs' });
  }

  // The service
  const q = a.service, byID = new Map(s.presentations.map(p => [p.id, p]));
  if (!q) out.push({ how: 'look', title: 'No service is open', note: 'Open one on the left, and its songs and media are looked at too.' });
  const songs = q ? q.items.flatMap(i => byID.get(i.kind.presentation?._0 ?? '') ?? []) : [], used: object[] = [...songs, ...(q?.items.flatMap(i => (i.kind.media ? [i.kind.media] : [])) ?? [])];
  if (q) {
    const gone = q.items.filter(i => i.kind.presentation && !byID.has(i.kind.presentation._0)), empty = q.items.filter(i => i.kind.placeholder), blank = [...new Set(songs)].filter(p => !M.ordered(p).some(x => x.slide.enabled));
    if (gone.length) out.push({ how: 'bad', title: `${many(gone.length, 'item')} in the service ${gone.length === 1 ? "isn't" : "aren't"} in the library`, note: some(gone.map(i => i.label ?? 'Without a name')), go: 'service' });
    if (empty.length) out.push({ how: 'look', title: `${many(empty.length, 'place')} in the service still ${empty.length === 1 ? 'waits' : 'wait'} for a presentation`, note: some(empty.map(i => i.kind.placeholder!._0)), go: 'service' });
    if (blank.length) out.push({ how: 'look', title: 'Without any slides', note: some(blank.map(p => p.name)), go: 'service' });
  }
  const files = new Set([...used, s.show].flatMap(x => filesIn(x))), inService = new Set(used.flatMap(x => filesIn(x))), lost = [...files].filter(f => a.missing.has(f)), odd = [...files].filter(f => a.bad.has(f));
  for (const [l, title] of [[lost, 'missing'], [odd, "that can't be shown"]] as const) {
    const here = l.filter(f => inService.has(f)), other = l.filter(f => !inService.has(f));
    if (here.length) out.push({ how: 'bad', title: `${many(here.length, 'media file')} in the service ${title}`.replace(/ missing$/, here.length === 1 ? ' is missing' : ' are missing'), note: some(here.map(name)), go: 'Media' });
    if (other.length) out.push({ how: 'look', title: `${many(other.length, 'media file')} ${title}, outside the service`, note: some(other.map(name)), go: 'Media' });
  }
  if (a.busy) out.push({ how: 'look', title: 'Media files are still being looked at', note: 'This list changes by itself as that goes on.' });
  else if (!lost.length && !odd.length) out.push({ how: 'good', title: q ? 'Every media file of the service is here' : 'No media file is missing' });
  if (a.fonts?.length) {
    const have = new Set(a.fonts.map(f => f.toLowerCase())), want = [...fontsIn([...songs, s.show.themes])].filter(f => !have.has(f.toLowerCase()));
    if (want.length) out.push({ how: 'look', title: `${many(want.length, 'font')} ${want.length === 1 ? "isn't" : "aren't"} on this computer`, note: `${some(want)}. Another font shows in place of ${want.length === 1 ? 'it' : 'them'}.` });
    else out.push({ how: 'good', title: 'Every font is here' });
  }

  // Around it
  const y = s.sync;
  if (s.prefs.sync) {
    const at = s.prefs.sync.at, days = at ? Math.floor((a.now - at) / 86400_000) : 0;
    if (y.error) out.push({ how: 'look', title: "Syncing didn't work", note: y.error, go: 'Sync' });
    else if (y.many) out.push({ how: 'look', title: 'Syncing waits for an answer from you', go: 'Sync' });
    else if (y.doing) out.push({ how: 'look', title: 'Syncing now', note: y.doing, go: 'Sync' });
    else if (!at || days >= 2) out.push({ how: 'look', title: at ? `Last synced ${days} days ago` : 'Not synced yet', go: 'Sync' });
    else out.push({ how: 'good', title: `Synced ${new Date(at).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' })}` });
  }
  const plugs = s.plugins.filter(p => p.on), hurt = plugs.filter(p => p.error || p.state === 'stopped');
  for (const p of hurt) out.push({ how: 'look', title: `The plugin ${p.name} isn't working`, note: p.error, go: 'Plugins' });
  if (plugs.length > hurt.length) out.push({ how: 'good', title: `Plugins running: ${some(plugs.filter(p => !hurt.includes(p)).map(p => p.name), 8)}` });
  const order = { bad: 0, look: 1, good: 2 };
  return out.sort((x, z) => order[x.how] - order[z.how]);
}
