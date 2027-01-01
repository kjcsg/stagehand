// What is on the screens right now, and every way of changing it. Buttons, keys, slides and macros all end in
// `perform`. Nothing here touches a window or a file, so it runs the same in tests.
import * as M from './model.ts';
import type { Moved } from './slides.ts';
import { stepsOf, themeFor } from './view.ts';
import { afterOf, courseOf, where } from './playing.ts';

export interface Cue { presentationID: string; index: number; playlistID?: string; itemIndex?: number }
export interface TimerRun { running: boolean; startedAt?: number; banked: number; target?: number }

export interface LiveState {
  slide?: Cue; slideShownAt: number; announcement?: Cue; announceShownAt: number;
  /** How much later than it was started a video on another layer really runs, in milliseconds. */
  late?: Record<string, number>;
  media?: M.MediaRef; mediaStartedAt: number; mediaPausedAt?: number;
  /** When Next was pressed for words on the slide that wait for it. */
  clicks?: number[];
  /** Goes up each time media is started, so the same file started again counts as new, and a pause or a jump doesn't. */
  mediaPlay: number;
  /** When the live slide moves on by itself. */
  slideTurn?: Turn; announceTurn?: Turn;
  audio?: M.MediaRef; audioPaused: boolean;
  /** The list the music is coming from: the order it plays in, and how far along it is. */
  music?: { list: string; order: string[]; at: number };
  /** Where the music is: `since` is when it was at `at`, while it plays. */
  musicClock?: { at: number; long: number; since?: number };
  props: string[]; message?: { id: string; text: string }; stageMessage?: string; logo: boolean;
  lastMacroID?: string; momentID?: string; stageLayouts: Record<string, string>; timers: Record<string, TimerRun>;
  slideTransition: M.Transition; mediaTransition: M.Transition; announceTransition: M.Transition;
  focus?: Cue; activity: string[];
  /** What a slide has put on layers other than the main ones. */
  layers: Record<string, LayerLive>;
  /** Layers cleared since the slide went up: what its theme has for them stays away until the next slide. */
  off?: string[];
  /** Since when each theme in use has been up without a break: its pictures and videos carry on from slide to slide. */
  themeAt?: Record<string, number>;
  /** How long the videos that have played are, in seconds, by path: the library often doesn't say. */
  lengths?: Record<string, number>;
}
export interface Turn { from: number; seconds: number }
export interface LayerLive { cue?: Cue; at: number; media?: M.MediaRef; mediaAt: number }

/** What the engine needs from the library. */
export interface Library {
  show: M.ShowConfig;
  presentations: M.Presentation[];
  /** A change the running service makes, never an undo step. */
  setLook(id: string): void;
  setArrangement(presentationID: string, arrangementID: string): void;
}

const CUT: M.Transition = { kind: 'cut', duration: 0, direction: 'left' };
export const seconds = (t: M.Transition) => (t.kind === 'cut' ? 0 : Math.max(0, t.duration));

export const actionName = (a: M.Action) => Object.keys(a)[0] ?? '';

export class Live {
  state: LiveState;
  /** Called after every change, for the windows. */
  onChange: () => void = () => {};
  /** Something to send to other equipment. */
  onSend: (a: M.Action) => void = () => {};
  private lib: Library;
  private now: () => number;
  private slideAdvance?: ReturnType<typeof setTimeout>;
  private announceAdvance?: ReturnType<typeof setTimeout>;
  private announcementMedia?: M.MediaRef;
  private propShownAt = new Map<string, number>();
  private lastTimer = new Map<string, number>();
  /** Clear all and Clear to logo raise this, which stops macros still waiting. */
  private generation = 0;

  constructor(lib: Library, now: () => number = Date.now) {
    this.lib = lib; this.now = now;
    this.state = {
      slideShownAt: 0, announceShownAt: 0, mediaStartedAt: 0, mediaPlay: 0, audioPaused: false, props: [], logo: false, stageLayouts: {}, timers: {}, activity: [], layers: {},
      slideTransition: lib.show.slideTransition, mediaTransition: lib.show.mediaTransition, announceTransition: lib.show.slideTransition,
    };
  }

  /** `media` when what plays, or where it is, changed. */
  private set(patch: Partial<LiveState>, media = false) { this.state = { ...this.state, ...patch }; if (this.hushed) return; if (media) this.awaitMedia(); this.onChange(); }
  private hushed = false;
  private pres(id?: string) { return id ? this.lib.presentations.find(p => p.id === id) : undefined; }
  private list(id?: string) { return id ? this.lib.show.playlists.find(p => p.id === id) : undefined; }

  log(s: string) {
    const t = new Date(this.now()).toTimeString().slice(0, 8);
    this.state = { ...this.state, activity: [...this.state.activity.slice(-299), `${t}  ${s}`] };
  }

  // MARK: Doing things

