// The library's types, as the Mac app writes them to JSON. The file format is shared: a library can be opened
// by either app, so names, defaults and enum shapes here must match Sources/CueScreens/Model.
//
// Swift writes an enum case with values as {"case": {"_0": value}} (or named values), a case without values as
// {"case": {}}, and a dictionary keyed by UUID as a flat list: [key, value, key, value].
//
// Objects are kept as they were read, unknown keys included, so opening a library here never drops something
// only the Mac app understands. The fill functions add what is missing; they never remove.

import type { BySize } from './sizes.ts';
export const CANVAS = { w: 1920, h: 1080 };

export interface RGBA { r: number; g: number; b: number; a: number }
export interface Box { x: number; y: number; w: number; h: number }
export type HAlign = 'leading' | 'center' | 'trailing';
export type VAlign = 'top' | 'middle' | 'bottom';

export interface TextAnimation {
  start: 'withSlide' | 'onClick'; buildOut: boolean; unit: 'character' | 'word' | 'line' | 'all';
  effect: string; order: 'forward' | 'reverse' | 'center' | 'random';
  duration: number; stagger: number; delay: number; motion: string; motionStrength: number; motionSpeed: number;
}

export interface TextStyle {
  font: string; weight: number; italic: boolean; size: number; color: RGBA; hAlign: HAlign; vAlign: VAlign;
  lineSpacing: number; uppercase: boolean; shadow: boolean; outline: number; outlineColor: RGBA; shrinkToFit: boolean;
  tracking: number; capitalization: 'asTyped' | 'lower' | 'title' | 'sentence'; list: string;
  shadowStyle?: { color: RGBA; blur: number; x: number; y: number };
  glow?: { color: RGBA; radius: number };
  gradient?: { color: RGBA; angle: number };
  lineBox?: { color: RGBA; padding: number; radius: number };
  animation?: TextAnimation;
  scroll?: { direction?: string; speed?: number; gap?: number };
  /** Only this version draws these. */
  underline?: boolean; strike?: boolean;
  /** How the words and their box suit each other, where `shrinkToFit` can't say it. Read it with `fitOf`. */
  fit?: 'clip' | 'up' | 'both' | 'box';
  /** Times the usual height of a line, and points between paragraphs. */
  lineHeight?: number; paragraphGap?: number; justify?: boolean;
  /** Points kept clear inside the box. */
  margins?: { l: number; t: number; r: number; b: number };
  /** Line breaks taken out, replaced with `joiner`, or put after each word or letter. The words themselves stay as typed. */
  lines?: 'join' | 'replace' | 'word' | 'letter'; joiner?: string;
  /** What fills the letters instead of a color. `cut` is a hole through the box behind them. */
  paint?: { kind: 'cut' | 'media' | 'invert' | 'blur'; media?: MediaRef; amount?: number };
}
export type TextFit = 'off' | 'clip' | 'down' | 'up' | 'both' | 'box';
const SHRINKS: Record<string, boolean> = { clip: false, up: false, both: true, box: false };
/** When the Mac app changed `shrinkToFit`, that is what counts. */
export const fitOf = (s: TextStyle): TextFit => (s.fit && SHRINKS[s.fit] === s.shrinkToFit ? s.fit : s.shrinkToFit ? 'down' : 'off');
export const withFit = (fit: TextFit): Pick<TextStyle, 'fit' | 'shrinkToFit'> => (fit === 'off' || fit === 'down' ? { fit: undefined, shrinkToFit: fit === 'down' } : { fit, shrinkToFit: SHRINKS[fit] });

export type MediaKind = 'image' | 'video' | 'audio' | 'color' | 'camera' | 'ndi' | 'window';
export interface MediaAdjust {
  scaling: 'fill' | 'fit' | 'stretch'; zoom: number; offsetX: number; offsetY: number; flipH: boolean; flipV: boolean;
  brightness: number; contrast: number; saturation: number; blur: number; inPoint: number; outPoint?: number;
  speed: number; volume: number; end?: 'loop' | 'hold' | 'clear';
  /** Only this version writes these. */
  alignX: number; alignY: number; rotation: 0 | 90 | 180 | 270; hue: number; grayscale: number; sepia: number; invert: number; opacity: number; tint?: RGBA;
  /** auto, the usual, starts a video again only if it had ended. */
  retrigger?: 'keep' | 'restart' | 'auto';
  playback?: 'stop' | 'loop' | 'count' | 'time'; playCount?: number; playTime?: number; after?: 'hold' | 'black' | 'clear' | 'fadeBlack' | 'fadeClear';
  /** Seconds the end fades into the start; seconds it waits before it goes up. */
  softLoop?: number; delay?: number;
  /** Parts cut off each side, from 0 to 1; the bars around a picture that doesn't fill are filled with a blurred copy. */
  crop?: { l: number; t: number; r: number; b: number }; blurFill?: boolean;
}
/** Runs its actions as a video passes a moment. With a `look`, the video has those effects there and moves between them on the way from one marker to the next. */
export interface Marker { id: string; at: number; name: string; color: RGBA; actions: Action[]; look?: Partial<MediaAdjust>; ease?: 'even' | 'smooth' | 'jump' }
export interface MediaRef { id: string; path: string; kind: MediaKind; loop: boolean; muted: boolean; adjust?: Partial<MediaAdjust>;
  name?: string; folder?: string; duration?: number; /** What a camera calls itself, to find it by when it gets a new number. */ device?: string; thumbAt?: number; markers?: Marker[] }

export type FillSource = { media?: { _0: MediaRef }; screen?: { _0: string }; currentSlide?: object; nextSlide?: object };
export type ElementBuild = { theme?: object; off?: object; own?: { _0: TextAnimation } };

export interface TextSpan {
  text: string; bold?: boolean; italic?: boolean; underline?: boolean; strike?: boolean;
  color?: RGBA; highlight?: RGBA; scale?: number; font?: string;
}

