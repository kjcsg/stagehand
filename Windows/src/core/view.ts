// What one screen shows, worked out from the library and the live state. Output windows are sent this and only
// draw it; the operator window works out the same thing for its previews.
import type { Corners, Mix, Tint } from './mix.ts';
import type { TestPicture } from './api.ts';
import * as M from './model.ts';
import { chartKey } from './chords.ts';
import { elementAt, elementsAt, layoutAt, shapeOf, slideAt, themeAt } from './sizes.ts';
import { step, type LiveState, type TimerRun, type Cue } from './live.ts';
import { steps } from './builds.ts';

export interface ShownSlide {
  /** When its theme went up, which can be slides ago. */ themeStart?: number;
  /** Seconds after `start` that the copyright line fades out. */ fades?: number;
  key: string; slide: M.Slide; theme: M.Theme; start: number; transition: M.Transition; themeBackground: boolean; lowerThird?: M.LowerThird;
  /** When each press of Next came, for words that wait for them. */ clicks?: number[];
}
export interface TimerInfo { def: M.TimerDef; run?: TimerRun }
export interface StageView {
  layout: M.StageLayout; current?: M.PlaySlide; next?: M.PlaySlide; currentTheme?: M.Theme; nextTheme?: M.Theme;
  itemName: string; key?: string; chartKey?: string; message?: string;
  /** The video that is on, for its countdown; and what other outputs show, for a layout that watches them. */
  media?: ViewMedia; music?: LiveState['musicClock']; screens?: Record<string, ScreenView>;
}
export interface ViewMedia { ref: M.MediaRef; startedAt: number; pausedAt?: number; /** Different each time it's started. */ play: string; /** Which clock it runs on, for the player that is heard to set it by. */ clock?: string }
/** What one layer has on one screen; the layers are drawn in order, the first at the bottom. */
export interface ViewLayer { id: string; media?: ViewMedia; slide?: ShownSlide; announcement?: ShownSlide; extra?: ShownSlide; /** What the slide's theme has for this layer. */ themed?: ShownSlide; props?: M.Prop[]; message?: M.SlideElement }
export interface ScreenView {
  screenID: string; name: string; role: 'audience' | 'stage'; width: number; height: number;
  layers: ViewLayer[]; mediaTransition: M.Transition; slideTransition: M.Transition; announceTransition: M.Transition; defaultTheme: M.Theme; stage?: StageView;
  timers: TimerInfo[]; serviceTimes: M.ServiceTime[];
  /** What is on now and next, when something on it shows that. */
  about?: StageView;
}
/** What one window draws: the outputs in it, each a part of the window, 0 to 1. They are one frame, so they never drift apart. */
export interface WallView { /** A test window's own shape, width by height: however the window is pulled, the picture keeps it. */ shape?: number; parts: SurfaceView[]; sound: Sound; frameRate?: boolean; logo?: string; /** Files that have become playable since the app opened. */ turned?: string[] }
type Part = { x: number; y: number; w: number; h: number };
/** One output: a screen, or several side by side. Regions are parts of the output, 0 to 1. */
export interface SurfaceView {
  id: string; at: Part;
  /** Where the key goes when it's in the same window: the fill's own pixels, turned to white wherever they are solid. */
  matte?: Part;
  /** This output is only the key, because its fill is in another window. */
  key: boolean;
  /** Colors left whole where they are see-through. */
  straight?: boolean;
  /** Seconds this output waits, to line up with a slower one. */
  delay: number;
  corners?: Corners; tint?: Tint;
  /** Nothing behind the picture, for keying. */
  transparent: boolean;
  regions: { x: number; y: number; w: number; h: number; view?: ScreenView; audible: boolean; test?: TestPicture; name?: string; w0: number; h0: number }[];
}
export interface Sound { video: number; music: number; device?: string; muted?: boolean; /** How video sound is sent on, when it doesn't go straight out. */ mix?: Mix }

type Lib = { show: M.ShowConfig; presentations: M.Presentation[] };
const find = <T extends { id: string }>(a: T[], id?: string) => (id ? a.find(x => x.id === id) : undefined);