  perform(a: M.Action, source = 'operator') {
    const name = actionName(a), v = a[name] ?? {};
    this.log(`${source}: ${name}`);
    const show = this.lib.show;
    // Changes that don't come from a slide use the show's transitions.
    this.state = { ...this.state, mediaTransition: show.mediaTransition, slideTransition: this.pres(this.state.slide?.presentationID)?.slideTransition ?? show.slideTransition };
    switch (name) {
      case 'next': return this.go(1);
      case 'previous': return this.go(-1);
      case 'nextItem': return this.goItem(1);
      case 'previousItem': return this.goItem(-1);
      case 'triggerSlide': {
        const f = this.state.focus;
        const item = this.itemIndex(v.presentation, f?.playlistID, f?.itemIndex);
        return this.trigger({ presentationID: v.presentation, index: v.index, ...(item === undefined ? {} : { playlistID: f!.playlistID, itemIndex: item }) });
      }
      case 'triggerPlaylistItem': {
        const item = this.list(v.playlist)?.items[v.item];
        if (item?.kind.media) return this.playMedia(item.kind.media._0);
        const pid = item?.kind.presentation?._0;
        if (!pid) return;
        this.applyArrangement(item!, pid);
        return this.trigger({ presentationID: pid, index: v.slide, playlistID: v.playlist, itemIndex: v.item });
      }
      case 'triggerGroup': return this.triggerGroup(String(v.name));
      case 'clearAll':
        this.generation++;
        this.clearSlide(); this.clearAnnouncement(); this.stopMedia(true);
        return this.set({ props: [], message: undefined, logo: false, audio: undefined, music: undefined, layers: {} });
      case 'clear':
        clearTimeout(this.layerWaits.get(v._0));
        if (this.state.layers[v._0]) { const { [v._0 as string]: _, ...layers } = this.state.layers; this.set({ layers }); }
        if (v._0 === M.mainLayer(show)) return this.clearSlide();
        if (this.state.slide && !this.state.off?.includes(v._0)) this.set({ off: [...(this.state.off ?? []), v._0] });
        if (v._0 === M.mainMediaLayer(show)) return this.stopMedia(true);
        switch (v._0 as M.Layer) {
          case 'slide': return this.clearSlide();
          case 'announcements': return this.clearAnnouncement();
          case 'media': return this.stopMedia(true);
          case 'props': return this.set({ props: [] });
          case 'messages': return this.set({ message: undefined });
        }
        return;
      case 'clearToLogo':
        this.generation++;
        this.clearSlide(); this.clearAnnouncement(); this.stopMedia(true);
        return this.set({ props: [], message: undefined, layers: {}, logo: !!show.logo, mediaStartedAt: this.now() });
      case 'setLook':
        // A look sets the stage layouts again: a slide's stage layout lasts until the next look.
        if (show.looks.some(l => l.id === v._0)) {
          this.lib.setLook(v._0);
          const p = this.pres(this.state.slide?.presentationID ?? ''), ps = p && M.ordered(p)[this.state.slide!.index];
          this.set({ stageLayouts: {}, ...(ps ? { themeAt: this.themesUp(p, ps.slide, this.state.themeAt, this.now()) } : {}) });
        }
        return;
      case 'setStageLayout': {
        // No layout goes back to the look's own.
        if (v.layout && !show.stageLayouts.some(l => l.id === v.layout)) return;
        const next = { ...this.state.stageLayouts };
        // An output that wasn't set up when this was made is known by its name.
        const known = v.screen && show.screens.some(s => s.id === v.screen), on = known || !v.screenName ? v.screen : show.screens.find(s => s.name.toLowerCase() === v.screenName.toLowerCase())?.id ?? '-';
        for (const s of show.screens) if (s.role === 'stage' && (!on || s.id === on)) { if (v.layout) next[s.id] = v.layout; else delete next[s.id]; }
        return this.set({ stageLayouts: next });
      }
      case 'macro': {
        const m = show.macros.find(x => x.id === v._0);
        if (m) { this.set({ lastMacroID: m.id, ...(m.moment ? { momentID: m.id } : {}) }); void this.run(m.actions); }
        return;
      }
      // An overlay can also be told which way to go, so doing it twice does no harm.
      case 'toggleProp': return v.on === undefined || v.on !== this.state.props.includes(v._0) ? this.toggleProp(v._0) : undefined;
      case 'showMessage': {
        const def = show.messages.find(m => m.id === v._0);
        if (def) this.set({ message: { id: def.id, text: renderMessage(def.template, v._1 ?? {}) } });
        return;
      }
      case 'hideMessage': return this.set({ message: undefined });
      case 'stageMessage': return this.set({ stageMessage: v._0 || undefined });
      case 'hideStageMessage': return this.set({ stageMessage: undefined });
      case 'startTimer': case 'stopTimer': case 'resetTimer': return this.timer(name, v._0);
      case 'playMedia': return this.playMedia(v._0);
      case 'pauseMedia': this.playback({ paused: true }); return this.set({ audioPaused: true });
      case 'resumeMedia': this.playback({ paused: false }); return this.set({ audioPaused: false });
      case 'playAudioPlaylist': {
        const l = M.audioLists(show).find(x => x.id === v._0);
        if (!l?.tracks.length) return;
        // From one picked track, the rest follow it.
        const order = this.order(l), at = v.from ? order.indexOf(v.from) : 0;
        if (l.shuffle && at > 0) order.splice(0, 0, ...order.splice(at, 1));
        this.track(l, order, l.shuffle ? 0 : Math.max(0, at));
        return;
      }
      case 'nextTrack': return this.nextTrack(true);
      case 'stopAudio': return this.set({ audio: undefined, music: undefined });
      case 'sendMIDI': case 'sendTCP': case 'sendUDP': case 'sendOSC': case 'sendRossTalk': case 'http': this.onSend(a); return this.onChange();
      case 'wait': return;
      default:
        // A cue made on the Mac that this version can't do yet: say so where the operator can see it.
        this.log(`${name} isn't in this version yet, so it was skipped`);
        this.onChange();
    }
  }

  /** Runs actions in order; a wait holds the rest. What is in `done` was seen to before the slide went up. */
  async run(actions: M.Action[], done?: Set<M.Action>) {
    let gen = this.generation;
    for (const a of actions) {
      if (gen !== this.generation) return;
      if (a.wait) { await new Promise(r => setTimeout(r, Math.max(0, a.wait._0) * 1000)); continue; }
      if (done?.delete(a)) continue;
      const inside = done?.size && a.macro ? this.lib.show.macros.find(m => m.id === a.macro._0) : undefined;
      if (inside) { this.log('macro: macro'); this.set({ lastMacroID: inside.id, ...(inside.moment ? { momentID: inside.id } : {}) }); void this.run(inside.actions, done); }
      else this.perform(a, 'macro');
      // A clear in this list, or in a macro it ran, stops others and not the rest of this one.
      gen = this.generation;
    }
  }

  // MARK: Slides

