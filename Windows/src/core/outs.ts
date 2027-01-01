// Every part of every output is a screen of its own: it has a name, a size and its place in the looks. The outputs
// belong to this computer; the screens are in the library, so looks and slides can speak of them. This keeps the
// two in step.
import * as M from './model.ts';
import type { Surface } from './api.ts';

export interface Settled { surfaces: Surface[]; screens: M.ScreenConfig[]; looks: M.Look[]; /** Screens two outputs shared, and the copy each made. */ copies: [string, string][] }

export function settle(show: Pick<M.ShowConfig, 'screens' | 'looks'>, given: Surface[]): Settled {
  const seen = new Set<string>(), screens: M.ScreenConfig[] = [], copies: [string, string][] = [], old = (id: string) => show.screens.find(s => s.id === id);
  const surfaces = given.map((o): Surface => {
    let name = o.name;
    const list = o.regions.length ? o.regions : [{ screenID: M.uuid(), x: 0, y: 0, w: o.width, h: o.height }], one = list.length === 1;
    const regions = list.map((r, i) => {
      let was = old(r.screenID), id = r.screenID;
      // A part just cut from an output starts out showing what the output did.
      const from = was ?? list.map(x => old(x.screenID)).find(Boolean);
      if (!was && from) copies.push([from.id, id]);
      if (seen.has(id)) { id = M.uuid(); if (was) copies.push([was.id, id]); }
      seen.add(id);
      // An output nobody has named takes the name its screen had.
      if (one && r.name === undefined && was && /^New (Display|NDI|Test Window)\b/.test(o.name)) name = was.name;
      const called = one ? name : r.name ?? was?.name ?? `${o.name} ${i + 1}`;
      screens.push({ role: 'audience', output: { none: {} }, enabled: true, ...from, id, name: called, width: r.w, height: r.h });
      return { ...r, screenID: id, name: called };
    });
    return { ...o, name, regions };
  });
  // One this computer has no output for keeps its place and its looks, and waits for a display to be chosen.
  for (const s of show.screens) if (!seen.has(s.id)) {
    surfaces.push({ id: M.uuid(), name: s.name, kind: 'display', on: false, width: s.width, height: s.height, fps: 60, keying: 'none', regions: [{ screenID: s.id, name: s.name, x: 0, y: 0, w: s.width, h: s.height }] });
    screens.push(s);
  }
  const looks = show.looks.map(l => copies.reduce((a, [from, to]) => M.withLookFor(a, to, structuredClone(M.lookFor(a, from))), l));
  // Computers that share a library have their outputs in different orders. The library keeps its own, and a new one goes after the one before it.
  const order = show.screens.map(x => x.id).filter(id => screens.some(x => x.id === id));
  screens.forEach((x, i) => { if (!order.includes(x.id)) order.splice(i ? order.indexOf(screens[i - 1].id) + 1 : 0, 0, x.id); });
  screens.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  return { surfaces, screens, looks, copies };
}

/** The library without screens whose output was deleted. */
export function without(show: Pick<M.ShowConfig, 'screens' | 'looks'>, gone: string[]) {
  return {
    screens: show.screens.filter(s => !gone.includes(s.id)),
    looks: show.looks.map(l => ({ ...l, screens: l.screens.filter((x, i) => !gone.includes((i % 2 ? l.screens[i - 1] : x) as string)) })),
  };
}

/** Gives stage items that wait for an output by name the one that now has it. Nothing to change gives undefined. */
export function connect(show: Pick<M.ShowConfig, 'screens' | 'stageLayouts'>): M.StageLayout[] | undefined {
  let changed = false;
  const layouts = show.stageLayouts.map(l => ({ ...l, items: l.items.map(i => {
    if (i.kind !== 'screen' || !i.screenName || show.screens.some(s => s.id === i.screenID)) return i;
    const s = show.screens.find(x => x.name.toLowerCase() === i.screenName!.toLowerCase());
    if (!s) return i;
    changed = true; return { ...i, screenID: s.id };
  }) }));
  return changed ? layouts : undefined;
}
