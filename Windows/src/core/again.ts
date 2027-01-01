// What was on the screens, kept in a file while something is, so that it can be put back after the app or the computer
// went down. Music is left out: it would start in the middle of the room's silence.
import type { Cue, LiveState } from './live.ts';
import * as M from './model.ts';

const KEPT = ['slide', 'slideShownAt', 'clicks', 'announcement', 'announceShownAt', 'media', 'mediaStartedAt', 'mediaPausedAt', 'props', 'message', 'stageMessage', 'logo', 'stageLayouts', 'timers', 'layers', 'off', 'themeAt'] as const;
export type Kept = { at: number; library: string } & Partial<Pick<LiveState, (typeof KEPT)[number]>>;
type Lib = { show: M.ShowConfig; presentations: M.Presentation[] };

/** Nothing when the screens are empty. */
export function keep(s: LiveState, library: string, at: number): Kept | undefined {
  const up = s.slide || s.announcement || s.media || s.props.length || s.message || s.logo || Object.keys(s.layers).length || Object.values(s.timers).some(t => t.running);
  return up ? { at, library, ...Object.fromEntries(KEPT.flatMap(k => (s[k] === undefined ? [] : [[k, s[k]]]))) } : undefined;
}

/** What of it the library still has. Nothing when that leaves the screens empty. */
export function still(k: Kept, lib: Lib): Partial<LiveState> | undefined {
  const cue = (c?: Cue) => { const p = c && lib.presentations.find(x => x.id === c.presentationID); return p && M.ordered(p)[c!.index] ? c : undefined; };
  const ids = (l: { id: string }[]) => new Set(l.map(x => x.id)), timers = ids(lib.show.timers), props = ids(lib.show.props), layers = ids(M.layersOf(lib.show));
  const some = <T>(r: Record<string, T> | undefined, ok: Set<string>) => Object.fromEntries(Object.entries(r ?? {}).filter(([id]) => ok.has(id)));
  const out: Partial<LiveState> = {
    ...Object.fromEntries(KEPT.flatMap(x => (k[x] === undefined ? [] : [[x, k[x]]]))), slide: cue(k.slide), announcement: cue(k.announcement), props: (k.props ?? []).filter(id => props.has(id)),
    timers: some(k.timers, timers), layers: Object.fromEntries(Object.entries(some(k.layers, layers)).map(([id, l]) => [id, { ...l, cue: cue(l.cue) }]).filter(([, l]) => (l as { cue?: Cue; media?: unknown }).cue || (l as { media?: unknown }).media)),
  };
  if (!out.slide) delete out.clicks;
  return keep({ ...out, props: out.props!, layers: out.layers!, timers: out.timers! } as LiveState, '', 0) && out;
}

/** What it is, in a few words. */
export function called(s: Partial<LiveState>, lib: Lib): string {
  const c = s.slide ?? s.announcement, p = c && lib.presentations.find(x => x.id === c.presentationID);
  return p ? `“${p.name}”, slide ${c!.index + 1}` : s.media ? M.mediaName(s.media) : s.logo ? 'the logo' : s.props?.length ? 'an overlay' : s.message ? 'a message' : 'a running timer';
}