  /** What a slide does before its first wait, with what is in its macros. */
  private atOnce(actions: M.Action[], deep = 0): { list: M.Action[]; waits: boolean } {
    const list: M.Action[] = [];
    for (const a of actions) {
      if (a.wait) return { list, waits: true };
      const m = a.macro && deep < 5 ? this.lib.show.macros.find(x => x.id === a.macro._0) : undefined;
      if (!m) { list.push(a); continue; }
      const r = this.atOnce(m.actions, deep + 1); list.push(...r.list); if (r.waits) return { list, waits: true };
    }
    return { list, waits: false };
  }
  /**
   * A slide that clears wants a clean start, not to take itself off again. So its clears are done first, unseen, and the
   * screens go straight from what was on to the slide. Media the slide brings, and a music list it starts that is
   * already playing, carry on. Gives what has been done.
   */
  private wipe(s: M.Slide): Set<M.Action> {
    const { list } = this.atOnce(s.actions), clears = list.filter(a => a.clearAll || a.clear), done = new Set(clears);
    if (!clears.length) return done;
    const was = this.state, same = list.find(a => a.playAudioPlaylist && a.playAudioPlaylist._0 === was.music?.list && !a.playAudioPlaylist.from);
    this.hushed = true;
    try { for (const a of clears) this.perform(a, 'slide'); } finally { this.hushed = false; }
    const now = this.state, media = s.media && !s.media.adjust?.delay && !now.media ? { media: was.media, mediaPausedAt: was.mediaPausedAt } : {}, layers = { ...now.layers };
    for (const [id, m] of Object.entries(s.layerMedia ?? {})) if (!layers[id] && was.layers[id]?.media && !m.adjust?.delay) layers[id] = { ...was.layers[id], cue: undefined };
    this.state = { ...now, ...media, layers, ...(same && !now.audio ? { audio: was.audio, music: was.music } : s.audio && M.showsSame(s.audio, was.audio) ? { audio: was.audio } : {}) };
    if (same) done.add(same);
    return done;
  }
  /** Slides whose actions have run since someone last chose a slide, for a show that goes round by itself. */
  private acted = { slide: new Set<string>(), announcement: new Set<string>() };

  /** `alone` when the slide comes up by itself, after a time or its media. */
  trigger(cue: Cue, alone = false) {
    const p = this.pres(cue.presentationID);
    const ps = p && M.ordered(p)[cue.index];
    if (!p || !ps) return;
    const show = this.lib.show, s = ps.slide, now = this.now();
    const words = s.transition ?? p.slideTransition ?? show.slideTransition;
    const mediaT = s.mediaTransition ?? p.mediaTransition ?? show.mediaTransition;
    this.state = { ...this.state, mediaTransition: mediaT, logo: false };
    const side = p.kind === 'announcement' ? 'announcement' : 'slide'; if (!alone) this.acted[side] = new Set();
    const acts = s.actions.length > 0 && (s.everyRound || !this.acted[side].has(s.id)), done = acts ? this.wipe(s) : undefined;
    this.acted[side].add(s.id);
    if (p.kind === 'announcement') {
      this.state = { ...this.state, announceTransition: words, announcement: cue, announceShownAt: now };
      if (s.media) this.announcementMedia = s.media;
      this.scheduleAdvance(p, cue, s, true);
    } else {
      this.state = { ...this.state, slideTransition: words };
      // A slide takes the screens from the announcements, and an announcement's own picture leaves with it.
      if (this.state.announcement) {
        const card = this.announcementMedia;
        this.clearAnnouncement();
        if (!s.media && M.showsSame(card, this.state.media)) { this.state = { ...this.state, mediaTransition: words }; this.stopMedia(); }
      }
      this.state = { ...this.state, slide: cue, slideShownAt: now, clicks: undefined, focus: cue, off: undefined, themeAt: this.themesUp(p, s, this.state.slide ? this.state.themeAt : undefined, now) };
      this.scheduleAdvance(p, cue, s, false);
    }
    if (s.media) this.playMedia(s.media, mediaT);
    this.fillLayers(cue, s, now);
    if (s.audio && !M.showsSame(s.audio, this.state.audio)) this.playMedia(s.audio);
    this.awaitMedia();
    this.onChange();
    if (acts) void this.run(s.actions, done);
  }

  /** The presentation that is live was changed: what its slide now has for other layers goes up without starting over. */
  edited(id: string) {
    const cue = this.state.slide, s = cue?.presentationID === id ? M.ordered(this.pres(id)!)[cue.index]?.slide : undefined;
    if (cue && s) { this.fillLayers(cue, s, this.now(), true); this.onChange(); }
  }

  private themesUp(p: M.Presentation, s: M.Slide, was: Record<string, number> | undefined, now: number): Record<string, number> {
    const show = this.lib.show, look = show.looks.find(l => l.id === show.lookID) ?? show.looks[0];
    const ids = [themeFor(show, p, s).id, ...(look ? show.screens.flatMap(c => { const t = M.lookFor(look, c.id).themeID; return t ? [p.streamThemeID ?? t, t] : []; }) : [])];
    return Object.fromEntries(ids.map(id => [id, was?.[id] ?? now]));
  }

  /**
   * Takes an edit back, or makes it again. A slide that was live and goes back to the presentation it came from is followed
   * there, as it was when it was moved away.
   */
  through(f: () => void) {
    const of = (c?: Cue) => c && { c, id: M.ordered(this.pres(c.presentationID) ?? M.presentation({}))[c.index]?.slide.id }, was = { slide: of(this.state.slide), announcement: of(this.state.announcement), focus: of(this.state.focus) }, on = Object.entries(this.state.layers).map(([k, l]) => [k, of(l.cue)] as const);
    this.hushed = true;
    try { f(); } finally { this.hushed = false; }
    const has = (pid: string, id: string) => M.ordered(this.pres(pid) ?? M.presentation({})).find(x => x.slide.id === id);
    const to = (x: ReturnType<typeof of>, now?: Cue): Cue | undefined => {
      if (!x?.id || !now || has(x.c.presentationID, x.id)) return now;
      for (const m of [...this.moves].reverse()) for (const [from, id, pid, as] of [[m.to, m.as, m.from, m.id], [m.from, m.id, m.to, m.as]]) { const at = from === x.c.presentationID && id === x.id && has(pid, as); if (at) return this.beside(x.c, pid, at.index); }
      return now;
    };
    this.state = { ...this.state, slide: to(was.slide, this.state.slide), announcement: to(was.announcement, this.state.announcement), focus: to(was.focus, this.state.focus), layers: { ...this.state.layers, ...Object.fromEntries(on.flatMap(([k, x]) => (this.state.layers[k] ? [[k, { ...this.state.layers[k], cue: to(x, this.state.layers[k].cue) }]] : []))) } };
    this.onChange();
  }
  /** The latest moves between presentations. */
  private moves: Moved[] = [];
  /** A place in another presentation: its item nearest in the same service, if it is in it. */
  private beside(c: Cue, pid: string, index: number): Cue {
    const items = this.lib.show.playlists.find(l => l.id === c.playlistID)?.items ?? [], near = items.flatMap((x, i) => (x.kind.presentation?._0 === pid ? [i] : [])).sort((a, b) => Math.abs(a - (c.itemIndex ?? 0)) - Math.abs(b - (c.itemIndex ?? 0)))[0];
    return { presentationID: pid, index, ...(near === undefined ? {} : { playlistID: c.playlistID, itemIndex: near }) };
  }