/** A presentation's theme: its own, else its type's, else the first; with its build for every slide. */
export function themeFor(show: M.ShowConfig, p: M.Presentation, s?: M.Slide): M.Theme {
  return withBuild(find(show.themes, s?.themeID) ?? find(show.themes, p.themeID) ?? find(show.themes, show.typeThemes?.[p.kind]) ?? show.themes[0], p);
}
function withBuild(t: M.Theme, p: M.Presentation): M.Theme {
  if (p.build?.off) return { ...t, text: { ...t.text, animation: undefined } };
  if (p.build?.own) return { ...t, text: { ...t.text, animation: M.fillAnimation(p.build.own._0) } };
  return t;
}

/** How many presses of Next the words of a slide wait for, on the output that needs the most. */
export function stepsOf(lib: Lib, cue?: Cue): number {
  const p = find(lib.presentations, cue?.presentationID), ps = playSlide(lib, cue), { show } = lib, look = find(show.looks, show.lookID) ?? show.looks[0];
  if (!p || !ps || p.kind === 'announcement') return 0;
  const others = look ? show.screens.filter(c => c.role === 'audience').flatMap(c => { const id = M.lookFor(look, c.id).themeID; return id ? find(show.themes, p.streamThemeID) ?? find(show.themes, id) ?? [] : []; }) : [];
  return Math.max(steps(ps.slide.elements, [themeFor(show, p, ps.slide).text]), steps(M.flattened(ps.slide).elements, others.map(t => withBuild(t, p).text)));
}

export function playSlide(lib: Lib, cue?: Cue): M.PlaySlide | undefined {
  const p = find(lib.presentations, cue?.presentationID);
  return p && cue ? M.ordered(p)[cue.index] : undefined;
}

/** The line a song must carry, on the slides that carry it. */
export const COPYRIGHT_WORDS = '{title} by {author}  ·  © {year} {publisher}  ·  CCLI Song #{song}  ·  CCLI License #{license}';
/** Parts with nothing to fill them are left out, with the dots between them. */
export function copyrightWords(words: string, p: { name: string; ccli: M.CCLIInfo }, license: string): string {
  const i = p.ccli, v: Record<string, string> = { title: p.name, author: i.author, publisher: i.publisher, year: i.copyrightYear, song: i.songNumber, license };
  return words.split('\n').map(line => line.split('·').flatMap(part => {
    const names = [...part.matchAll(/\{(\w+)\}/g)].map(m => m[1].toLowerCase()).filter(n => n in v);
    if (names.length && names.every(n => !v[n])) return [];
    const t = part.replace(/\{(\w+)\}/g, (all, n: string) => v[n.toLowerCase()] ?? all).replace(/ by\s*$/, '').replace(/ {2,}/g, ' ').trim();
    return t ? [t] : [];
  }).join('  ·  ')).filter(Boolean).join('\n');
}
export const copyrightBox = (c: M.Copyright): M.SlideElement => M.element({ id: 'copyright', text: c.words ?? COPYRIGHT_WORDS, box: c.box ?? { x: 60, y: 1070 - c.size * 3, w: 1800, h: c.size * 3 }, fill: c.fill, rotation: c.rotation, bySize: c.bySize, style: c.style ?? M.textStyle({ size: c.size, weight: 500, lineSpacing: 2, vAlign: 'bottom' }) });
function copyrightLine(show: M.ShowConfig, p: M.Presentation, index: number): M.SlideElement | undefined {
  const c = M.copyrightOf(show), i = p.ccli;
  if (!c.on || p.kind !== 'song' || !(i.author || i.publisher || i.songNumber)) return undefined;
  const worded = M.ordered(p).map((x, k) => (M.plainText(x.slide).trim() ? k : -1)).filter(k => k >= 0), first = index === worded[0], last = index === worded.at(-1);
  if (!(c.where === 'start' ? index === 0 : c.where === 'every' ? worded.includes(index) : c.where === 'first' ? first : c.where === 'last' ? last : first || last)) return undefined;
  const text = copyrightWords(c.words ?? COPYRIGHT_WORDS, p, c.license);
  return text ? { ...copyrightBox(c), text } : undefined;
}