export interface SlideElement {
  id: string; kind: 'text' | 'image' | 'shape' | 'media'; text: string; box: Box; cornerRadius: number;
  shape: 'rectangle' | 'ellipse' | 'line' | 'triangle'; strokeWidth: number; rotation: number; opacity: number;
  locked: boolean; name: string; flipX: boolean; flipY: boolean; feather: number; sourceFillsText: boolean; keepsShape: boolean;
  style?: TextStyle; imagePath?: string; fill?: RGBA; stroke?: RGBA; media?: MediaRef; source?: FillSource;
  spans?: TextSpan[]; dropShadow?: { color: RGBA; blur: number; x: number; y: number }; build?: ElementBuild;
  /** The layer it shows on; none is the main one. */
  layerID?: string;
  /** Only on these screens; none is every screen that shows the layer. */
  screenIDs?: string[];
  /** Its place on screens of another shape, by shape. Only this version writes it. */
  bySize?: BySize;
  /** A box that fills itself in, such as a timer, instead of words. Only this version writes it. */
  shows?: LiveThing;
}
/** What a stage display's own things have besides a place, a box and letters. */
export type LiveThing = Omit<Partial<StageItem>, 'box' | 'bySize' | 'rotation' | 'more'> & { kind: string };

export interface Transition { kind: 'cut' | 'dissolve' | 'dip' | 'push' | 'cover' | 'wipe' | 'zoom'; duration: number; direction: 'left' | 'right' | 'up' | 'down' }

export interface Slide {
  id: string; label: string; elements: SlideElement[]; notes: string; actions: Action[]; enabled: boolean;
  media?: MediaRef; audio?: MediaRef; autoAdvance?: number; chords?: string; transition?: Transition;
  mediaTransition?: Transition; background?: RGBA; cuesBy?: string;
  /** Media for layers other than the main one, by layer. */
  layerMedia?: Record<string, MediaRef>; themeID?: string;
  /** Goes to the next slide when its video, or else its audio, has played. */
  afterMedia?: boolean; /** Its actions run each time a slideshow comes back to it, not only the first. */ everyRound?: boolean;
}
/** What a slide that moves on after its media waits for. */
export const waitsFor = (s: Slide): 'video' | 'audio' | undefined => (!s.afterMedia ? undefined : s.media?.kind === 'video' ? 'video' : s.audio ? 'audio' : undefined);
export interface SlideGroup { id: string; name: string; color: RGBA; slides: Slide[] }
export interface Arrangement { id: string; name: string; groupIDs: string[] }
export type PresentationKind = 'song' | 'message' | 'announcement' | 'scripture' | 'other';
export const KINDS: { id: PresentationKind; title: string; plural: string }[] = [
  { id: 'song', title: 'Song', plural: 'Songs' }, { id: 'message', title: 'Message', plural: 'Messages' },
  { id: 'announcement', title: 'Announcement', plural: 'Announcements' },
  { id: 'scripture', title: 'Scripture', plural: 'Scripture' }, { id: 'other', title: 'Other', plural: 'Other' },
];
export interface CCLIInfo { songNumber: string; author: string; publisher: string; copyrightYear: string }
export interface Presentation {
  id: string; name: string; kind: PresentationKind; groups: SlideGroup[]; arrangements: Arrangement[];
  ccli: CCLIInfo; loops: boolean; modified: string;
  arrangementID?: string; themeID?: string; build?: ElementBuild; key?: string; playKey?: string; streamThemeID?: string;
  slideTransition?: Transition; mediaTransition?: Transition;
  /** Every slide moves on after this many seconds, unless it has its own time. */
  slideshow?: { on: boolean; seconds: number };
  /** The library folder it is filed in; none goes by its type. */
  folder?: string;
}
export interface PlaySlide { index: number; groupIndex: number; slideIndex: number; group: SlideGroup; slide: Slide }

export interface Theme { id: string; name: string; text: TextStyle; textBox: Box; background: RGBA; media?: MediaRef; folder?: string; layerMedia?: Record<string, MediaRef>;
  /** Pictures, shapes and fixed words behind the slide's own. Only this version writes them. */
  elements?: SlideElement[];
  /** How far the words are turned. */
  textTurn?: number;
  /** Its place on screens of another shape, by shape. Only this version writes it. */
  bySize?: BySize; }

export type PlaylistItemKind = { presentation?: { _0: string }; header?: { _0: string }; media?: { _0: MediaRef }; placeholder?: { _0: string } };
export interface PlaylistItem { id: string; kind: PlaylistItemKind; arrangementID?: string; color?: RGBA; label?: string }
export interface Playlist { id: string; name: string; date?: string; items: PlaylistItem[]; folder?: string }

export type Layer = 'media' | 'slide' | 'announcements' | 'props' | 'messages';
export const LAYERS: { id: Layer; title: string }[] = [
  { id: 'messages', title: 'Messages' }, { id: 'props', title: 'Overlays' }, { id: 'announcements', title: 'Announcements' },
  { id: 'slide', title: 'Slide' }, { id: 'media', title: 'Media' },
];

/** A layer a library can add, beside the five every library starts with. Kept bottom first in `show.layers`. */
export interface LayerDef { id: string; name: string; keeps?: boolean }
export const isBuiltIn = (id: string) => LAYERS.some(l => l.id === id);
/** Every layer in use, bottom first. */
export const layersOf = (s: ShowConfig): LayerDef[] => (s.layers?.length ? s.layers : [...LAYERS].reverse().map(l => ({ id: l.id, name: l.title })));
/** Where a slide's words, and its background, go unless it says otherwise. */
export const mainLayer = (s: ShowConfig) => (s.mainLayerID && layersOf(s).some(l => l.id === s.mainLayerID) ? s.mainLayerID : 'slide');
export const mainMediaLayer = (s: ShowConfig) => (s.mainMediaLayerID && layersOf(s).some(l => l.id === s.mainMediaLayerID) ? s.mainMediaLayerID : 'media');
export const mainScreen = (s: ShowConfig) => s.screens.find(x => x.role === 'audience') ?? s.screens[0];

export interface ScreenConfig {
  id: string; name: string; role: 'audience' | 'stage'; output: Record<string, unknown>; width: number; height: number; enabled: boolean;
  stageLayoutID?: string; slideTransition?: Transition; mediaTransition?: Transition;
}
export interface ScreenLook { layers: string[]; themeID?: string; stageLayoutID?: string; lowerThirdID?: string; songsWordsOnly: boolean }
export interface Look { id: string; name: string; screens: (string | ScreenLook)[] }