  /** Sends what a slide has for other layers there. Words leave with their slide unless the layer keeps them; media stays until something replaces it. */
  private fillLayers(cue: Cue, s: M.Slide, now: number, edit = false) {
    const show = this.lib.show, main = this.pres(cue.presentationID)?.kind === 'announcement' ? 'announcements' : M.mainLayer(show), layers: Record<string, LayerLive> = {};
    for (const l of M.layersOf(show)) {
      const was = this.state.layers[l.id], own = l.id !== main && s.elements.some(e => e.layerID === l.id), m = l.id !== M.mainMediaLayer(show) ? s.layerMedia?.[l.id] : undefined;
      const next: LayerLive = { at: own && !(edit && was?.cue) ? now : was?.at ?? 0, mediaAt: m && !this.keeps(m, was?.media, was?.mediaAt ?? 0) ? now : was?.mediaAt ?? 0, cue: own ? cue : l.keeps ? was?.cue : undefined, media: m ?? was?.media };
      clearTimeout(this.layerWaits.get(l.id));
      if (m?.adjust?.delay && next.mediaAt === now) {
        // What was on this layer stays on while the next one waits.
        const gen = this.generation;
        next.media = was?.media; next.mediaAt = was?.mediaAt ?? 0;
        this.layerWaits.set(l.id, setTimeout(() => { if (gen === this.generation) this.set({ layers: { ...this.state.layers, [l.id]: { ...(this.state.layers[l.id] ?? { at: now }), media: m, mediaAt: this.now() } } }); }, m.adjust.delay * 1000));
      }
      if (next.cue || next.media) layers[l.id] = next;
    }
    this.state = { ...this.state, layers };
  }

  /** What Next starts when nothing is live. */
  /** Puts back what was live before the app went down, with everything as far along as it would be by now. No macro runs again. */
  resume(s: Partial<LiveState>) {
    this.state = { ...this.state, ...s, focus: s.slide ?? s.announcement ?? this.state.focus, mediaPlay: this.state.mediaPlay + 1 };
    this.log('put back what was live');
    for (const [cue, announcements, from] of [[s.slide, false, s.slideShownAt], [s.announcement, true, s.announceShownAt]] as const) {
      const p = this.pres(cue?.presentationID), x = p && M.ordered(p)[cue!.index]?.slide;
      if (!p || !x) continue;
      if (announcements) this.announcementMedia = x.media;
      // Its time to move on may have passed meanwhile: it stays a moment, rather than jump as soon as it is back.
      const n = x.autoAdvance ?? (p.slideshow?.on ? p.slideshow.seconds : 0), now = this.now();
      this.scheduleAdvance(p, cue!, x, announcements, Math.max(from ?? now, now - n * 1000 + 3000));
    }
    this.awaitMedia(); this.onChange();
  }

  setFocus(focus?: Cue) { this.state = { ...this.state, focus }; this.onChange(); }

  private go(by: number) {
    const { slide, focus } = this.state;
    if (!slide) {
      if (by > 0 && focus) this.trigger({ ...focus, index: this.firstEnabled(focus.presentationID, 0, 1) ?? 0 });
      return;
    }
    const clicks = this.state.clicks ?? [];
    if (by > 0 && clicks.length < stepsOf(this.lib, slide)) return this.set({ clicks: [...clicks, this.now()] });
    if (by < 0 && clicks.length) return this.set({ clicks: clicks.slice(0, -1) });
    const target = step(this.lib, slide, by, true);
    // Stepping through a slideshow by hand and round again isn't starting it over.
    if (target) this.trigger(target, target.presentationID === slide.presentationID && !!this.pres(slide.presentationID)?.slideshow?.on);
  }

  private goItem(dir: number) {
    const base = this.state.slide ?? this.state.focus;
    const pl = this.list(base?.playlistID);
    if (!pl) return;
    const c = neighbourItem(this.lib, pl.id, base?.itemIndex ?? (dir > 0 ? -1 : pl.items.length), dir, false);
    if (c) this.trigger(c);
  }

  private triggerGroup(name: string) {
    const cue = this.state.slide ?? this.state.focus, p = this.pres(cue?.presentationID);
    if (!cue || !p) return;
    const o = M.ordered(p).filter(x => x.slideIndex === 0), from = this.state.slide?.index ?? -1, n = name.toLowerCase();
    // The exact name first ("Verse 2"), then the next group that starts with it.
    const exact = (x: M.PlaySlide) => x.group.name.toLowerCase() === n, prefix = (x: M.PlaySlide) => x.group.name.toLowerCase().startsWith(n);
    const hit = o.find(x => x.index > from && exact(x)) ?? o.find(exact) ?? o.find(x => x.index > from && prefix(x)) ?? o.find(prefix);
    if (hit) this.trigger({ ...cue, index: hit.index });
  }

  private firstEnabled = (pid: string, from: number, dir: number) => firstEnabled(this.pres(pid), from, dir);

  private itemIndex(pid: string, plid?: string, near?: number): number | undefined {
    const items = this.list(plid)?.items;
    if (!items) return undefined;
    const holds = (i: number) => items[i]?.kind.presentation?._0 === pid;
    if (near !== undefined && holds(near)) return near;
    const i = items.findIndex((_, k) => holds(k));
    return i < 0 ? undefined : i;
  }

  private applyArrangement(item: M.PlaylistItem, pid: string) {
    const p = this.pres(pid);
    if (item.arrangementID && p && p.arrangementID !== item.arrangementID && p.arrangements.some(a => a.id === item.arrangementID)) this.lib.setArrangement(pid, item.arrangementID);
  }

