// What one screen shows, worked out from the library and the live state. Output windows are sent this and only
// draw it; the operator window works out the same thing for its previews.
import type { TestPicture } from './api.ts';
import * as M from './model.ts';
import { chartKey } from './chords.ts';
import { step, type LiveState, type TimerRun, type Cue } from './live.ts';

export interface ShownSlide {
  key: string; slide: M.Slide; theme: M.Theme; start: number; transition: M.Transition; themeBackground: boolean; lowerThird?: M.LowerThird;
}
export interface TimerInfo { def: M.TimerDef; run?: TimerRun }
export interface StageView {
  layout: M.StageLayout; current?: M.PlaySlide; next?: M.PlaySlide; currentTheme?: M.Theme; nextTheme?: M.Theme;
  itemName: string; key?: string; chartKey?: string; message?: string;
}
export interface ViewMedia { ref: M.MediaRef; startedAt: number; pausedAt?: number }
/** What one layer has on one screen; the layers are drawn in order, the first at the bottom. */
export interface ViewLayer { id: string; media?: ViewMedia; slide?: ShownSlide; announcement?: ShownSlide; extra?: ShownSlide; props?: M.Prop[]; message?: M.SlideElement }
export interface ScreenView {
  screenID: string; name: string; role: 'audience' | 'stage'; width: number; height: number;
  layers: ViewLayer[]; mediaTransition: M.Transition; slideTransition: M.Transition; announceTransition: M.Transition; defaultTheme: M.Theme; stage?: StageView;
  timers: TimerInfo[]; serviceTimes: M.ServiceTime[];
}
/** What one window draws: the outputs in it, each a part of the window, 0 to 1. They are one frame, so they never drift apart. */
export interface WallView { parts: SurfaceView[]; sound: Sound; frameRate?: boolean; logo?: string }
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
  /** Nothing behind the picture, for keying. */
  transparent: boolean;
  regions: { x: number; y: number; w: number; h: number; view?: ScreenView; audible: boolean; test?: TestPicture; name?: string; w0: number; h0: number }[];
}
export interface Sound { video: number; music: number; device?: string; muted?: boolean }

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

export function playSlide(lib: Lib, cue?: Cue): M.PlaySlide | undefined {
  const p = find(lib.presentations, cue?.presentationID);
  return p && cue ? M.ordered(p)[cue.index] : undefined;
}

/** The line a song must carry, on the slides that carry it. */
function copyrightLine(show: M.ShowConfig, p: M.Presentation, index: number): M.SlideElement | undefined {
  const c = M.copyrightOf(show), i = p.ccli;
  if (!c.on || p.kind !== 'song' || !(i.author || i.publisher || i.songNumber)) return undefined;
  const worded = M.ordered(p).map((x, k) => (M.plainText(x.slide).trim() ? k : -1)).filter(k => k >= 0), first = index === worded[0], last = index === worded.at(-1);
  if (!(c.where === 'every' ? worded.includes(index) : c.where === 'first' ? first : c.where === 'last' ? last : first || last)) return undefined;
  const text = [`${p.name}${i.author ? ` by ${i.author}` : ''}`, [i.publisher && `© ${[i.copyrightYear, i.publisher].filter(Boolean).join(' ')}`, i.songNumber && `CCLI Song #${i.songNumber}`, c.license && `CCLI License #${c.license}`].filter(Boolean).join('  ·  ')].filter(Boolean).join('  ·  ');
  return M.element({ id: 'copyright', text, box: { x: 60, y: 1070 - c.size * 3, w: 1800, h: c.size * 3 }, style: M.textStyle({ size: c.size, weight: 500, lineSpacing: 2, vAlign: 'bottom' }) });
}