/** Where a stage item's own value goes among the words around it. */
export const VALUE = '{value}';
/** The words around an item's value. `words` holds all of them; `prefix`, from before, only those in front. */
export const wordsOf = (i: Pick<StageItem, 'kind' | 'words' | 'prefix'>) => i.words ?? (i.prefix ?? (i.kind === 'nextGroup' ? 'Next: ' : '')) + VALUE;
export interface StageItem {
  /** Only this version writes it. The words in front are also kept as the prefix, for the original app. */
  words?: string;
  id: string; kind: string; box: Box; size: number; color: RGBA; showChords: boolean; numbers: boolean;
  timerID?: string; screenID?: string; chordColor?: RGBA; font?: string; weight?: number; hAlign?: HAlign; vAlign?: VAlign;
  uppercase?: boolean; chordScale?: number; fill?: RGBA; cornerRadius?: number; borderColor?: RGBA; borderWidth?: number;
  padding?: number; labelColor?: RGBA; showLabel?: boolean; overrunColor?: RGBA; prefix?: string; showKey?: boolean; clockFormat?: string;
  /** The output it is for, by name, until this computer has one called that. */
  screenName?: string;
  /** A countdown of the music rather than the video. */
  of?: 'music';
  /** What a text style has beyond the fields above. Only this version writes it. */
  more?: Partial<TextStyle>;
  rotation?: number;
  /** A group's box takes the group's color. When it isn't said, one that has a color does. */
  groupColor?: boolean;
  /** Its place on screens of another shape, by shape. Only this version writes it. */
  bySize?: BySize;
}
/** `extras` are plain words, shapes and pictures; `shape` is the size of the screen it was made for. Only this version writes those. */
export interface StageLayout { id: string; name: string; background: RGBA; items: StageItem[]; folder?: string; extras?: SlideElement[]; shape?: { w: number; h: number } }
export interface Prop { id: string; name: string; elements: SlideElement[]; autoClear?: number }
export interface MessageDef { id: string; name: string; template: string; style: TextStyle; box: Box; fill: RGBA; rotation?: number; bySize?: BySize }
export interface ServiceTime { id: string; weekday: number; hour: number; minute: number }
export interface TimerDef {
  id: string; name: string; kind: 'countdown' | 'countdownToTime' | 'elapsed' | 'toNextService';
  duration: number; target: string; allowsOverrun: boolean; cues: { at: number; actions: Action[] }[];
  /** The color its time turns, from so many seconds left, or counted when it counts up. Below zero is past the end. */
  colors?: { id: string; at: number; color: RGBA }[];
}
export interface Macro { id: string; name: string; color: RGBA; actions: Action[]; moment: boolean; icon?: string; stepsBy?: string }
export interface LowerThird {
  id: string; name: string; position: 'left' | 'center' | 'right'; width: number; height: number; margin: number; bottom: number;
  padding: number; growsWithText: boolean; bar: RGBA; barGradient?: RGBA; corner: number; accent?: RGBA;
  accentSide: 'left' | 'top' | 'bottom'; accentSize: number; logoPath?: string; split: 'firstLine' | 'none';
  line1: TextStyle; line2: TextStyle; lineGap: number; motion: 'slide' | 'wipe' | 'rise' | 'fade' | 'cut'; duration: number;
}

/** `key` is the letter that jumps to a section of this name. */
export interface NamedColor { name: string; color: RGBA; key?: string }
export interface Copyright { on: boolean; where: 'first' | 'last' | 'both' | 'every'; license: string; size: number;
  /** How it looks and what it says, once it has been designed. */
  words?: string; style?: TextStyle; box?: Box; fill?: RGBA; rotation?: number; bySize?: BySize }
export const copyrightOf = (s: ShowConfig): Copyright => ({ on: false, where: 'first', license: '', size: 24, ...s.copyright });

/** Music that plays one track after another. */
export interface AudioPlaylist { id: string; name: string; tracks: MediaRef[]; shuffle: boolean; loop: boolean; crossfade: number }
export const audioLists = (s: Pick<ShowConfig, 'audioPlaylists'>) => (Array.isArray(s.audioPlaylists) ? s.audioPlaylists : []) as AudioPlaylist[];

/** One key, the action's name, holding its values: {"setLook": {"_0": id}}. */
export type Action = Record<string, any>;

export interface ShowConfig {
  themes: Theme[]; playlists: Playlist[]; screens: ScreenConfig[]; looks: Look[]; lookID?: string; stageLayouts: StageLayout[];
  props: Prop[]; messages: MessageDef[]; timers: TimerDef[]; macros: Macro[]; media: MediaRef[]; logo?: MediaRef;
  slideTransition: Transition; mediaTransition: Transition; typeThemes?: Record<string, string>;
  lowerThirds: LowerThird[]; serviceTimes: ServiceTime[];
  layers?: LayerDef[]; mainLayerID?: string; mainMediaLayerID?: string; mainScreenID?: string; folders?: string[]; serviceFolders?: string[]; mediaFolders?: string[]; themeFolders?: string[]; stageFolders?: string[];
  copyright?: Copyright; sections?: NamedColor[]; labels?: NamedColor[]; favoriteTransitions?: Transition[]; noBackgrounds?: boolean; audioPlaylists?: AudioPlaylist[]; [other: string]: unknown;
}

// MARK: Making values

/** Swift writes UUIDs in capitals and compares them as text here, so new ones are made the same way. */
export const uuid = () => globalThis.crypto.randomUUID().toUpperCase();

/** The Mac app's date reader takes no fractions of a second. */
export const isoDate = (d = new Date()) => d.toISOString().replace(/\.\d+Z$/, 'Z');