  /** Moves on after a slide's own time or the slideshow's. `from` is when the slide went up, for a change made while it's on. */
  private scheduleAdvance(p: M.Presentation, cue: Cue, s: M.Slide, announcements: boolean, from = this.now()) {
    clearTimeout(announcements ? this.announceAdvance : this.slideAdvance);
    if (M.waitsFor(s)) { this.state = { ...this.state, [announcements ? 'announceTurn' : 'slideTurn']: undefined }; return this.awaitMedia(); }
    const show = s.autoAdvance == null && !!p.slideshow?.on, n = s.autoAdvance ?? (show ? p.slideshow!.seconds : undefined), seconds = n === undefined ? 0 : Math.max(0.5, n);
    // A slideshow stays in its own presentation: it ends on the last slide, or goes round.
    const next = () => step(this.lib, announcements ? this.state.announcement : this.state.slide, 1, !announcements && !show), on = n !== undefined && !!step(this.lib, cue, 1, !announcements && !show);
    const t = !on ? undefined : setTimeout(() => { const c = next(); if (c) this.trigger(c, true); }, Math.max(0, from + seconds * 1000 - this.now())), turn = on ? { from, seconds } : undefined;
    if (announcements) this.announceAdvance = t; else this.slideAdvance = t;
    this.state = { ...this.state, [announcements ? 'announceTurn' : 'slideTurn']: turn };
  }

  private lengths = new Map<string, number>();
  /** A window found out how long a video is. */
  mediaLength(path: string, seconds: number) { if (seconds > 0 && Number.isFinite(seconds) && this.lengths.get(path) !== seconds) { this.lengths.set(path, seconds); this.state = { ...this.state, lengths: { ...this.state.lengths, [path]: seconds } }; this.awaitMedia(); this.onChange(); } }

  /** The slides up now that go on after their media: which side of the show each is on, and what it waits for. */
  private waiting() {
    return [false, true].flatMap(announcements => {
      const cue = announcements ? this.state.announcement : this.state.slide, s = cue && M.ordered(this.pres(cue.presentationID) ?? M.presentation({}))[cue.index]?.slide, on = s && M.waitsFor(s);
      return cue && s && on ? [{ announcements, cue, s, on }] : [];
    });
  }
  private goOn(announcements: boolean) { const c = step(this.lib, announcements ? this.state.announcement : this.state.slide, 1, !announcements); if (c) this.trigger(c, true); }
  /** Sets the moment a slide goes on after its video, again whenever the video is held, moved or changed. One that loops counts as played after a time round. */
  private awaitMedia() {
    for (const { announcements, cue, s, on } of this.waiting()) {
      if (on !== 'video') continue;
      clearTimeout(announcements ? this.announceAdvance : this.slideAdvance);
      const m = this.state.media, long = m && (this.lengths.get(m.path) ?? m.duration), mine = m && M.showsSame(m, s.media) && !this.state.mediaPausedAt && !!step(this.lib, cue, 1, !announcements); let turn: Turn | undefined, t: ReturnType<typeof setTimeout> | undefined;
      if (mine && long) {
        const c = courseOf(m, long), plays = c.rounds === Infinity ? c.long - c.soft : (c.long - c.soft) * (c.rounds - 1) + c.long, seconds = c.time < Infinity ? c.time : plays / c.speed;
        // A loop that was already going round when the slide went up plays to its next end.
        const gone = Math.max(0, this.now() - this.state.mediaStartedAt) / 1000, rounds = c.rounds === Infinity && c.time === Infinity ? Math.floor(gone / seconds) : 0;
        turn = { from: this.state.mediaStartedAt + rounds * seconds * 1000, seconds };
        t = setTimeout(() => this.goOn(announcements), Math.max(0, turn.from + seconds * 1000 - this.now()));
      }
      if (announcements) this.announceAdvance = t; else this.slideAdvance = t;
      this.state = { ...this.state, [announcements ? 'announceTurn' : 'slideTurn']: turn };
    }
  }

  private clearSlide() { clearTimeout(this.slideAdvance); this.set({ slide: undefined, slideTurn: undefined }); }
  private clearAnnouncement() { clearTimeout(this.announceAdvance); this.announcementMedia = undefined; this.set({ announcement: undefined, announceTurn: undefined }); }

  // MARK: Media

  playMedia(m: M.MediaRef, transition?: M.Transition) {
    if (m.kind === 'audio') return this.set({ audio: m, music: undefined, audioPaused: false });
    if (transition) this.state = { ...this.state, mediaTransition: transition };
    if (this.keeps(m, this.state.media, this.state.mediaStartedAt, this.state.mediaPausedAt)) { clearTimeout(this.mediaWait); return this.onChange(); }
    if (m.kind === 'window') {
      this.log(`Other programs' windows aren't in this version yet, so "${M.mediaName(m)}" was skipped`);
      return this.onChange();
    }
    clearTimeout(this.mediaWait);
    const up = () => this.set({ media: m, mediaStartedAt: this.now(), mediaPausedAt: undefined, mediaPlay: this.state.mediaPlay + 1 }, true), wait = m.adjust?.delay ?? 0, t = this.state.mediaTransition;
    // What was on stays on while the next one waits.
    if (wait > 0) { this.mediaWait = setTimeout(() => { this.state = { ...this.state, mediaTransition: t }; up(); }, wait * 1000); this.onChange(); } else up();
  }
  private layerWaits = new Map<string, ReturnType<typeof setTimeout>>();
  private mediaWait?: ReturnType<typeof setTimeout>;

  /** Whether playing something that is already on leaves it as it is. */
  private keeps(m: M.MediaRef, was: M.MediaRef | undefined, startedAt: number, pausedAt?: number) {
    const again = m.adjust?.retrigger ?? 'auto';
    if (!M.showsSame(m, was) || again === 'restart') return false;
    return again === 'keep' || m.kind !== 'video' || !m.duration || !where(m, ((pausedAt ?? this.now()) - startedAt) / 1000, m.duration).done;
  }

  musicClock(x: { at: number; long: number; playing: boolean }) { if (this.state.audio) this.set({ musicClock: { at: x.at, long: x.long, ...(x.playing ? { since: this.now() } : {}) } }); }
  pauseAudio(audioPaused: boolean) { this.set({ audioPaused }); }