export function screenView(lib: Lib, live: LiveState, screenID: string, transparent = false): ScreenView | undefined {
  const { show } = lib, screen = find(show.screens, screenID);
  if (!screen) return undefined;
  const p = find(lib.presentations, live.slide?.presentationID), ps = playSlide(lib, live.slide);
  const look = { ...M.lookFor(find(show.looks, show.lookID) ?? show.looks[0], screenID) };
  if (look.songsWordsOnly && p?.kind === 'song') look.layers = look.layers.filter(l => l !== M.mainMediaLayer(show));
  const base = {
    screenID, name: screen.name, role: screen.role, width: screen.width, height: screen.height, layers: [] as ViewLayer[], defaultTheme: show.themes[0],
    slideTransition: screen.slideTransition ?? live.slideTransition, mediaTransition: screen.mediaTransition ?? live.mediaTransition,
    announceTransition: screen.slideTransition ?? live.announceTransition,
    timers: show.timers.map(def => ({ def, run: live.timers[def.id] })), serviceTimes: show.serviceTimes,
  };

  if (screen.role === 'stage') {
    const nextCue = step(lib, live.slide, 1, true), next = playSlide(lib, nextCue), np = find(lib.presentations, nextCue?.presentationID);
    const layout = find(show.stageLayouts, live.stageLayouts[screenID] ?? look.stageLayoutID ?? screen.stageLayoutID) ?? show.stageLayouts[0];
    return {
      ...base, stage: {
        layout, current: ps, next, currentTheme: p && themeFor(show, p, ps?.slide), nextTheme: np && themeFor(show, np, next?.slide),
        itemName: p?.name ?? '', key: p && (p.playKey ?? chartKey(p)), chartKey: p && chartKey(p), message: live.stageMessage,
      },
    };
  }

  const on = M.layersOf(show).filter(l => look.layers.includes(l.id)), main = M.mainLayer(show), mainMedia = M.mainMediaLayer(show);
  const slideTheme = p && ps && themeFor(show, p, ps.slide);
  const mediaOn = (id: string): ViewMedia | undefined => {
    if (id === mainMedia) {
      const ref = live.media ?? (live.logo ? show.logo : undefined);
      if (ref) return { ref, startedAt: live.mediaStartedAt, pausedAt: live.mediaPausedAt };
    }
    const l = live.layers[id], own = slideTheme?.layerMedia?.[id];
    return l?.media ? { ref: l.media, startedAt: l.mediaAt } : own && { ref: own, startedAt: live.slideShownAt };
  };
  // A theme's own background shows only where no layer under the words has media.
  const under = on.slice(0, on.findIndex(l => l.id === main) + 1), themeBackground = !transparent && !show.noBackgrounds && !under.some(l => mediaOn(l.id));
  const ap = find(lib.presentations, live.announcement?.presentationID), as = playSlide(lib, live.announcement), def = find(show.messages, live.message?.id);
  const layers = on.map(({ id }): ViewLayer => {
    const out: ViewLayer = { id, media: mediaOn(id) };
    if (id === main && p && ps) {
      const part = M.partFor(ps.slide, id, main, screenID), lowerThird = find(show.lowerThirds, look.lowerThirdID);
      const small = !!lowerThird || !!look.themeID, s = small ? M.flattened(part) : part;
      // No empty bar for a slide with no words.
      if (!small || s.elements.length) {
        const own = look.themeID ? find(show.themes, p.streamThemeID) ?? find(show.themes, look.themeID) : undefined, theme = own ? withBuild(own, p) : slideTheme!;
        const line = lowerThird ? undefined : copyrightLine(show, p, live.slide!.index), s2 = line ? { ...s, elements: [...s.elements, line] } : s;
        out.slide = { key: [s.id, theme.id, lowerThird?.id ?? ''].join('|'), slide: show.noBackgrounds ? { ...s2, background: undefined } : s2, theme, start: live.slideShownAt, transition: base.slideTransition, themeBackground, lowerThird };
      }
    }
    if (id === 'announcements' && ap && as) {
      const part = M.partFor(as.slide, id, id, screenID);
      out.announcement = { key: part.id, slide: part, theme: themeFor(show, ap, as.slide), start: live.announceShownAt, transition: base.announceTransition, themeBackground: !transparent && !show.noBackgrounds && !on.some(l => mediaOn(l.id)) };
    }
    const more = live.layers[id], xp = find(lib.presentations, more?.cue?.presentationID), xs = playSlide(lib, more?.cue);
    if (more && xp && xs) {
      const part = M.partFor(xs.slide, id, '', screenID);
      if (part.elements.length) out.extra = { key: part.id, slide: part, theme: themeFor(show, xp, xs.slide), start: more.at, transition: base.slideTransition, themeBackground: false };
    }
    if (id === 'props') out.props = show.props.filter(x => live.props.includes(x.id));
    if (id === 'messages' && def && live.message) out.message = M.element({ id: def.id, text: live.message.text, box: def.box, style: def.style, fill: def.fill });
    return out;
  });
  return { ...base, layers };
}