const fits = new WeakMap<M.MediaRef, Map<string, M.MediaRef>>();
/** The same media filling its frame another way. The same one each time, so a view that hasn't changed stays the same. */
export function fittedAs(m: M.MediaRef, fit: M.MediaFit): M.MediaRef {
  if (m.kind === 'color' || m.kind === 'audio') return m;
  let l = fits.get(m); if (!l) fits.set(m, (l = new Map()));
  let v = l.get(fit); if (!v) l.set(fit, (v = { ...m, adjust: { ...m.adjust, scaling: fit === 'blur' ? 'fit' as const : fit, blurFill: fit === 'blur' } }));
  return v;
}

/** For words kept from an earlier slide: all of them have come. */
const DONE = Array<number>(2000).fill(0);
const NOTHING = M.slide({ id: 'nothing', elements: [] });
/** One output. A stage display can show others, but not one that is itself inside another. */
export function screenView(lib: Lib, live: LiveState, screenID: string, transparent = false, inside = false): ScreenView | undefined {
  const { show } = lib, screen = find(show.screens, screenID);
  if (!screen) return undefined;
  const p = find(lib.presentations, live.slide?.presentationID), ps = playSlide(lib, live.slide);
  const look = { ...M.lookFor(find(show.looks, show.lookID) ?? show.looks[0], screenID) };
  if (look.songsWordsOnly && p?.kind === 'song') look.layers = look.layers.filter(l => l !== M.mainMediaLayer(show));
  const shape = shapeOf(screen), at = (t: M.Theme) => themeAt(t, shape);
  const base = {
    screenID, name: screen.name, role: screen.role, width: screen.width, height: screen.height, layers: [] as ViewLayer[], defaultTheme: show.themes[0],
    slideTransition: screen.slideTransition ?? live.slideTransition, mediaTransition: screen.mediaTransition ?? live.mediaTransition,
    announceTransition: screen.slideTransition ?? live.announceTransition,
    timers: show.timers.map(def => ({ def, run: live.timers[def.id] })), serviceTimes: show.serviceTimes,
  };

  if (screen.role === 'stage') {
    const layout = find(show.stageLayouts, live.stageLayouts[screenID] ?? look.stageLayoutID ?? screen.stageLayoutID) ?? show.stageLayouts[0];
    return { ...base, stage: stageView(lib, live, layoutAt(layout, shape), inside) };
  }

  const on = M.layersOf(show).filter(l => look.layers.includes(l.id)), main = M.mainLayer(show), mainMedia = M.mainMediaLayer(show);
  const slideTheme = p && ps && themeFor(show, p, ps.slide), looks = p && look.themeID ? find(show.themes, p.streamThemeID) ?? find(show.themes, look.themeID) : undefined;
  /** The theme this screen really uses. A lower third has none. */
  const theme = slideTheme && at(looks ? withBuild(looks, p!) : slideTheme), themed = find(show.lowerThirds, look.lowerThirdID) ? undefined : theme;
  const up = (t?: M.Theme) => live.themeAt?.[t?.id ?? ''] ?? live.slideShownAt;
  // A theme set for this output gives its own media, and the slide's theme fills the layers it leaves empty.
  const fades = M.copyrightOf(show).seconds, fit = look.mediaFit === 'own' ? undefined : look.mediaFit ?? screen.mediaFit;
  const mediaOn = (id: string): ViewMedia | undefined => { const v = mediaAs(id); return v && fit ? { ...v, ref: fittedAs(v.ref, fit) } : v; };
  const mediaAs = (id: string): ViewMedia | undefined => {
    if (id === mainMedia) {
      const ref = live.media ?? (live.logo ? show.logo : undefined);
      if (ref) return { ref, startedAt: live.mediaStartedAt, pausedAt: live.mediaPausedAt, play: live.media ? String(live.mediaPlay) : 'logo', ...(live.media ? { clock: `main ${live.mediaPlay}` } : {}) };
    }
    const l = live.layers[id], from = theme?.layerMedia?.[id] ? theme : slideTheme, own = id !== mainMedia && live.off?.includes(id) ? undefined : from?.layerMedia?.[id], since = up(from);
    const by = (clock: string, at: number) => ({ startedAt: at + (live.late?.[clock] ?? 0), clock });
    return l?.media ? { ref: l.media, ...by(`${id} ${l.mediaAt}`, l.mediaAt), play: String(l.mediaAt) } : own && { ref: own, ...by(`theme ${since}`, since), play: 'theme' };
  };
  // A theme's own background shows only where no layer under the words has media.
  const under = on.slice(0, on.findIndex(l => l.id === main) + 1), themeBackground = !transparent && !show.noBackgrounds && !under.some(l => mediaOn(l.id));
  const ap = find(lib.presentations, live.announcement?.presentationID), as = playSlide(lib, live.announcement), def = find(show.messages, live.message?.id);
  const layers = on.map(({ id }): ViewLayer => {
    const out: ViewLayer = { id, media: mediaOn(id) };
    if (id === main && p && ps) {
      const part = slideAt(M.partFor(ps.slide, id, main, screenID), shape), lowerThird = find(show.lowerThirds, look.lowerThirdID);
      const small = !!lowerThird || !!look.themeID, s = small ? M.flattened(part) : part;
      // No empty bar for a slide with no words.
      const line = lowerThird ? undefined : copyrightLine(show, p, live.slide!.index);
      if (!small || s.elements.length || line) {
        const s2 = line ? { ...s, elements: [...s.elements, elementAt(line, shape)] } : s;
        out.slide = { key: [s.id, theme!.id, lowerThird?.id ?? ''].join('|'), slide: show.noBackgrounds ? { ...s2, background: undefined } : s2, theme: M.themeOn(theme!, id, main, screenID), start: live.slideShownAt, ...(line && fades ? { fades } : {}), themeStart: up(theme), transition: base.slideTransition, themeBackground, lowerThird, clicks: live.clicks };
      }
    }
    if (id === 'announcements' && ap && as) {
      const part = slideAt(M.partFor(as.slide, id, id, screenID), shape);
      out.announcement = { clicks: DONE, key: part.id, slide: part, theme: M.themeOn(at(themeFor(show, ap, as.slide)), id, id, screenID), start: live.announceShownAt, transition: base.announceTransition, themeBackground: !transparent && !show.noBackgrounds && !on.some(l => mediaOn(l.id)) };
    }
    const more = live.layers[id], xp = find(lib.presentations, more?.cue?.presentationID), xs = playSlide(lib, more?.cue);
    if (more && xp && xs) {
      const part = slideAt(M.partFor(xs.slide, id, '', screenID), shape);
      if (part.elements.length) out.extra = { key: part.id, slide: part, theme: { ...at(themeFor(show, xp, xs.slide)), elements: undefined }, start: more.at, transition: base.slideTransition, themeBackground: false, ...(more.cue?.presentationID === live.slide?.presentationID && more.cue?.index === live.slide?.index ? { clicks: live.clicks } : { clicks: DONE }) };
    }
    if (id !== main && themed && !live.off?.includes(id)) {
      const t = M.themeOn(themed, id, main, screenID);
      if (t.elements?.length) out.themed = { key: t.id, slide: NOTHING, theme: t, start: live.slideShownAt, transition: base.slideTransition, themeBackground: false };
    }
    if (id === 'props') out.props = show.props.filter(x => live.props.includes(x.id)).map(x => { const elements = elementsAt(x.elements, shape); return elements === x.elements ? x : { ...x, elements }; });
    if (id === 'messages' && def && live.message) out.message = elementAt(M.element({ id: def.id, text: live.message.text, box: def.box, style: def.style, fill: def.fill, rotation: def.rotation, bySize: def.bySize }), shape);
    return out;
  });
  // Timers and clocks need nothing more than every output has.
  const own = layers.flatMap(l => [...[l.slide, l.announcement, l.extra, l.themed].flatMap(x => (x ? [...x.slide.elements, ...(x.theme.elements ?? [])] : [])), ...(l.props ?? []).flatMap(x => x.elements)]).flatMap(e => (e.shows && !['timer', 'clock'].includes(e.shows.kind) ? [M.stageItem({ ...e.shows, box: e.box })] : []));
  return { ...base, layers, ...(own.length ? { about: stageView(lib, live, { id: 'about', name: '', background: M.CLEAR, items: own }, inside) } : {}) };
}