  /** The player that is heard is never moved to fit the clock, so the clock is moved to fit it. */
  correct(clock: string, by: number) {
    if (clock === `main ${this.state.mediaPlay}`) {
      if (!this.state.media || this.state.mediaPausedAt) return;
      const at = this.state.mediaStartedAt + by; if (this.lastMark?.startedAt === this.state.mediaStartedAt) this.lastMark.startedAt = at;
      return this.set({ mediaStartedAt: at }, true);
    }
    const now = Object.entries(this.state.late ?? {}).slice(-20); this.set({ late: { ...Object.fromEntries(now), [clock]: (this.state.late?.[clock] ?? 0) + by } }, true);
  }

  /** Holds, carries on or jumps to a time in the video that is on, without starting it over. */
  playback(x: { paused?: boolean; seek?: number }) {
    const { media: m, mediaPausedAt: held, mediaStartedAt: at } = this.state, now = this.now();
    if (!m) return;
    if (x.paused === true && !held) this.set({ mediaPausedAt: now }, true);
    if (x.paused === false && held) this.set({ mediaPausedAt: undefined, mediaStartedAt: at + now - held }, true);
    if (x.seek !== undefined) { const a = m.adjust ?? {}, from = a.inPoint ?? 0; this.set({ mediaStartedAt: (this.state.mediaPausedAt ?? now) - (Math.max(0, x.seek - from) / Math.min(8, Math.max(0.1, a.speed ?? 1))) * 1000 }, true); }
  }

  /** The list's own copy of what is on was edited: the screens follow without starting over. */
  mediaEdited(l: M.MediaRef[]) {
    const m = l.find(x => x.id === this.state.media?.id && x.path === this.state.media.path);
    if (m && m !== this.state.media) this.set({ media: m }, true);
  }

  /** Clearing media always fades it, at least half a second, whatever brings media in. */
  private stopMedia(fade = false, ended = false) {
    clearTimeout(this.mediaWait);
    const t = this.lib.show.mediaTransition;
    this.set({
      media: undefined, mediaPausedAt: undefined,
      ...(fade ? { mediaTransition: { kind: 'dissolve', duration: Math.max(0.5, t.kind === 'cut' ? 0.6 : seconds(t)), direction: 'left' } as M.Transition } : {}),
    }, !ended);
  }

  /** A video reached its end on a screen. */
  mediaEnded(id: string) {
    const black = (m: M.MediaRef): M.MediaRef => ({ id: m.id + ':end', path: '#000000', kind: 'color', loop: false, muted: true, name: 'Black' }), on = this.state.media;
    if (on?.id === id && on.kind === 'video') {
      const after = afterOf(on), t = this.lib.show.mediaTransition, fade: M.Transition = { kind: 'dissolve', duration: Math.max(0.5, seconds(t)), direction: 'left' };
      if (after === 'fadeClear') this.stopMedia(true, true);
      if (after === 'clear') { this.state = { ...this.state, mediaTransition: CUT }; this.stopMedia(false, true); }
      if (after === 'black' || after === 'fadeBlack') this.set({ media: black(on), mediaPlay: this.state.mediaPlay + 1, mediaTransition: after === 'black' ? CUT : fade });
    }
    for (const [k, l] of Object.entries(this.state.layers)) if (l.media?.id === id && l.media.kind === 'video' && afterOf(l.media) !== 'hold') {
      const { [k]: _, ...rest } = this.state.layers, media = afterOf(l.media).toLowerCase().includes('black') ? black(l.media) : undefined;
      this.set({ layers: media || l.cue ? { ...this.state.layers, [k]: { ...l, media } } : rest });
    }
  }
  audioEnded(id: string) {
    const was = this.state.audio;
    if (was?.id !== id) return;
    if (this.state.music) return this.nextTrack(false);
    this.set({ audio: undefined });
    for (const w of this.waiting()) if (w.on === 'audio' && M.showsSame(w.s.audio, was)) this.goOn(w.announcements);
  }

  private order(l: M.AudioPlaylist) {
    const ids = l.tracks.map(t => t.id);
    if (l.shuffle) for (let i = ids.length - 1; i > 0; i--) { const k = Math.floor(Math.random() * (i + 1)); [ids[i], ids[k]] = [ids[k], ids[i]]; }
    return ids;
  }
  private plays = 0;
  private track(l: M.AudioPlaylist, order: string[], at: number) {
    const t = l.tracks.find(x => x.id === order[at]);
    // Each playing has its own id, so one track on repeat still starts again.
    if (t) this.set({ audio: { ...t, id: `${t.id}:${++this.plays}`, loop: false }, music: { list: l.id, order, at }, audioPaused: false });
    else this.set({ audio: undefined, music: undefined });
  }
  /** On to the next track; at the end, round again if the list does. A track taken off the list is passed over. */
  private nextTrack(asked: boolean) {
    const m = this.state.music, l = M.audioLists(this.lib.show).find(x => x.id === m?.list);
    if (!m || !l) return asked ? undefined : this.set({ audio: undefined, music: undefined });
    for (let at = m.at + 1; at < m.order.length; at++) if (l.tracks.some(t => t.id === m.order[at])) return this.track(l, m.order, at);
    if (l.loop && l.tracks.length) return this.track(l, this.order(l), 0);
    this.set({ audio: undefined, music: undefined });
  }

  private toggleProp(id: string) {
    if (this.state.props.includes(id)) return this.set({ props: this.state.props.filter(x => x !== id) });
    const def = this.lib.show.props.find(p => p.id === id);
    if (!def) return;
    const at = this.now();
    this.propShownAt.set(id, at);
    this.set({ props: [...this.state.props, id] });
    if (def.autoClear && def.autoClear > 0) setTimeout(() => {
      // Only if it is still the same showing, not one put up again since.
      if (this.propShownAt.get(id) === at && this.state.props.includes(id)) this.set({ props: this.state.props.filter(x => x !== id) });
    }, def.autoClear * 1000);
  }

  // MARK: Timers

  private timer(what: string, id: string) {
    const def = this.lib.show.timers.find(t => t.id === id);
    if (!def) return;
    const now = this.now(), target = () => (def.kind === 'toNextService' ? nextService(now, this.lib.show.serviceTimes) : undefined);
    let r: TimerRun = { ...(this.state.timers[id] ?? { running: false, banked: 0 }) };
    if (what === 'startTimer') { if (!r.running) r = { ...r, running: true, startedAt: now }; r.target ??= target(); }
    if (what === 'stopTimer') { if (r.running && r.startedAt) r.banked += (now - r.startedAt) / 1000; r.running = false; r.startedAt = undefined; }
    if (what === 'resetTimer') r = { running: r.running, startedAt: r.running ? now : undefined, banked: 0, target: r.running ? target() : undefined };
    this.lastTimer.delete(id);
    this.set({ timers: { ...this.state.timers, [id]: r } });
  }

