// What one screen shows, worked out from the library and the live state. Output windows are sent this and only
// draw it; the operator window works out the same thing for its previews.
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
export interface ScreenView {
  screenID: string; name: string; role: 'audience' | 'stage';
  media?: { ref: M.MediaRef; startedAt: number; pausedAt?: number }; mediaTransition: M.Transition;
  slide?: ShownSlide; slideTransition: M.Transition; announcement?: ShownSlide; announceTransition: M.Transition;
  props: M.Prop[]; message?: M.SlideElement; defaultTheme: M.Theme; stage?: StageView;
  timers: TimerInfo[]; serviceTimes: M.ServiceTime[];
  /** This is the window that plays the video's sound; every other one is silent. */
  audible?: boolean;
}

type Lib = { show: M.ShowConfig; presentations: M.Presentation[] };
const find = <T extends { id: string }>(a: T[], id?: string) => (id ? a.find(x => x.id === id) : undefined);

/** A presentation's theme: its own, else its type's, else the first; with its build for every slide. */
export function themeFor(show: M.ShowConfig, p: M.Presentation): M.Theme {
  return withBuild(find(show.themes, p.themeID) ?? find(show.themes, show.typeThemes?.[p.kind]) ?? show.themes[0], p);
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

export function screenView(lib: Lib, live: LiveState, screenID: string): ScreenView | undefined {
  const { show } = lib, screen = find(show.screens, screenID);
  if (!screen) return undefined;
  const p = find(lib.presentations, live.slide?.presentationID), ps = playSlide(lib, live.slide);
  const look = { ...M.lookFor(find(show.looks, show.lookID) ?? show.looks[0], screenID) };
  if (look.songsWordsOnly && p?.kind === 'song') look.layers = look.layers.filter(l => l !== 'media');
  const base = {
    screenID, name: screen.name, role: screen.role, props: [] as M.Prop[], defaultTheme: show.themes[0],
    slideTransition: screen.slideTransition ?? live.slideTransition, mediaTransition: screen.mediaTransition ?? live.mediaTransition,
    announceTransition: screen.slideTransition ?? live.announceTransition,
    timers: show.timers.map(def => ({ def, run: live.timers[def.id] })), serviceTimes: show.serviceTimes,
  };

  if (screen.role === 'stage') {
    const nextCue = step(lib, live.slide, 1, true), next = playSlide(lib, nextCue), np = find(lib.presentations, nextCue?.presentationID);
    const layout = find(show.stageLayouts, live.stageLayouts[screenID] ?? look.stageLayoutID ?? screen.stageLayoutID) ?? show.stageLayouts[0];
    return {
      ...base, stage: {
        layout, current: ps, next, currentTheme: p && themeFor(show, p), nextTheme: np && themeFor(show, np),
        itemName: p?.name ?? '', key: p && (p.playKey ?? chartKey(p)), chartKey: p && chartKey(p), message: live.stageMessage,
      },
    };
  }

  const has = (l: M.Layer) => look.layers.includes(l);
  const ref = has('media') ? live.media ?? (live.logo ? show.logo : undefined) : undefined;
  const themeBackground = !ref;
  let shown: ShownSlide | undefined;
  if (has('slide') && p && ps) {
    const lowerThird = find(show.lowerThirds, look.lowerThirdID);
    const small = !!lowerThird || !!look.themeID, s = small ? M.flattened(ps.slide) : ps.slide;
    // No empty bar for a slide with no words.
    if (!small || s.elements.length) {
      const own = look.themeID ? find(show.themes, p.streamThemeID) ?? find(show.themes, look.themeID) : undefined;
      const theme = own ? withBuild(own, p) : themeFor(show, p);
      shown = { key: [s.id, theme.id, lowerThird?.id ?? ''].join('|'), slide: s, theme, start: live.slideShownAt, transition: base.slideTransition, themeBackground, lowerThird };
    }
  }
  const ap = find(lib.presentations, live.announcement?.presentationID), as = playSlide(lib, live.announcement);
  const def = find(show.messages, live.message?.id);
  return {
    ...base,
    media: ref && { ref, startedAt: live.mediaStartedAt, pausedAt: live.mediaPausedAt },
    slide: shown,
    announcement: has('announcements') && ap && as ? { key: as.slide.id, slide: as.slide, theme: themeFor(show, ap), start: live.announceShownAt, transition: base.announceTransition, themeBackground } : undefined,
    props: has('props') ? show.props.filter(x => live.props.includes(x.id)) : [],
    message: has('messages') && def && live.message ? M.element({ id: def.id, text: live.message.text, box: def.box, style: def.style, fill: def.fill }) : undefined,
  };
}