export const rgba = (r: number, g: number, b: number, a = 1): RGBA => ({ r, g, b, a });
export const WHITE = rgba(1, 1, 1), BLACK = rgba(0, 0, 0), CLEAR = rgba(0, 0, 0, 0);
export const MIDNIGHT = rgba(9 / 255, 14 / 255, 20 / 255), GREY = rgba(230 / 255, 231 / 255, 232 / 255), REFRESH = rgba(202 / 255, 231 / 255, 249 / 255);
export function hex(s: string): RGBA | undefined {
  const m = /^\s*#?([0-9a-f]{6})([0-9a-f]{2})?\s*$/i.exec(s);
  if (!m) return undefined;
  const v = parseInt(m[1], 16);
  return rgba(((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255, m[2] ? parseInt(m[2], 16) / 255 : 1);
}
export const toHex = (c: RGBA) => '#' + [c.r, c.g, c.b].map(v => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, '0')).join('').toUpperCase();
export const css = (c?: RGBA) => c ? `rgba(${Math.round(c.r * 255)},${Math.round(c.g * 255)},${Math.round(c.b * 255)},${c.a ?? 1})` : 'transparent';

export const SAFE: Box = { x: 120, y: 90, w: 1680, h: 900 };
export const isSafe = (b: Box) => b.x === 120 && b.y === 90 && b.w === 1680 && b.h === 900;

type Raw = any;
const obj = (v: Raw): Raw => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const list = (v: Raw): Raw[] => (Array.isArray(v) ? v.filter(x => x != null) : []);
/** Defaults under what was read; null counts as missing. */
function under<T extends object>(defaults: T, v: Raw): T {
  const out: Raw = { ...obj(v) };
  for (const [k, d] of Object.entries(defaults)) if (out[k] == null) out[k] = d;
  return out;
}

export const fillColor = (v: Raw, d: RGBA = BLACK): RGBA => (v && typeof v === 'object' ? { r: v.r ?? 0, g: v.g ?? 0, b: v.b ?? 0, a: v.a ?? 1 } : { ...d });
export const fillBox = (v: Raw, d: Box = SAFE): Box => (v && typeof v === 'object' ? { x: v.x ?? 0, y: v.y ?? 0, w: v.w ?? CANVAS.w, h: v.h ?? CANVAS.h } : { ...d });
export const fillTransition = (v: Raw): Transition => under<Transition>({ kind: 'dissolve', duration: 0.5, direction: 'left' }, v);
const maybe = <T>(o: Raw, k: string, f: (v: Raw) => T) => { if (o[k] != null) o[k] = f(o[k]); else delete o[k]; };

export const fillAnimation = (v: Raw): TextAnimation => under<TextAnimation>({
  start: 'withSlide', buildOut: false, unit: 'word', effect: 'rise', order: 'forward', duration: 0.6, stagger: 0.06, delay: 0,
  motion: 'none', motionStrength: 1, motionSpeed: 1,
}, v);

export function textStyle(v: Raw = {}): TextStyle {
  const s = under<TextStyle>({
    font: 'Figtree', weight: 700, italic: false, size: 88, color: WHITE, hAlign: 'center', vAlign: 'middle', lineSpacing: 8,
    uppercase: false, shadow: true, outline: 0, outlineColor: BLACK, shrinkToFit: true, tracking: 0, capitalization: 'asTyped', list: 'none',
  }, v);
  s.color = fillColor(s.color, WHITE); s.outlineColor = fillColor(s.outlineColor);
  maybe(s, 'shadowStyle', x => under({ color: rgba(0, 0, 0, 0.65), blur: 10, x: 0, y: 4 }, x));
  maybe(s, 'glow', x => under({ color: { ...REFRESH, a: 0.9 }, radius: 18 }, x));
  maybe(s, 'gradient', x => under({ color: REFRESH, angle: 90 }, x));
  maybe(s, 'lineBox', x => under({ color: rgba(0, 0, 0, 0.7), padding: 18, radius: 8 }, x));
  maybe(s, 'animation', fillAnimation);
  maybe(s, 'margins', x => under({ l: 0, t: 0, r: 0, b: 0 }, x));
  if (s.paint) { s.paint = { ...s.paint }; maybeMedia(s.paint, 'media'); }
  return s;
}

/** What it is and where it is have no default: without them the media is dropped, not guessed. */
export function fillMedia(v: Raw): MediaRef | undefined {
  if (!v || typeof v.path !== 'string' || typeof v.kind !== 'string') return undefined;
  return under({ id: uuid(), path: v.path, kind: v.kind, loop: true, muted: false } as MediaRef, v);
}
const maybeMedia = (o: Raw, k: string) => { const m = fillMedia(o[k]); if (m) o[k] = m; else delete o[k]; };

export function element(v: Raw = {}): SlideElement {
  const e = under<SlideElement>({
    id: uuid(), kind: 'text', text: '', box: { ...SAFE }, cornerRadius: 0, shape: 'rectangle', strokeWidth: 0, rotation: 0, opacity: 1,
    locked: false, name: '', flipX: false, flipY: false, feather: 0, sourceFillsText: false, keepsShape: false,
  }, v);
  e.box = fillBox(e.box);
  maybe(e, 'style', textStyle); maybe(e, 'fill', fillColor); maybe(e, 'stroke', fillColor);
  maybeMedia(e, 'media');
  return e;
}

const maybeLayerMedia = (o: Raw) => maybe(o, 'layerMedia', v => Object.fromEntries(Object.entries(obj(v)).flatMap(([k, m]) => { const f = fillMedia(m); return f ? [[k, f]] : []; })));

export function slide(v: Raw = {}): Slide {
  const s = under<Slide>({ id: uuid(), label: '', elements: [], notes: '', actions: [], enabled: true }, v);
  s.elements = list(s.elements).map(element);
  s.actions = list(s.actions);
  maybeMedia(s, 'media'); maybeMedia(s, 'audio');
  maybe(s, 'transition', fillTransition); maybe(s, 'mediaTransition', fillTransition); maybe(s, 'background', fillColor); maybeLayerMedia(s);
  return s;
}
export const textSlide = (text: string, label = ''): Slide => slide({ label, elements: [element({ text })] });

/** Section colors, by the start of the section's name. */
export const SECTIONS: NamedColor[] = ([
  ['Verse', '#7D93AB'], ['Chorus', '#B68E8C'], ['Pre', '#BBA67F'], ['Bridge', '#9D90B3'], ['Tag', '#88A59B'], ['Intro', '#7E868F'],
  ['Outro', '#7E868F'], ['Ending', '#7E868F'], ['Interlude', '#8CA7B5'], ['Instrumental', '#8CA7B5'], ['Vamp', '#AA8FA2'],
  ['Title', '#A9C6D8'], ['Scripture', '#91A98C'], ['Point', '#B7AA84'],
] as const).map(([name, c]) => ({ name, color: hex(c)! }));
let sections = SECTIONS;
/** The library's own section colors, for sections made from now on. */
export const useSections = (l?: NamedColor[]) => { sections = l ?? SECTIONS; };
export function groupColor(name: string): RGBA {
  // The longest name that fits, so "Chorus 2" can differ from "Chorus".
  const n = name.toLowerCase(), hit = sections.filter(x => x.name && n.startsWith(x.name.toLowerCase())).sort((a, b) => b.name.length - a.name.length)[0];
  return { ...(hit?.color ?? hex('#8B939C')!) };
}
export function group(v: Raw): SlideGroup {
  const g = under<SlideGroup>({ id: uuid(), name: 'Group', color: undefined as unknown as RGBA, slides: [] }, v);
  g.color = g.color ? fillColor(g.color) : groupColor(g.name);
  g.slides = list(g.slides).map(slide);
  return g;
}

export function presentation(v: Raw): Presentation {
  const p = under<Presentation>({
    id: uuid(), name: 'Untitled', kind: 'song', groups: [], arrangements: [],
    ccli: { songNumber: '', author: '', publisher: '', copyrightYear: '' }, loops: false, modified: isoDate(),
  }, v);
  p.groups = list(p.groups).map(group);
  p.arrangements = list(p.arrangements).map(a => under({ id: uuid(), name: 'Arrangement', groupIDs: [] as string[] }, a));
  p.ccli = under({ songNumber: '', author: '', publisher: '', copyrightYear: '' }, p.ccli);
  maybe(p, 'slideTransition', fillTransition); maybe(p, 'mediaTransition', fillTransition);
  return p;
}

export function theme(v: Raw): Theme {
  const t = under<Theme>({ id: uuid(), name: 'Theme', text: {} as TextStyle, textBox: { ...SAFE }, background: BLACK }, v);
  t.text = textStyle(t.text); t.textBox = fillBox(t.textBox); t.background = fillColor(t.background);
  maybeMedia(t, 'media'); maybeLayerMedia(t);
  if (t.elements) t.elements = list(t.elements).map(element);
  return t;
}

const known = (k: Raw, names: string[]) => k && typeof k === 'object' && names.some(n => k[n] !== undefined);
export function playlist(v: Raw): Playlist {
  const p = under<Playlist>({ id: uuid(), name: 'Playlist', items: [] }, v);
  p.items = list(p.items).filter(i => known(i.kind, ['presentation', 'header', 'media', 'placeholder'])).map(i => under({ id: uuid() } as PlaylistItem, i));
  return p;
}
export const itemFor = (presentationID: string): PlaylistItem => ({ id: uuid(), kind: { presentation: { _0: presentationID } } });
export const header = (name: string): PlaylistItem => ({ id: uuid(), kind: { header: { _0: name } } });

export function lowerThird(v: Raw): LowerThird {
  const line = (size: number, weight: number, color: RGBA): Raw => ({ size, weight, color, hAlign: 'leading', shadow: false, lineSpacing: 2 });
  const l = under<Raw>({
    id: uuid(), name: 'Lower third', position: 'left', width: 1180, height: 180, margin: 96, bottom: 90, padding: 40, growsWithText: true,
    bar: { ...MIDNIGHT, a: 0.88 }, accent: REFRESH, corner: 8, accentSide: 'left', accentSize: 10, split: 'firstLine',
    line1: line(54, 800, WHITE), line2: line(34, 500, REFRESH), lineGap: 6, motion: 'slide', duration: 0.55,
  }, v);
  l.line1 = textStyle(l.line1); l.line2 = textStyle(l.line2);
  return l;
}

export const ALL_LAYERS: Layer[] = ['media', 'slide', 'announcements', 'props', 'messages'];
export const screenLook = (v: Raw = {}): ScreenLook => under<ScreenLook>({ layers: [...ALL_LAYERS], songsWordsOnly: false }, v);

/** A look's setting for a screen; a screen it doesn't mention shows every layer. */
export function lookFor(look: Look | undefined, screenID: string): ScreenLook {
  const s = look?.screens ?? [];
  for (let i = 0; i + 1 < s.length; i += 2) if (s[i] === screenID) return s[i + 1] as ScreenLook;
  return screenLook();
}
export function withLookFor(look: Look, screenID: string, value: ScreenLook): Look {
  const s = [...look.screens];
  for (let i = 0; i + 1 < s.length; i += 2) if (s[i] === screenID) { s[i + 1] = value; return { ...look, screens: s }; }
  return { ...look, screens: [...s, screenID, value] };
}

export function stageItem(v: Raw): StageItem {
  const i = under<StageItem>({ id: uuid(), kind: 'clock', box: { x: 100, y: 100, w: 600, h: 140 }, size: 60, color: WHITE, showChords: true, numbers: false }, v);
  i.box = fillBox(i.box);
  return i;
}

export function show(v: Raw): ShowConfig {
  const s = under<ShowConfig>({
    themes: [], playlists: [], screens: [], looks: [], stageLayouts: [], props: [], messages: [], timers: [], macros: [], media: [],
    slideTransition: { kind: 'dissolve', duration: v?.transition ?? 0.4, direction: 'left' },
    mediaTransition: { kind: 'dissolve', duration: 0.6, direction: 'left' }, lowerThirds: [], serviceTimes: [],
  }, v);
  s.themes = list(s.themes).map(theme);
  s.playlists = list(s.playlists).map(playlist);
  s.screens = list(s.screens).map(x => under<ScreenConfig>({ id: uuid(), name: 'Screen', role: 'audience', output: { none: {} }, width: 1920, height: 1080, enabled: true }, x));
  s.looks = list(s.looks).map(x => {
    const l = under<Look>({ id: uuid(), name: 'Look', screens: [] }, x);
    l.screens = Array.isArray(l.screens) ? l.screens.map(e => (typeof e === 'string' ? e : screenLook(e))) : [];
    return l;
  });
  s.stageLayouts = list(s.stageLayouts).map(x => {
    const l = under<StageLayout>({ id: uuid(), name: 'Stage', background: BLACK, items: [] }, x);
    l.items = list(l.items).map(stageItem);
    if (l.extras) l.extras = list(l.extras).map(element);
    return l;
  });
  s.props = list(s.props).map(x => { const p = under<Prop>({ id: uuid(), name: 'Overlay', elements: [] }, x); p.elements = list(p.elements).map(element); return p; });
  s.messages = list(s.messages).map(x => {
    const m = under<Raw>({ id: uuid(), name: 'Message', template: '', style: {}, box: { x: 0, y: 960, w: 1920, h: 120 }, fill: rgba(0, 0, 0, 0.75) }, x);
    m.style = textStyle(m.style);
    return m;
  });
  s.timers = list(s.timers).map(x => under<TimerDef>({ id: uuid(), name: 'Timer', kind: 'countdown', duration: 300, target: isoDate(), allowsOverrun: true, cues: [] }, x));
  s.macros = list(s.macros).map(x => under<Macro>({ id: uuid(), name: 'Macro', color: REFRESH, actions: [], moment: false }, x));
  s.media = list(s.media).map(fillMedia).filter((m): m is MediaRef => !!m);
  maybe(s, 'audioPlaylists', v => list(v).map(x => { const a = under<AudioPlaylist>({ id: uuid(), name: 'Music', tracks: [], shuffle: false, loop: true, crossfade: 3 }, x); a.tracks = list(a.tracks).map(fillMedia).filter((m): m is MediaRef => !!m); return a; }));
  s.lowerThirds = list(s.lowerThirds).map(lowerThird);
  s.serviceTimes = list(s.serviceTimes).map(x => under<ServiceTime>({ id: uuid(), weekday: 1, hour: 10, minute: 30 }, x));
  s.slideTransition = fillTransition(s.slideTransition); s.mediaTransition = fillTransition(s.mediaTransition);
  maybeMedia(s, 'logo');
  return s;
}

// MARK: Reading a presentation

/** Slides in play order: the chosen arrangement, or the groups as written. */
export function ordered(p: Presentation): PlaySlide[] {
  const arr = p.arrangementID ? p.arrangements.find(a => a.id === p.arrangementID) : undefined;
  const groups = arr ? arr.groupIDs.map(id => p.groups.find(g => g.id === id)).filter((g): g is SlideGroup => !!g) : p.groups;
  const out: PlaySlide[] = [];
  groups.forEach((g, groupIndex) => g.slides.forEach((s, slideIndex) => out.push({ index: out.length, groupIndex, slideIndex, group: g, slide: s })));
  return out;
}

/** A slide's own words. Text put on another layer is a note or a title of that layer, not part of the song. */
export const isWords = (e: SlideElement) => e.kind === 'text' && !e.layerID && !e.shows;
export const plainText = (s?: Slide) => (s ? s.elements.filter(isWords).map(e => e.text).join('\n') : '');

/** The part of a slide that one layer shows on one screen; the main layer has everything not sent elsewhere. */
export function partFor(s: Slide, layerID: string, main: string, screenID?: string): Slide {
  const isMain = layerID === main, elements = s.elements.filter(e => (e.layerID ?? main) === layerID && (!screenID || !e.screenIDs?.length || e.screenIDs.includes(screenID)));
  if (isMain) return elements.length === s.elements.length ? s : { ...s, elements };
  const { background: _, media: __, ...rest } = s;
  return { ...rest, elements };
}

/** A theme with only the things it puts on one layer. Those that name no layer go with the words. */
export function themeOn(t: Theme, layerID: string, main: string, screenID?: string): Theme {
  const elements = t.elements?.filter(e => (e.layerID ?? main) === layerID && (!screenID || !e.screenIDs?.length || e.screenIDs.includes(screenID)));
  return elements?.length === t.elements?.length ? t : { ...t, elements };
}

/** The slide as one block of words in the theme's own box, for lower thirds. */
export function flattened(s: Slide): Slide {
  const words = s.elements.filter(e => e.kind === 'text' && e.text.trim()).map(e => e.text).join('\n');
  const { background: _, ...rest } = s;
  return { ...rest, elements: words ? [element({ id: s.id, text: words })] : [] };
}

export function cased(style: TextStyle, s: string): string {
  if (style.uppercase) return s.toUpperCase();
  switch (style.capitalization) {
    case 'lower': return s.toLowerCase();
    case 'title': return s.toLowerCase().replace(/(^|[\s"(\[-])(\p{L})/gu, (_, a, b) => a + b.toUpperCase());
    case 'sentence': return s.split('\n').map(l => l.slice(0, 1).toUpperCase() + l.slice(1).toLowerCase()).join('\n');
    default: return s;
  }
}

/** Line breaks as the style wants them. The pieces may be parts of a line, so what ended the last one matters. */
export function lined<T extends { text: string }>(s: TextStyle, runs: T[]): T[] {
  if (!s.lines) return runs;
  const all = runs.map(r => r.text).join(''), end = all.trimEnd().length; let at = 0, broken = true;
  return runs.map(r => {
    const t = r.text.slice(0, Math.max(0, end - at)); at += r.text.length;
    if (s.lines === 'join' || s.lines === 'replace') return { ...r, text: t.replace(/[ \t]*\n\s*/g, s.lines === 'join' ? ' ' : (s.joiner ?? '  •  ')) };
    let out = '';
    // A blank line stays between words written a letter at a time.
    for (const x of s.lines === 'word' ? t.split(/(\s+)/) : [...new Intl.Segmenter().segment(t)].map(g => g.segment)) {
      if (!x) continue;
      if (/^\s+$/.test(x)) { if (!broken) out += s.lines === 'word' ? '\n' : '\n\n'; broken = true; continue; }
      if (s.lines === 'letter' && !broken) out += '\n';
      out += x; broken = false;
    }
    return { ...r, text: out };
  });
}
/** Where a box ends up that takes the height of its words: it grows away from the side they are lined up to. */
export const tall = (b: Box, v: VAlign, h: number): Box => ({ ...b, h, y: v === 'top' ? b.y : v === 'middle' ? b.y + (b.h - h) / 2 : b.y + b.h - h });

/** The style a text box draws with: its own or the theme's, with its build on top. */
export function styleOf(e: SlideElement, themeText: TextStyle): TextStyle {
  const s = e.style ?? themeText;
  if (!e.build) return s;
  if (e.build.theme) return { ...s, animation: themeText.animation };
  if (e.build.off) return { ...s, animation: undefined };
  if (e.build.own) return { ...s, animation: fillAnimation(e.build.own._0) };
  return s;
}

const fileName = (p: string) => p.split(/[\\/]/).pop() ?? p;
export const mediaName = (m: MediaRef) => m.name || (m.kind === 'color' ? m.path : m.kind === 'camera' || m.kind === 'ndi' ? m.device ?? m.path.replace(/^(camera|ndi):/, '') : fileName(m.path));
/** The library folder a presentation shows in. */
export const folderOf = (p: Presentation) => p.folder || (KINDS.find(k => k.id === p.kind)?.plural ?? 'Other');
const sorted = (v: any): any => (Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().filter(k => v[k] !== undefined).map(k => [k, sorted(v[k])])) : v);
/** JSON with its keys in order, as the Mac app writes it, so a library under version control or sync changes little. */
export const stableJSON = (v: unknown) => JSON.stringify(sorted(v), null, 2);

/** The same file with the same adjustments: firing it again leaves it playing. */
export const showsSame = (a?: MediaRef, b?: MediaRef) => !!a && !!b && a.path === b.path && a.kind === b.kind && stableJSON(a.adjust ?? {}) === stableJSON(b.adjust ?? {});

const EXT: Record<string, MediaKind> = {};
for (const e of ['jpg', 'jpeg', 'png', 'gif', 'bmp', 'webp', 'avif', 'svg']) EXT[e] = 'image';
for (const e of ['mp4', 'm4v', 'mov', 'webm', 'mkv']) EXT[e] = 'video';
for (const e of ['mp3', 'm4a', 'wav', 'aac', 'ogg', 'flac', 'opus']) EXT[e] = 'audio';
export const MEDIA_EXTENSIONS = Object.keys(EXT);
export const kindOfFile = (path: string): MediaKind | undefined => EXT[(/\.([^.\\/]+)$/.exec(path)?.[1] ?? '').toLowerCase()];
/** Paths are kept with forward slashes, which Windows takes and the Mac app's Media folder matching needs. */
/** The first camera or capture card there is, until one is chosen. */
export const anyCamera = (): MediaRef => ({ id: uuid(), path: 'camera:', kind: 'camera', loop: true, muted: true, name: 'Video input' });
export function mediaFromFile(path: string): MediaRef | undefined {
  const kind = kindOfFile(path);
  return kind && { id: uuid(), path: path.replace(/\\/g, '/'), kind, loop: kind === 'video', muted: false };
}

// MARK: Stage display items as text styles

/** The whole text style a stage item draws with, so it can be edited like any other words. */
export function stageStyle(i: StageItem): TextStyle {
  const mid = CENTRED.has(i.kind);
  return textStyle({ font: 'Figtree', lineSpacing: 0, shadow: false, shrinkToFit: true, ...i.more, size: i.size, color: i.color, ...(i.font ? { font: i.font } : {}), weight: i.weight ?? 700, hAlign: i.hAlign ?? (mid ? 'center' : 'leading'), vAlign: i.vAlign ?? (mid ? 'middle' : 'top'), uppercase: !!i.uppercase });
}
const CENTRED = new Set(['clock', 'timer', 'stageMessage', 'videoCountdown', 'screen']);
const OWN = ['size', 'color', 'font', 'weight', 'hAlign', 'vAlign', 'uppercase'];
/** A change to that style, kept in the item's own fields where the original app has one. */
export function withStageStyle(i: StageItem, x: Partial<TextStyle>): StageItem {
  const own = Object.fromEntries(Object.entries(x).filter(([k]) => OWN.includes(k))), more = Object.fromEntries(Object.entries(x).filter(([k]) => !OWN.includes(k)));
  return { ...i, ...own, ...(Object.keys(more).length ? { more: { ...i.more, ...more } } : {}) };
}

const shapeOf = (c: { width: number; height: number }) => (c.width > 0 && c.height > 0 ? c.width / c.height : 16 / 9);
/** The part of its box that a picture of an output takes: as big as fits, in the middle, in the output's own shape. */
export function outputBox(b: Box, c?: { width: number; height: number }): Box {
  if (!c) return b;
  const a = shapeOf(c), w = Math.min(b.w, b.h * a), h = w / a;
  return { x: b.x + (b.w - w) / 2, y: b.y + (b.h - h) / 2, w, h };
}
/** After a side was pulled or a number typed, the other one follows, so the box stays in the output's shape. */
export function keepShape(was: Box, now: Box, c?: { width: number; height: number }): Box {
  if (!c) return now;
  const a = shapeOf(c), dw = Math.abs(now.w - was.w), dh = Math.abs(now.h - was.h);
  return dw < 0.01 && dh < 0.01 ? now : dw >= dh ? { ...now, h: now.w / a } : { ...now, w: now.h * a };
}
const GAP = 16, NAME = 48;
/** Places for all outputs in their own shapes, in rows, as big as they go in the space, each with room for its name below. */
export function packed(outputs: { width: number; height: number }[], W = 1920, H = 900): Box[] {
  const n = outputs.length; if (!n) return [];
  const shapes = outputs.map(shapeOf), ways: number[][] = [];
  // Every way to break the list into rows; with a great many, only rows of equal length.
  if (n <= 12) for (let m = 0; m < 1 << (n - 1); m++) { const rows = [1]; for (let i = 0; i < n - 1; i++) if (m >> i & 1) rows.push(1); else rows[rows.length - 1]++; ways.push(rows); }
  else for (let k = 1; k <= n; k++) ways.push(Array.from({ length: Math.ceil(n / k) }, (_, r) => Math.min(k, n - r * k)));
  let best: Box[] = [], most = -1;
  for (const rows of ways) {
    const room = H - rows.length * (NAME + GAP) - GAP; if (room <= 0) continue;
    let at = 0; const list = rows.map(k => shapes.slice(at, (at += k))), full = list.map(r => (W - GAP * (r.length + 1)) / r.reduce((x, y) => x + y, 0));
    if (full.some(h => h <= 0)) continue;
    // No row higher than its share allows: the rows that are too high give way first, so the pictures come out alike in size.
    let low = 0, high = Math.max(...full); for (let i = 0; i < 40; i++) { const cap = (low + high) / 2; if (full.reduce((x, h) => x + Math.min(h, cap), 0) > room) high = cap; else low = cap; }
    const heights = full.map(h => Math.min(h, low)), area = list.reduce((x, r, k) => x + r.reduce((y, a) => y + Math.sqrt(a) * heights[k], 0), 0); if (area <= most) continue;
    most = area; best = []; let y = GAP + (room - heights.reduce((x, h) => x + h, 0)) / 2;
    list.forEach((r, k) => { const h = heights[k]; let x = (W - r.reduce((t, a) => t + a * h, 0) - GAP * (r.length - 1)) / 2; for (const a of r) { best.push({ x, y, w: a * h, h }); x += a * h + GAP; } y += h + NAME + GAP; });
  }
  return best.map(b => ({ x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.w), h: Math.round(b.h) }));
}
const nameUnder = (b: Box): Box => ({ x: b.x, y: b.y + b.h + 4, w: b.w, h: 40 });
/** Each output shows its own list of things, so a new layout for watching them all starts with every one on it. */
export function multiview(s: ShowConfig): StageLayout {
  const at = packed(s.screens), label = (text: string, box: Box) => element({ text, box, style: textStyle({ size: 34, weight: 600, shadow: false, shrinkToFit: true, vAlign: 'middle' }) });
  return { id: uuid(), name: 'Multiview', folder: 'Multiviews', background: rgba(0.05, 0.055, 0.06), items: [
    ...s.screens.map((c, k) => stageItem({ kind: 'screen', screenID: c.id, box: at[k] })),
    stageItem({ kind: 'clock', box: { x: 12, y: 912, w: 620, h: 156 }, size: 110 }), stageItem({ kind: 'videoCountdown', box: { x: 650, y: 912, w: 620, h: 156 }, size: 110, color: REFRESH }),
    ...(s.timers[0] ? [stageItem({ kind: 'timer', timerID: s.timers[0].id, box: { x: 1288, y: 912, w: 620, h: 156 }, size: 100 })] : []),
  ], extras: s.screens.map((c, k) => label(c.name, nameUnder(at[k]))) };
}
/** Puts the outputs of a layout in rows in their own shapes, over the space they take now, and their names below them. All else stays. */
export function rearranged(l: StageLayout, screens: ScreenConfig[]): StageLayout {
  const on = l.items.flatMap(i => { const c = i.kind === 'screen' ? screens.find(c => c.id === i.screenID) : undefined; return c ? [{ i, c }] : []; }); if (!on.length) return l;
  // Each name is the text nearest below its output.
  const names = new Map<string, string>(); for (const { i, c } of on) { const e = (l.extras ?? []).filter(e => e.kind === 'text' && !names.has(e.id) && e.text.trim() === c.name.trim()).sort((a, b) => Math.hypot(a.box.x - i.box.x, a.box.y - i.box.y - i.box.h) - Math.hypot(b.box.x - i.box.x, b.box.y - i.box.y - i.box.h))[0]; if (e) names.set(e.id, i.id); }
  const all = [...on.map(o => o.i.box), ...(l.extras ?? []).filter(e => names.has(e.id)).map(e => e.box)], x = Math.min(...all.map(b => b.x)), y = Math.min(...all.map(b => b.y)), w = Math.max(...all.map(b => b.x + b.w)) - x, h = Math.max(...all.map(b => b.y + b.h)) - y;
  const spots = packed(on.map(o => o.c), w + 2 * GAP, h + 2 * GAP), at = new Map(on.map((o, k) => [o.i.id, spots[k] && { ...spots[k], x: spots[k].x + x - GAP, y: spots[k].y + y - GAP }])); if (!spots.length) return l;
  return { ...l, items: l.items.map(i => (at.get(i.id) ? { ...i, box: at.get(i.id)! } : i)), ...(l.extras ? { extras: l.extras.map(e => (names.has(e.id) ? { ...e, box: nameUnder(at.get(names.get(e.id)!)!) } : e)) } : {}) };
}

// MARK: Effects that move with a video

const MOVING = ['opacity', 'zoom', 'offsetX', 'offsetY', 'brightness', 'contrast', 'saturation', 'hue', 'blur', 'grayscale', 'sepia', 'invert'] as const;
const STILL: Record<string, number> = { opacity: 1, zoom: 1, contrast: 1, saturation: 1 };
export const moving = (m: MediaRef) => !!m.markers?.some(k => k.look);
/** The settings a video has at a moment: those of the markers on either side, mixed. */
export function adjustAt(m: MediaRef, t: number): Partial<MediaAdjust> {
  const base = m.adjust ?? {}, l = (m.markers ?? []).filter(k => k.look).sort((a, b) => a.at - b.at);
  if (!l.length) return base;
  const i = l.findLastIndex(k => k.at <= t), a = l[Math.max(0, i)], b = l[Math.min(l.length - 1, i + 1)];
  let k = a === b || t <= a.at ? 0 : Math.min(1, (t - a.at) / (b.at - a.at));
  if (b.ease === 'jump') k = 0; else if (b.ease === 'smooth') k = k * k * (3 - 2 * k);
  const out: Record<string, unknown> = { ...base };
  for (const key of MOVING) { const of = (x: Marker) => x.look![key] ?? base[key] ?? STILL[key] ?? 0, v = of(a) + (of(b) - of(a)) * k; if (v !== (base[key] ?? STILL[key] ?? 0)) out[key] = v; }
  return out as Partial<MediaAdjust>;
}