  /** Runs what a timer does as it passes a time. Called a few times a second. */
  tick() {
    const now = this.now();
    this.markers(now);
    for (const def of this.lib.show.timers) {
      const run = this.state.timers[def.id];
      if (!def.cues.length || !run?.running) { this.lastTimer.delete(def.id); continue; }
      const v = timerValue(def, run, now, this.lib.show.serviceTimes), was = this.lastTimer.get(def.id);
      this.lastTimer.set(def.id, v);
      if (was === undefined) continue;
      for (const c of def.cues) if (def.kind === 'elapsed' ? was < c.at && v >= c.at : was > c.at && v <= c.at) void this.run(c.actions);
    }
  }

  private lastMark?: { id: string; startedAt: number; pos: number };
  /** Runs what a video does as it passes its markers. */
  private markers(now: number) {
    const m = this.state.media, a = m?.adjust ?? {};
    if (!m?.markers?.length || this.state.mediaPausedAt) { if (!m) this.lastMark = undefined; return; }
    const from = a.inPoint ?? 0, pos = where(m, (now - this.state.mediaStartedAt) / 1000, m.duration ?? 0).at, last = this.lastMark;
    const was = last?.id === m.id && last.startedAt === this.state.mediaStartedAt ? last.pos : from - 0.001;
    this.lastMark = { id: m.id, startedAt: this.state.mediaStartedAt, pos };
    for (const k of m.markers) if (pos >= was ? k.at > was && k.at <= pos : k.at > was || k.at <= pos) void this.run(k.actions);
  }

  // MARK: Following edits

  /**
   * A cue holds a place in the play order. After an edit the live slide is found again by its id and which time
   * round it was, so the screens stay on the same words. If it is gone, the slide now in its place shows rather
   * than nothing.
   */
  presentationChanged(old: M.Presentation, next: M.Presentation) {
    const remap = (c?: Cue): Cue | undefined => {
      if (!c || c.presentationID !== next.id) return c;
      const was = M.ordered(old), o = M.ordered(next), sid = was[c.index]?.slide.id;
      if (sid) {
        const nth = was.slice(0, c.index).filter(x => x.slide.id === sid).length;
        const hits = o.filter(x => x.slide.id === sid);
        if (hits.length) return { ...c, index: (hits[nth] ?? hits[0]).index };
      }
      return o.length ? { ...c, index: Math.min(Math.max(0, c.index), o.length - 1) } : c;
    };
    this.state = { ...this.state, slide: remap(this.state.slide), announcement: remap(this.state.announcement), focus: remap(this.state.focus),
      layers: Object.fromEntries(Object.entries(this.state.layers).map(([k, l]) => [k, { ...l, cue: remap(l.cue) }])) };
    this.retime(next);
    this.onChange();
  }

  /** A live slide that went to another presentation is followed there, so the screens stay as they are and Next goes on from its new place. */
  slidesMoved(moves: Moved[]) {
    this.moves = [...this.moves, ...moves].slice(-500);
    const follow = (c?: Cue): Cue | undefined => {
      const id = c && M.ordered(this.pres(c.presentationID) ?? M.presentation({}))[c.index]?.slide.id, m = c && moves.find(x => x.from === c.presentationID && x.id === id), to = m && this.pres(m.to), at = to && M.ordered(to).find(x => x.slide.id === m.as);
      if (!c || !m || !at) return c;
      return this.beside(c, m.to, at.index);
    };
    this.state = { ...this.state, slide: follow(this.state.slide), announcement: follow(this.state.announcement), layers: Object.fromEntries(Object.entries(this.state.layers).map(([k, l]) => [k, { ...l, cue: follow(l.cue) }])) };
    this.onChange();
  }

  /** A time changed on the slide that is on, or a slideshow turned on or off, counts from when the slide went up. */
  private retime(p: M.Presentation) {
    for (const announcements of [false, true]) {
      const cue = announcements ? this.state.announcement : this.state.slide, s = cue?.presentationID === p.id ? M.ordered(p)[cue.index]?.slide : undefined, was = announcements ? this.state.announceTurn : this.state.slideTurn;
      if (!cue || !s) continue;
      const shown = announcements ? this.state.announceShownAt : this.state.slideShownAt;
      // Turned on after the slide has been up a while, it still gets its full time.
      this.scheduleAdvance(p, cue, s, announcements, was ? shown : this.now());
    }
  }

  /** Item places follow their item when a playlist is reordered; an item that is gone lets go of the cue's place. */
  playlistsChanged(old: M.Playlist[], next: M.Playlist[]) {
    const fix = (c?: Cue): Cue | undefined => {
      if (!c || c.itemIndex === undefined) return c;
      const id = old.find(p => p.id === c.playlistID)?.items[c.itemIndex]?.id, items = next.find(p => p.id === c.playlistID)?.items;
      if (!items) return { presentationID: c.presentationID, index: c.index };
      let i = items.findIndex(x => x.id === id);
      if (i < 0) i = items.findIndex(x => x.kind.presentation?._0 === c.presentationID);
      return i < 0 ? { ...c, itemIndex: Math.max(0, Math.min(c.itemIndex, items.length) - 1) } : { ...c, itemIndex: i };
    };
    this.state = { ...this.state, slide: fix(this.state.slide), announcement: fix(this.state.announcement), focus: fix(this.state.focus) };
    this.onChange();
  }
}

// MARK: Reading, shared with the windows

type Lib = Pick<Library, 'show' | 'presentations'>;

function firstEnabled(p: M.Presentation | undefined, from: number, dir: number): number | undefined {
  const o = p ? M.ordered(p) : [];
  for (let i = from; o[i]; i += dir) if (o[i].slide.enabled) return i;
  return undefined;
}