/** The layers the live slide's theme has something on, on any output, that a clear can take off. */
export function themeFills(lib: Lib, live: LiveState): string[] {
  const { show } = lib, p = find(lib.presentations, live.slide?.presentationID), ps = playSlide(lib, live.slide);
  if (!p || !ps) return [];
  const main = M.mainLayer(show), own = themeFor(show, p, ps.slide), set = find(show.looks, show.lookID) ?? show.looks[0];
  const others = show.screens.filter(c => c.role === 'audience').flatMap(c => M.lookFor(set, c.id).themeID ?? []).map(id => find(show.themes, p.streamThemeID) ?? find(show.themes, id));
  const ids = [...[own, ...others].flatMap(t => Object.keys(t?.layerMedia ?? {})).filter(id => id !== M.mainMediaLayer(show)), ...[own, ...others].flatMap(t => t?.elements ?? []).map(e => e.layerID ?? main)];
  return [...new Set(ids)].filter(id => id !== main && !live.off?.includes(id));
}

/** The video a countdown counts: the main one, or else the top one on another layer. */
export function countedVideo(show: M.ShowConfig, live: LiveState): ViewMedia | undefined {
  const known = (ref: M.MediaRef) => { const duration = live.lengths?.[ref.path] ?? ref.duration; return duration === ref.duration ? ref : { ...ref, duration }; };
  if (live.media?.kind === 'video') return { ref: known(live.media), startedAt: live.mediaStartedAt, pausedAt: live.mediaPausedAt, play: String(live.mediaPlay), clock: `main ${live.mediaPlay}` };
  for (const { id } of [...M.layersOf(show)].reverse()) { const l = live.layers[id], clock = `${id} ${l?.mediaAt}`; if (l?.media?.kind === 'video') return { ref: known(l.media), startedAt: l.mediaAt + (live.late?.[clock] ?? 0), play: String(l.mediaAt), clock }; }
  return undefined;
}