/** The cue some slides away, past disabled slides, looping or going on to the next item at the ends. */
export function step(lib: Lib, cue: Cue | undefined, by: number, crossItems: boolean): Cue | undefined {
  const p = lib.presentations.find(x => x.id === cue?.presentationID);
  if (!cue || !p) return undefined;
  const o = M.ordered(p);
  let i = cue.index + by;
  while (o[i] && !o[i].slide.enabled) i += by;
  if (o[i]) return { ...cue, index: i };
  if (p.loops && by > 0) { const first = firstEnabled(p, 0, 1); if (first !== undefined) return { ...cue, index: first }; }
  if (!crossItems || !cue.playlistID || cue.itemIndex === undefined) return undefined;
  return neighbourItem(lib, cue.playlistID, cue.itemIndex, by > 0 ? 1 : -1, by < 0);
}

function neighbourItem(lib: Lib, plid: string, from: number, dir: number, atEnd: boolean): Cue | undefined {
  const items = lib.show.playlists.find(p => p.id === plid)?.items ?? [];
  for (let j = from + dir; items[j]; j += dir) {
    const p = lib.presentations.find(x => x.id === items[j].kind.presentation?._0);
    if (!p || p.kind === 'announcement') continue;
    const count = M.ordered(p).length;
    if (count) return { presentationID: p.id, playlistID: plid, itemIndex: j, index: (atEnd ? firstEnabled(p, count - 1, -1) : firstEnabled(p, 0, 1)) ?? (atEnd ? count - 1 : 0) };
  }
  return undefined;
}


/** The start of the next service. One that began in the last 20 minutes still counts, so a late countdown runs past zero. */
export function nextService(now: number, times: M.ServiceTime[]): number | undefined {
  const from = now - 20 * 60_000;
  const all = times.map(t => {
    const d = new Date(from);
    d.setHours(t.hour, t.minute, 0, 0);
    d.setDate(d.getDate() + ((t.weekday - 1 - d.getDay() + 7) % 7));
    if (d.getTime() < from) d.setDate(d.getDate() + 7);
    return d.getTime();
  });
  return all.length ? Math.min(...all) : undefined;
}

export function timerValue(def: M.TimerDef, run: TimerRun | undefined, now: number, times: M.ServiceTime[] = []): number {
  const counted = (run?.banked ?? 0) + (run?.running && run.startedAt ? (now - run.startedAt) / 1000 : 0);
  let left: number;
  if (def.kind === 'elapsed') return counted;
  if (def.kind === 'countdown') left = def.duration - counted;
  else if (def.kind === 'toNextService') {
    const t = run?.target ?? nextService(now, times);
    if (t === undefined) return 0;
    left = (t - now) / 1000;
  } else {
    // A time of day: the one within the last or next twelve hours.
    const want = new Date(def.target), t = new Date(now);
    t.setHours(want.getHours(), want.getMinutes(), want.getSeconds(), 0);
    left = (t.getTime() - now) / 1000;
    if (left < -43_200) left += 86_400;
    if (left > 43_200) left -= 86_400;
  }
  return def.allowsOverrun ? left : Math.max(0, left);
}

/** The color a timer has turned by now, if any. It turns as the time it was given for comes up on the screen. */
export function timerColor(def: M.TimerDef, v: number): M.RGBA | undefined {
  const l = def.colors ?? [], up = def.kind === 'elapsed', due = l.filter(c => (up ? v >= c.at : Math.floor(v) <= c.at)).sort((a, b) => (up ? b.at - a.at : a.at - b.at))[0];
  // Past zero, a color meant for before it gives way to the one for being over, where there is one.
  return due && !up && v <= -1 && due.at > 0 ? undefined : due?.color;
}
/** "2:00", "90" or "-0:30" as seconds. */
export function readLength(s: string): number | undefined {
  const m = /^\s*([-−]?)\s*(?:(\d+):)?(?:(\d+):)?(\d+)\s*$/.exec(s); if (!m) return undefined;
  const [, minus, a, b, c] = m, n = (b === undefined ? Number(a ?? 0) * 60 : Number(a) * 3600 + Number(b) * 60) + Number(c); return minus && n ? -n : n;
}

export function formatTime(s: number): string {
  const t = Math.floor(Math.abs(s)), h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), p = (n: number) => String(n).padStart(2, '0');
  return (s < 0 && t > 0 ? '-' : '') + (h ? `${h}:${p(m)}:${p(t % 60)}` : `${m}:${p(t % 60)}`);
}

const LIVE_TOKEN = /^(time|time:seconds|date|day|timer:.*)$/i;
/** The boxes a message asks the operator to fill, with what each starts with. {Message=Owner of a } starts filled in. */
export function messageFields(template: string): { name: string; start: string }[] {
  const out: { name: string; start: string }[] = [];
  for (const m of template.matchAll(/\{([^}]+)\}/g)) {
    const eq = m[1].indexOf('='), name = eq < 0 ? m[1] : m[1].slice(0, eq).trim();
    if (!LIVE_TOKEN.test(name) && !out.some(f => f.name === name)) out.push({ name, start: eq < 0 ? '' : m[1].slice(eq + 1) });
  }
  return out;
}
export const renderMessage = (template: string, values: Record<string, string>) => template.replace(/\{([^}]+)\}/g, (all, raw: string) => {
  const eq = raw.indexOf('='), name = eq < 0 ? raw : raw.slice(0, eq).trim();
  return values[name] ?? (eq < 0 ? all : raw.slice(eq + 1));
});

/** Live words inside any text: {time}, {time:seconds}, {date}, {day}, {timer:Name}. */
export const hasLiveWords = (s: string) => [...s.matchAll(/\{([^}]+)\}/g)].some(m => LIVE_TOKEN.test(m[1]));
export function fillWords(s: string, now: number, timer: (name: string) => string): string {
  const d = new Date(now), h = d.getHours() % 12 || 12, p = (n: number) => String(n).padStart(2, '0');
  return s.replace(/\{([^}]+)\}/g, (all, raw: string) => {
    if (!LIVE_TOKEN.test(raw)) return all;
    switch (raw.toLowerCase()) {
      case 'time': return `${h}:${p(d.getMinutes())}`;
      case 'time:seconds': return `${h}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
      case 'date': return d.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
      case 'day': return d.toLocaleDateString('en-US', { weekday: 'long' });
      default: return timer(raw.slice(6).trim());
    }
  });
}
export { CUT };