/** What a stage layout shows now. */
export function stageView(lib: Lib, live: LiveState, layout: M.StageLayout, inside = false): StageView {
  const { show } = lib, p = find(lib.presentations, live.slide?.presentationID), ps = playSlide(lib, live.slide), nextCue = step(lib, live.slide, 1, true), next = playSlide(lib, nextCue), np = find(lib.presentations, nextCue?.presentationID);
  const media = countedVideo(show, live), shown = inside ? [] : [...new Set(layout.items.filter(i => i.kind === 'screen' && i.screenID).map(i => i.screenID!))];
  return {
    layout, current: ps, next, currentTheme: p && themeFor(show, p, ps?.slide), nextTheme: np && themeFor(show, np, next?.slide),
    itemName: p?.name ?? '', key: p && (p.playKey ?? chartKey(p)), chartKey: p && chartKey(p), message: live.stageMessage,
    ...(media ? { media } : {}),
    ...(live.audio && live.musicClock ? { music: live.musicClock } : {}),
    ...(shown.length ? { screens: Object.fromEntries(shown.flatMap(id => { const v = screenView(lib, live, id, false, true); return v ? [[id, v]] : []; })) } : {}),
  };
}
/** A layout drawn as if it were an output, for the operator's preview. */
export function layoutView(lib: Lib, live: LiveState, layout: M.StageLayout): ScreenView {
  const { show } = lib, size = layout.shape ?? { w: 1920, h: 1080 };
  return { screenID: layout.id, name: layout.name, role: 'stage', width: size.w, height: size.h, layers: [], defaultTheme: show.themes[0], slideTransition: live.slideTransition, mediaTransition: live.mediaTransition, announceTransition: live.announceTransition,
    timers: show.timers.map(def => ({ def, run: live.timers[def.id] })), serviceTimes: show.serviceTimes, stage: stageView(lib, live, layout) };
}
