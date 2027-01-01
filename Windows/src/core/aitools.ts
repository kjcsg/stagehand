// What the AI can do in the app: look things up, change the library, and run the screens when it's allowed to. Each
// model reaches these same tools, whichever way it is connected. Names work wherever an id does.
import * as M from './model.ts';
import { parseLyrics, applyLyrics, lyricsText, reworded } from './lyrics.ts';
import { importText } from './import.ts';
import { messageFields, readLength, type LiveState } from './live.ts';
import { status } from './status.ts';
import { themeFor } from './view.ts';
import { GUIDE } from './guide.ts';

type Any = any;
export interface AIContext {
  lib: { readonly show: M.ShowConfig; readonly presentations: M.Presentation[] }; live(): LiveState; now(): number;
  update(p: M.Presentation): void; editShow(patch: Partial<M.ShowConfig>): void; remove(id: string): void;
  /** Takes back what the AI changed last, if nothing was changed since. */
  undo(): boolean;
  perform(a: M.Action): void; scripture(bible: string | undefined, ref: string): Promise<M.Presentation>; bibles(): { id: string; abbreviation: string; name: string }[];
  /** Asks the person. It throws when they say no. `live` goes by what they chose for running the screens. */
  allow(kind: 'live' | 'delete' | 'send', what: string): Promise<void>;
}
export interface Tool { name: string; description: string; input_schema: { type: 'object'; properties: Record<string, Any>; required?: string[]; additionalProperties: false }; run(c: AIContext, i: Any): Promise<Done> | Done }
/** What the model is told, and what the person sees that it did. Nothing `did` means it only looked. */
export interface Done { text: string; did?: string; /** A JPEG of what it looked at, as base64. */ picture?: string }

const LISTS = { macro: 'macros', timer: 'timers', theme: 'themes', overlay: 'props', message: 'messages', look: 'looks', stage_layout: 'stageLayouts', lower_third: 'lowerThirds' } as const;
type Kind = keyof typeof LISTS;
const KINDS = Object.keys(LISTS) as Kind[], said = (k: string) => k.replace(/_/g, ' ');
const str = (description: string) => ({ type: 'string', description }), num = (description: string) => ({ type: 'number', description }), bool = (description: string) => ({ type: 'boolean', description });
export const tool = (name: string, description: string, properties: Record<string, Any>, required: string[], run: Tool['run']): Tool => ({ name, description, input_schema: { type: 'object', properties, ...(required.length ? { required } : {}), additionalProperties: false }, run });

// MARK: Reading and writing values

const isColor = (v: Any) => !!v && typeof v === 'object' && 'r' in v && 'g' in v && 'b' in v;
const colorOut = (c: M.RGBA) => M.toHex(c) + (c.a < 1 ? Math.round(c.a * 255).toString(16).padStart(2, '0').toUpperCase() : '');
/** Values with colors as #RRGGBB, which every model writes well. */
export const outward = (v: Any): Any => (isColor(v) ? colorOut(v) : Array.isArray(v) ? v.map(outward) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, outward(x)])) : v);
const CHOICES: Record<string, string[]> = { hAlign: ['leading', 'center', 'trailing'], vAlign: ['top', 'middle', 'bottom'], capitalization: ['asTyped', 'lower', 'title', 'sentence'], scaling: ['fill', 'fit', 'stretch'], shape: ['rectangle', 'ellipse', 'line', 'triangle'], fit: ['clip', 'up', 'both', 'box', 'fill', 'fit', 'stretch'], direction: ['left', 'right', 'up', 'down'] };
const kindOf = (v: Any) => (Array.isArray(v) ? 'a list' : v === null ? 'null' : typeof v === 'object' ? 'an object' : `a ${typeof v}`);

/** `patch` laid over what is there: objects are put together, lists and values replaced, null takes a value away. */
export function laidOver(now: Any, patch: Any, added: string[] = [], at = ''): Any {
  const key = at.split('.').pop()!;
  if (typeof patch === 'string' && /^#([0-9a-f]{6}|[0-9a-f]{8})$/i.test(patch) && (isColor(now) || now === undefined && /color|fill|stroke|background|tint|bar|accent|highlight/i.test(key))) return M.hex(patch);
  if (isColor(now)) { if (isColor(patch)) return { ...now, ...patch }; throw new Error(`${at} is a color. Write it as #RRGGBB, or #RRGGBBAA to see through it.`); }
  if (now !== undefined && now !== null && patch !== null && kindOf(now) !== kindOf(patch)) throw new Error(`${at || 'values'} should be ${kindOf(now)}, not ${kindOf(patch)}.`);
  if (typeof patch === 'number' && !Number.isFinite(patch)) throw new Error(`${at} isn't a number.`);
  if (typeof patch === 'string' && CHOICES[key] && !CHOICES[key].includes(patch)) throw new Error(`${at} can be ${CHOICES[key].join(', ')}.`);
  if (Array.isArray(patch)) return patch.map((x, i) => { const was = Array.isArray(now) ? now.find((y: Any) => y?.id && y.id === x?.id) : undefined; return laidOver(was, x, [], `${at}[${i}]`.replace(/^\./, '')); });
  if (!patch || typeof patch !== 'object') return patch;
  const out = { ...(now ?? {}) };
  for (const [k, v] of Object.entries(patch)) {
    if (k === '__proto__' || k === 'constructor') continue;
    if (v === null) { delete out[k]; continue; }
    if (now && !(k in now)) added.push(at ? `${at}.${k}` : k);
    out[k] = laidOver(out[k], v, added, at ? `${at}.${k}` : k);
  }
  return out;
}

const SENDS = ['sendMIDI', 'sendTCP', 'sendUDP', 'sendOSC', 'sendRossTalk', 'http'];
/** Everything inside that would talk to other equipment or a web address. */
function sends(v: Any, out = new Set<string>()): Set<string> {
  if (Array.isArray(v)) v.forEach(x => sends(x, out)); else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) { if (SENDS.includes(k)) out.add(JSON.stringify({ [k]: x })); else sends(x, out); }
  return out;
}
function paths(v: Any, out = new Set<string>()): Set<string> {
  if (Array.isArray(v)) v.forEach(x => paths(x, out)); else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) { if (/path$/i.test(k) && typeof x === 'string') out.add(x); else paths(x, out); }
  return out;
}
/** Nothing new may be sent anywhere without the person's word, and media can only be what the library has. */
async function checked(c: AIContext, before: Any, after: Any, what: string) {
  const had = sends(before), more = [...sends(after)].filter(x => !had.has(x));
  if (more.length) await c.allow('send', `${what}, which will send this when it runs: ${more.slice(0, 4).join('  ')}`);
  const known = paths(before); paths(c.lib.show.media, known); paths(c.lib.show.logo, known);
  const strange = [...paths(after)].find(p => !known.has(p) && !/^(camera|ndi):/.test(p) && !/^#/.test(p));
  if (strange) throw new Error(`${strange} isn't in this library's media. Use list with what "media", and the name it gives.`);
}

/** By id, whole name, start of the name, or a part of it that only one has. */
export function pick<T extends { id: string }>(l: T[], q: unknown, what: string, name = (x: T) => (x as Any).name as string): T {
  const w = String(q ?? '').trim().toLowerCase(), by = (f: (n: string) => boolean) => l.filter(x => f(name(x).trim().toLowerCase()));
  const id = l.find(x => x.id.toLowerCase() === w); if (id) return id;
  for (const hits of w ? [by(n => n === w), by(n => n.startsWith(w)), by(n => n.includes(w))] : []) {
    if (hits.length === 1) return hits[0];
    if (hits.length) throw new Error(`More than one ${what} fits "${q}": ${hits.slice(0, 8).map(x => `${name(x)} (${x.id})`).join(', ')}. Use the id.`);
  }
  throw new Error(`There is no ${what} called "${q}".${l.length ? ` There is: ${l.slice(0, 40).map(name).join(', ')}${l.length > 40 ? '…' : ''}` : ' There are none yet.'}`);
}
const presentationOf = (c: AIContext, q: unknown) => pick(c.lib.presentations, q, 'presentation');
const mediaOf = (c: AIContext, q: unknown) => ({ ...structuredClone(pick(c.lib.show.media, q, 'media item', M.mediaName)), id: M.uuid() });
const isUp = (c: AIContext) => { const l = c.live(); return !!(l.slide || l.announcement || l.media || l.props.length || l.message || Object.values(l.layers).some(x => x.cue || x.media)); };
const cuesOf = (l: LiveState) => [l.slide, l.announcement, ...Object.values(l.layers).map(x => x.cue)];
/** Changing what people are looking at is as good as running the screens. */
const touching = async (c: AIContext, p: M.Presentation, what: string) => { if (cuesOf(c.live()).some(x => x?.presentationID === p.id)) await c.allow('live', `${what} "${p.name}", which is on the screens now`); };

// MARK: Actions

const NAMED: Record<string, [string, (s: M.ShowConfig) => { id: string; name: string }[], object?]> = {
  look: ['setLook', s => s.looks], macro: ['macro', s => s.macros], start_timer: ['startTimer', s => s.timers], stop_timer: ['stopTimer', s => s.timers], reset_timer: ['resetTimer', s => s.timers],
  clear_layer: ['clear', s => M.layersOf(s)], show_overlay: ['toggleProp', s => s.props, { on: true }], hide_overlay: ['toggleProp', s => s.props, { on: false }], play_music: ['playAudioPlaylist', s => M.audioLists(s)],
};
const PLAIN: Record<string, string> = { clear_all: 'clearAll', logo: 'clearToLogo', hide_message: 'hideMessage', hide_stage_message: 'hideStageMessage', pause_media: 'pauseMedia', resume_media: 'resumeMedia', stop_music: 'stopAudio', next_track: 'nextTrack', next_slide: 'next', previous_slide: 'previous', next_item: 'nextItem', previous_item: 'previousItem' };
const DOES = [...Object.keys(NAMED), ...Object.keys(PLAIN), 'show_message', 'stage_message', 'stage_layout', 'play_media', 'wait', 'go_to_group', 'slide', 'other'];
const ACTIONS = {
  type: 'array', description: 'In order.', items: { type: 'object', additionalProperties: false, required: ['do'], properties: {
    do: { type: 'string', enum: DOES, description: 'slide goes live with a slide. other takes an action exactly as read_item showed it, for what the rest can\'t say.' }, name: str('What it is about: the look, macro, timer, layer, overlay, message, music list, media item, stage layout, group, or presentation for slide'),
    words: str('For stage_message'), fields: { type: 'object', additionalProperties: { type: 'string' }, description: 'For show_message: its fields and what goes in them' }, seconds: num('For wait'), slide: num('For slide: its number, from 1'), screen: str('For stage_layout: only on this stage display'), action: { type: 'object', description: 'For other' },
  } },
};
const layerNames: Record<string, string> = { overlays: 'props', background: 'media', slides: 'slide' };
export function toAction(c: AIContext, a: Any): M.Action {
  const s = c.lib.show, n = NAMED[a?.do];
  if (n) return { [n[0]]: { _0: pick(n[1](s), a.do === 'clear_layer' ? layerNames[String(a.name).toLowerCase()] ?? a.name : a.name, said(a.do).replace(/^\w+ (?=timer|layer|overlay|music)/, '')).id, ...n[2] } };
  if (PLAIN[a?.do]) return { [PLAIN[a.do]]: {} };
  switch (a?.do) {
    case 'show_message': { const m = pick(s.messages, a.name, 'message'); return { showMessage: { _0: m.id, _1: { ...Object.fromEntries(messageFields(m.template).map(f => [f.name, f.start])), ...a.fields } } }; }
    case 'stage_message': return { stageMessage: { _0: String(a.words ?? '') } };
    case 'stage_layout': return { setStageLayout: { layout: pick(s.stageLayouts, a.name, 'stage layout').id, ...(a.screen ? { screen: pick(s.screens.filter(x => x.role === 'stage'), a.screen, 'stage display').id } : {}) } };
    case 'play_media': return { playMedia: { _0: mediaOf(c, a.name) } };
    case 'wait': return { wait: { _0: Math.min(3600, Math.max(0, Number(a.seconds) || 0)) } };
    case 'go_to_group': return { triggerGroup: { name: String(a.name ?? '') } };
    case 'slide': { const p = presentationOf(c, a.name), l = M.ordered(p), i = Math.round(a.slide ?? 1) - 1; if (!l[i]) throw new Error(`"${p.name}" has slides 1 to ${l.length}.`); return { triggerSlide: { presentation: p.id, index: i } }; }
    case 'other': { const k = Object.keys(a.action ?? {}); if (k.length !== 1 || typeof a.action[k[0]] !== 'object') throw new Error('An action is one key with an object, as read_item shows them.'); return structuredClone(a.action); }
  }
  throw new Error(`"${a?.do}" isn't something an action can do. It can be: ${DOES.join(', ')}.`);
}
/** An action in the words `toAction` takes. */
export function fromAction(s: M.ShowConfig, a: M.Action): Any {
  const k = Object.keys(a)[0] ?? '', v = a[k] ?? {}, name = (l: { id: string; name: string }[], id: string) => l.find(x => x.id === id)?.name ?? `(gone: ${id})`;
  for (const [d, [key, l, more]] of Object.entries(NAMED)) if (key === k && Object.entries(more ?? {}).every(([x, y]) => v[x] === y)) return { do: d, name: name(l(s), v._0) };
  const p = Object.keys(PLAIN).find(d => PLAIN[d] === k); if (p) return { do: p };
  switch (k) {
    case 'showMessage': return { do: 'show_message', name: name(s.messages, v._0), fields: v._1 ?? {} };
    case 'stageMessage': return { do: 'stage_message', words: v._0 };
    case 'setStageLayout': return { do: 'stage_layout', name: name(s.stageLayouts, v.layout), ...(v.screen ? { screen: name(s.screens, v.screen) } : {}) };
    case 'playMedia': return { do: 'play_media', name: M.mediaName(v._0) };
    case 'wait': return { do: 'wait', seconds: v._0 };
    case 'triggerGroup': return { do: 'go_to_group', name: v.name };
    default: return { do: 'other', action: a };
  }
}
const actionsOf = (c: AIContext, l: Any): M.Action[] => (Array.isArray(l) ? l : []).map(a => toAction(c, a));

// MARK: Slides

const STYLE = { type: 'object', description: 'How its words look, over what they have now: size, color (#RRGGBB), font, weight (100 to 900), italic, hAlign (leading, center, trailing), vAlign (top, middle, bottom), uppercase, shadow, outline, lineHeight, tracking. Leave out what should follow the theme.' };
const BOX = { type: 'object', additionalProperties: false, properties: { x: num(''), y: num(''), w: num(''), h: num('') }, description: 'Where the words go, on a canvas of 1920 by 1080' };
const SLIDE = {
  text: str('Its words, with line breaks. Blank lines stay in one slide'), label: str('A short name shown under it'), notes: str('Notes for the speaker'), background: str('A picture or video in the library, by name. Empty takes it away'), audio: str('Music in the library, by name. Empty takes it away'),
  seconds: num('Goes on by itself after this long. 0 waits for a click'), skip: bool('Passed over by Next'), theme: str('Its own theme, by name. Empty follows the presentation'), style: STYLE, box: BOX, actions: { ...ACTIONS, description: 'What happens when it goes live, in place of what it has' },
};
async function dressed(c: AIContext, p: M.Presentation, s: M.Slide, x: Any): Promise<M.Slide> {
  let r: M.Slide = { ...s };
  if (typeof x.text === 'string' && x.text !== M.plainText(s)) r = reworded(r, x.text);
  if (x.label !== undefined) r.label = String(x.label);
  if (x.notes !== undefined) r.notes = String(x.notes);
  if (x.skip !== undefined) r.enabled = !x.skip;
  if (x.seconds !== undefined) { if (x.seconds > 0) r.autoAdvance = x.seconds; else delete r.autoAdvance; }
  if (x.background !== undefined) { if (x.background) { const m = mediaOf(c, x.background); if (m.kind === 'audio') throw new Error(`${x.background} is music. Use audio for it.`); r.media = m; } else delete r.media; }
  if (x.audio !== undefined) { if (x.audio) { const m = mediaOf(c, x.audio); if (m.kind !== 'audio') throw new Error(`${x.audio} isn't music.`); r.audio = m; } else delete r.audio; }
  if (x.theme !== undefined) { if (x.theme) r.themeID = pick(c.lib.show.themes, x.theme, 'theme').id; else delete r.themeID; }
  if (x.style || x.box) {
    const t = themeFor(c.lib.show, p, r);
    if (!r.elements.some(M.isWords)) throw new Error('That slide has no words to style.');
    r.elements = r.elements.map(e => (M.isWords(e) ? M.element({ ...e, ...(x.style ? { style: M.textStyle(laidOver(e.style ?? t.text, x.style, [], 'style')) } : {}), ...(x.box ? { box: { ...(M.isSafe(e.box) ? t.textBox : e.box), ...x.box } } : {}) }) : e));
  }
  if (x.actions) r.actions = actionsOf(c, x.actions);
  return M.slide(r);
}
/** A slide by its number in the order it plays, or its id. */
function slideIn(p: M.Presentation, q: unknown): M.PlaySlide {
  const l = M.ordered(p), hit = l.find(x => x.slide.id === q) ?? l[Math.round(Number(q)) - 1];
  if (!hit) throw new Error(`"${p.name}" has slides 1 to ${l.length}, and none is "${q}".`);
  return hit;
}
const eachSlide = (p: M.Presentation, f: (s: M.Slide) => M.Slide) => ({ ...p, groups: p.groups.map(g => ({ ...g, slides: g.slides.map(f) })) });

function written(c: AIContext, p: M.Presentation) {
  const s = c.lib.show, arr = p.arrangements.find(a => a.id === p.arrangementID), theme = (id?: string) => s.themes.find(t => t.id === id)?.name;
  return {
    id: p.id, name: p.name, kind: p.kind, folder: M.folderOf(p), theme: theme(p.themeID), key: p.key, ccli: Object.values(p.ccli).some(Boolean) ? p.ccli : undefined, loops: p.loops || undefined, slideshow: p.slideshow?.on ? p.slideshow : undefined,
    groups: p.groups.map(g => ({ name: g.name, id: g.id })), arrangement: arr?.name, arrangements: p.arrangements.map(a => ({ name: a.name, groups: a.groupIDs.map(id => p.groups.find(g => g.id === id)?.name) })),
    slides: M.ordered(p).map(({ index, group, slide: x }) => ({
      slide: index + 1, id: x.id, group: group.name, text: M.plainText(x), label: x.label || undefined, notes: x.notes || undefined, skip: x.enabled ? undefined : true, background: x.media && M.mediaName(x.media), audio: x.audio && M.mediaName(x.audio), seconds: x.autoAdvance, theme: theme(x.themeID),
      actions: x.actions.length ? x.actions.map(a => fromAction(s, a)) : undefined, also: x.elements.filter(e => !M.isWords(e)).map(e => e.name || e.kind).join(', ') || undefined, chords: x.chords ? true : undefined,
    })),
  };
}
export const LONG = 60_000;
export const show = (v: unknown) => { const t = JSON.stringify(v, (_, x) => (x === undefined || x === '' ? undefined : x)); return t.length > LONG ? `${t.slice(0, LONG)}\n(cut short here: ask for less)` : t; };

// MARK: Services

const ITEMS = { type: 'array', description: 'Every item in order. In edit_service this is the whole new list: use id to keep an item as it is.', items: { type: 'object', additionalProperties: false, properties: {
  id: str('An item already in this service, kept as it is'), header: str('A heading'), presentation: str('By name or id'), arrangement: str("One of the presentation's arrangements, by name"), label: str('What to call the presentation in this service'), media: str('A picture, video or music in the library, by name'), placeholder: str("Something still to come, that isn't in the library yet"), color: str('#RRGGBB, for the item in the list'),
} } };
function itemsOf(c: AIContext, l: Any, had: M.PlaylistItem[]): M.PlaylistItem[] {
  return (Array.isArray(l) ? l : []).map((x): M.PlaylistItem => {
    const was = x.id && had.find(i => i.id === x.id), color = x.color && M.hex(x.color);
    if (x.id && !was) throw new Error(`No item in this service has the id ${x.id}.`);
    const more = { ...(color ? { color } : {}), ...(x.label ? { label: String(x.label) } : {}) };
    if (was) return { ...was, ...more };
    if (x.header) return { ...M.header(String(x.header)), ...more };
    if (x.presentation) { const p = presentationOf(c, x.presentation); return { ...M.itemFor(p.id), ...(x.arrangement ? { arrangementID: pick(p.arrangements, x.arrangement, 'arrangement').id } : {}), ...more }; }
    if (x.media) return { id: M.uuid(), kind: { media: { _0: mediaOf(c, x.media) } }, ...more };
    if (x.placeholder) return { id: M.uuid(), kind: { placeholder: { _0: String(x.placeholder) } }, ...more };
    throw new Error('An item needs a header, presentation, media, placeholder, or the id of one that is there.');
  });
}
const itemOut = (c: AIContext, i: M.PlaylistItem) => { const p = c.lib.presentations.find(x => x.id === i.kind.presentation?._0); return { id: i.id, header: i.kind.header?._0, placeholder: i.kind.placeholder?._0, media: i.kind.media && M.mediaName(i.kind.media._0), presentation: p?.name ?? (i.kind.presentation ? '(missing)' : undefined), label: i.label, arrangement: p?.arrangements.find(a => a.id === i.arrangementID)?.name }; };
const dated = (d?: string) => { if (!d) return undefined; const m = /^(\d{4})-(\d\d)-(\d\d)/.exec(d); if (!m) throw new Error('A date is written like 2027-01-03.'); return M.isoDate(new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12)); };
const withFolder = (s: M.ShowConfig, key: 'folders' | 'serviceFolders' | 'themeFolders' | 'stageFolders', f?: string): Partial<M.ShowConfig> => (f && !(s[key] ?? []).includes(f) ? { [key]: [...(s[key] ?? []), f] } : {});

// MARK: Macros, timers, themes and the rest

function fresh(c: AIContext, kind: Kind, name: string, like?: string): Any {
  const s = c.lib.show, id = M.uuid();
  if (like) return { ...structuredClone(pick(s[LISTS[kind]] as Any[], like, said(kind))), id, name };
  // What a new one of its kind starts as, from the same place the library fills in what is missing.
  if (kind === 'theme') return M.theme({ id, name });
  if (kind === 'look') { const now = s.looks.find(l => l.id === s.lookID) ?? s.looks[0]; return { ...structuredClone(now), id, name }; }
  return (M.show({ [LISTS[kind]]: [{ id, name, ...(kind === 'macro' ? { color: M.hex('#8FD0C0') } : {}), ...(kind === 'overlay' ? { elements: [M.element({ text: name })] } : {}), ...(kind === 'stage_layout' ? { items: [] } : {}) }] })[LISTS[kind]] as Any[])[0];
}
const filled = (kind: Kind, v: Any) => (M.show({ [LISTS[kind]]: [v] })[LISTS[kind]] as Any[])[0];
function itemWritten(c: AIContext, kind: Kind, x: Any) {
  const s = c.lib.show, v = outward(x);
  if (kind === 'macro') v.actions = x.actions.map((a: M.Action) => fromAction(s, a));
  if (kind === 'timer' && x.cues) v.cues = x.cues.map((q: Any) => ({ ...q, actions: q.actions.map((a: M.Action) => fromAction(s, a)) }));
  if (kind === 'look') v.screens = Object.fromEntries(s.screens.map(o => { const l = M.lookFor(x, o.id); return [o.name, { layers: l.layers.map(id => M.layersOf(s).find(y => y.id === id)?.name ?? id), theme: s.themes.find(t => t.id === l.themeID)?.name ?? null, stage_layout: s.stageLayouts.find(t => t.id === l.stageLayoutID)?.name ?? null }]; }));
  return v;
}
function valued(c: AIContext, kind: Kind, was: Any, values: Any, added: string[]): Any {
  const s = c.lib.show; let v = { ...(values ?? {}) }; delete v.id; delete v.actions;
  if (kind === 'look' && v.screens) {
    if (Array.isArray(v.screens) || typeof v.screens !== 'object') throw new Error('screens is an object of outputs by name.');
    for (const [n, x] of Object.entries(v.screens as Record<string, Any>)) {
      const o = pick(s.screens, n, 'output'), now = M.lookFor(was, o.id);
      was = M.withLookFor(was, o.id, M.screenLook({ ...now, ...(x.layers ? { layers: x.layers.map((l: string) => pick(M.layersOf(s), layerNames[String(l).toLowerCase()] ?? l, 'layer').id) } : {}), ...(x.theme !== undefined ? { themeID: x.theme ? pick(s.themes, x.theme, 'theme').id : undefined } : {}), ...(x.stage_layout !== undefined ? { stageLayoutID: x.stage_layout ? pick(s.stageLayouts, x.stage_layout, 'stage layout').id : undefined } : {}) }));
    }
    delete v.screens;
  }
  if (kind === 'timer') {
    if (typeof v.duration === 'string') { const n = readLength(v.duration); if (n === undefined) throw new Error('duration is seconds, or a length like 5:00.'); v.duration = n; }
    if (v.kind !== undefined && !['countdown', 'countdownToTime', 'elapsed', 'toNextService'].includes(v.kind)) throw new Error("A timer's kind can be countdown, countdownToTime, elapsed, toNextService.");
    if (typeof v.target === 'string') { const m = /^(\d{1,2}):(\d\d)$/.exec(v.target.trim()); if (m) { const d = new Date(c.now()); d.setHours(Number(m[1]), Number(m[2]), 0, 0); v.target = M.isoDate(d); } else if (!Number.isFinite(Date.parse(v.target))) throw new Error('target is a time of day like 10:30, on a 24 hour clock.'); }
    if (v.colors) v.colors = v.colors.map((x: Any) => { const at = typeof x.at === 'string' ? readLength(x.at) : x.at, color = typeof x.color === 'string' ? M.hex(x.color) : x.color; if (typeof at !== 'number' || !isColor(color)) throw new Error('Each of colors has at, in seconds or like 2:00, and color, like #FF9F0A.'); return { id: x.id ?? M.uuid(), at, color }; });
    if (v.cues) v.cues = v.cues.map((x: Any) => ({ at: Number(x.at) || 0, actions: actionsOf(c, x.actions) }));
  }
  return laidOver(was, v, added);
}
const HOW = `Values by kind. Colors are #RRGGBB or #RRGGBBAA. Places are on a canvas of 1920 by 1080.
macro: color, moment (true or false); what it does goes in actions.
timer: kind (countdown, countdownToTime, elapsed, toNextService), duration (seconds or "5:00"), target ("10:30"), allowsOverrun (keeps counting past zero), colors ([{at: "2:00", color: "#FF9F0A"}, {at: 0, color: "#FF453A"}]).
theme: text (size, color, font, weight, hAlign, vAlign, uppercase, shadow, outline, ...), textBox {x,y,w,h}, textTurn (degrees), background, folder.
overlay: elements, a list; read one first to see how they are written. autoClear in seconds.
message: template with {fields}, fill, style, box.
look: screens, by output name: {"Center": {"layers": ["Slide", "Media"], "theme": "Lyrics", "stage_layout": null}}.
stage_layout: items and extras, lists; read one first. An item has rotation in degrees, and groupName and nextGroup have groupColor (true takes the color of the group). words, on videoCountdown, clock, timer, groupName, nextGroup and playlistItem, is the text around it, with {value} where it goes: "Video Time Left\\n{value}".
An element of a theme or slide may have layerID, the layer it shows on; without it, the layer the words are on.
bySize, on themes, elements, items and messages, holds places for screens of another shape than 16:9, by width divided by height with two decimals: {"1.20": {"box": {x,y,w,h}, "turn": 0, "style": {"size": 90}}}. A 1152 by 960 screen shows x 0 to 1920 and y -260 to 1340.
lower_third: read one first.`;

const removed = (c: AIContext, kind: Kind, id: string): Partial<M.ShowConfig> => ({ [LISTS[kind]]: (c.lib.show[LISTS[kind]] as Any[]).filter(x => x.id !== id) });
const people = (n: number, what: string) => `${n} ${what}${n === 1 ? '' : 's'}`;

export const TOOLS: Tool[] = [
  tool('look_around', 'What the library holds and what is on the screens now: outputs, looks, layers, folders, coming services, and how many of everything. A good first call.', {}, [], c => {
    const s = c.lib.show, live = status(c.lib, c.live(), c.now()), folders = new Map<string, number>(); for (const p of c.lib.presentations) folders.set(M.folderOf(p), (folders.get(M.folderOf(p)) ?? 0) + 1);
    return { text: show({ live: { presentation: live.presentation, slide: live.slideNumber || undefined, of: live.slideCount || undefined, words: live.current, look: s.looks.find(l => l.id === s.lookID)?.name, layers: live.lit, timers: live.timers.filter(t => t.running) }, outputs: s.screens.map(x => ({ name: x.name, shows: x.role === 'stage' ? 'stage display' : 'slides and media' })), looks: s.looks.map(l => l.name), layers: M.layersOf(s).map(l => l.name), folders: Object.fromEntries(folders), services: s.playlists.map(p => ({ name: p.name, date: p.date?.slice(0, 10), folder: p.folder })).slice(-60), count: { ...Object.fromEntries(KINDS.map(k => [LISTS[k], (s[LISTS[k]] as Any[]).length])), media: s.media.length, music: M.audioLists(s).length }, bibles: c.bibles().map(b => b.abbreviation) }) };
  }),
  tool('find_presentations', 'Finds songs, sermons and other presentations by name or by the words on their slides.', { words: str('Leave out for all'), folder: str('Only in this library folder'), limit: num('At most this many, 40 unless said') }, [], (c, i) => {
    const w = String(i.words ?? '').toLowerCase().split(/\s+/).filter(Boolean), all = c.lib.presentations.filter(p => !i.folder || M.folderOf(p).toLowerCase() === String(i.folder).toLowerCase());
    const hits = all.map(p => { const name = p.name.toLowerCase(), inside = w.length ? p.groups.flatMap(g => g.slides).map(M.plainText).join('\n').toLowerCase() : ''; return { p, by: !w.length || w.every(x => name.includes(x)) ? 2 : w.every(x => name.includes(x) || inside.includes(x)) ? 1 : 0 }; }).filter(x => x.by).sort((a, b) => b.by - a.by), n = Math.min(200, Math.max(1, i.limit ?? 40));
    return { text: show({ found: hits.length, presentations: hits.slice(0, n).map(({ p }) => ({ id: p.id, name: p.name, folder: M.folderOf(p), slides: M.ordered(p).length, starts: M.plainText(M.ordered(p)[0]?.slide).split('\n')[0]?.slice(0, 80) })) }) };
  }),
  tool('read_presentation', 'All of one presentation: its slides in order with their words, notes, media and actions, and its groups and arrangements.', { presentation: str('Name or id') }, ['presentation'], (c, i) => ({ text: show(written(c, presentationOf(c, i.presentation))) })),
  tool('read_service', 'One service with its items in order.', { service: str('Name or id') }, ['service'], (c, i) => { const p = pick(c.lib.show.playlists, i.service, 'service'); return { text: show({ id: p.id, name: p.name, date: p.date?.slice(0, 10), folder: p.folder, items: p.items.map(x => itemOut(c, x)) }) }; }),
  tool('list', 'The names of everything of one kind.', { what: { type: 'string', enum: [...KINDS, 'media', 'music', 'service', 'folder', 'slide_label', 'group_color', 'bible'] }, words: str('Only those with this in their name') }, ['what'], (c, i) => {
    const s = c.lib.show, has = (n: string) => !i.words || n.toLowerCase().includes(String(i.words).toLowerCase());
    const l: Any[] = i.what === 'media' ? s.media.map(m => ({ name: M.mediaName(m), kind: m.kind, folder: m.folder, id: m.id })) : i.what === 'music' ? M.audioLists(s).map(m => ({ name: m.name, tracks: m.tracks.map(M.mediaName) })) : i.what === 'service' ? s.playlists.map(p => ({ name: p.name, date: p.date?.slice(0, 10), folder: p.folder, id: p.id, items: p.items.length }))
      : i.what === 'folder' ? [...new Set([...(s.folders ?? []), ...c.lib.presentations.map(M.folderOf)])].map(name => ({ name })) : i.what === 'slide_label' ? outward(s.labels ?? []) : i.what === 'group_color' ? outward(s.sections ?? M.SECTIONS) : i.what === 'bible' ? c.bibles() : (s[LISTS[i.what as Kind]] as Any[] ?? []).map(x => ({ name: x.name, folder: x.folder, id: x.id }));
    const hits = l.filter(x => has(x.name)); return { text: show({ found: hits.length, [i.what]: hits.slice(0, 400) }) };
  }),
  tool('read_item', 'One macro, timer, theme, overlay, message, look, stage layout or lower third in full, as edit_item takes it.', { what: { type: 'string', enum: KINDS }, name: str('Name or id') }, ['what', 'name'], (c, i) => ({ text: show(itemWritten(c, i.what, pick(c.lib.show[LISTS[i.what as Kind]] as Any[], i.name, said(i.what)))) })),
  tool('how_to', 'How to do things in this app by hand, and where they are. Use it before explaining the app to someone.', { about: str('Leave out for the whole guide') }, [], (_, i) => { const parts = GUIDE.split(/\n(?=## )/), w = String(i.about ?? '').toLowerCase().split(/\W+/).filter(x => x.length > 2), hits = parts.filter(p => w.some(x => p.toLowerCase().includes(x))); return { text: (hits.length ? hits : parts).join('\n') }; }),

  tool('new_song', 'Adds a song. A line like [Verse 1] or Chorus starts a group, and a blank line starts a new slide. ChordPro, OpenLyrics and SongSelect text work too, and bring their own title and credits.', { name: str('Title'), lyrics: str('The words, from the person or in the public domain'), author: str(''), publisher: str(''), year: str(''), ccli_number: str(''), key: str('Like G or Bb'), folder: str('Songs unless said'), theme: str('By name'), lines_per_slide: num('Splits longer verses') }, ['name', 'lyrics'], (c, i) => {
    let p = importText(i.lyrics, i.name);
    if (i.lines_per_slide > 0) p = { ...p, groups: p.groups.flatMap(g => { const [h] = parseLyrics(`[${g.name}]\n${g.slides.map(M.plainText).join('\n\n')}`, i.lines_per_slide); return h ? [{ ...g, slides: h.slides }] : [g]; }) };
    if (!p.groups.some(g => g.slides.length)) throw new Error('There were no words in that.');
    p = M.presentation({ ...p, name: i.name, kind: 'song', ccli: { songNumber: i.ccli_number || p.ccli.songNumber, author: i.author || p.ccli.author, publisher: i.publisher || p.ccli.publisher, copyrightYear: i.year || p.ccli.copyrightYear }, ...(i.key ? { key: i.key } : {}), ...(i.folder ? { folder: i.folder } : {}), ...(i.theme ? { themeID: pick(c.lib.show.themes, i.theme, 'theme').id } : {}) });
    const f = withFolder(c.lib.show, 'folders', i.folder); if (Object.keys(f).length) c.editShow(f);
    c.update(p); return { text: show(written(c, p)), did: `Added the song "${p.name}" with ${people(M.ordered(p).length, 'slide')}` };
  }),
  tool('new_presentation', 'Adds a sermon, announcements or anything else that is made of slides.', { name: str('Name'), kind: { type: 'string', enum: M.KINDS.map(k => k.id) }, folder: str('A folder for its kind unless said'), theme: str('By name'), slides: { type: 'array', items: { type: 'object', additionalProperties: false, properties: { group: str('Starts a group with this name; the slides after it join it'), ...SLIDE } } } }, ['name', 'kind', 'slides'], async (c, i) => {
    let p = M.presentation({ name: i.name, kind: i.kind, ...(i.folder ? { folder: i.folder } : {}), ...(i.theme ? { themeID: pick(c.lib.show.themes, i.theme, 'theme').id } : {}) });
    for (const x of i.slides) { if (x.group || !p.groups.length) p.groups.push(M.group({ name: x.group ?? 'Slides', slides: [] })); p.groups.at(-1)!.slides.push(await dressed(c, p, M.textSlide(''), x)); }
    await checked(c, {}, p, `Add "${p.name}"`); p = M.presentation(p);
    const f = withFolder(c.lib.show, 'folders', i.folder); if (Object.keys(f).length) c.editShow(f);
    c.update(p); return { text: show(written(c, p)), did: `Added "${p.name}" with ${people(i.slides.length, 'slide')}` };
  }),
  tool('edit_presentation', 'Changes a presentation as a whole. Leave out what should stay.', { presentation: str('Name or id'), name: str('A new name'), kind: { type: 'string', enum: M.KINDS.map(k => k.id) }, folder: str('Files it here'), theme: str('By name. Empty takes it away'), key: str(''), author: str(''), publisher: str(''), year: str(''), ccli_number: str(''), loops: bool('Starts over after the last slide'), slideshow_seconds: num('Every slide moves on by itself after this long. 0 turns it off'),
    arrangement: { type: 'object', additionalProperties: false, required: ['name'], properties: { name: str('The arrangement to use. "Master" goes back to the order of the groups'), groups: { type: 'array', items: { type: 'string' }, description: 'Group names, or ids, in the order they play. Makes it, or changes the one with that name' } } }, groups: { type: 'array', description: 'Renames or colors groups', items: { type: 'object', additionalProperties: false, required: ['group'], properties: { group: str('Its name now'), name: str(''), color: str('#RRGGBB') } } } }, ['presentation'], async (c, i) => {
    const was = presentationOf(c, i.presentation); await touching(c, was, 'Change'); let p: M.Presentation = { ...presentationOf(c, was.id) };
    if (i.name) p.name = i.name; if (i.kind) p.kind = i.kind; if (i.folder) p.folder = i.folder; if (i.key !== undefined) p.key = i.key || undefined; if (i.loops !== undefined) p.loops = i.loops;
    if (i.theme !== undefined) p.themeID = i.theme ? pick(c.lib.show.themes, i.theme, 'theme').id : undefined;
    if (i.slideshow_seconds !== undefined) p.slideshow = i.slideshow_seconds > 0 ? { on: true, seconds: i.slideshow_seconds } : undefined;
    p.ccli = { songNumber: i.ccli_number ?? p.ccli.songNumber, author: i.author ?? p.ccli.author, publisher: i.publisher ?? p.ccli.publisher, copyrightYear: i.year ?? p.ccli.copyrightYear };
    if (i.arrangement) {
      const { name, groups } = i.arrangement, at = p.arrangements.find(a => a.name.toLowerCase() === name.toLowerCase());
      if (groups) { const a = { id: at?.id ?? M.uuid(), name: at?.name ?? name, groupIDs: groups.map((g: string) => pick(p.groups, g, 'group').id) }; p.arrangements = at ? p.arrangements.map(x => (x.id === a.id ? a : x)) : [...p.arrangements, a]; p.arrangementID = a.id; }
      else if (at) p.arrangementID = at.id; else if (/^master$/i.test(name)) delete p.arrangementID; else pick(p.arrangements, name, 'arrangement');
    }
    for (const g of i.groups ?? []) { const x = pick(p.groups, g.group, 'group'), color = g.color ? M.hex(g.color) : undefined; p.groups = p.groups.map(y => (y.id === x.id ? { ...y, ...(g.name ? { name: g.name } : {}), ...(color ? { color } : {}) } : y)); }
    const f = withFolder(c.lib.show, 'folders', i.folder); if (Object.keys(f).length) c.editShow(f);
    p = M.presentation(p); c.update(p); return { text: show({ ...written(c, p), slides: undefined }), did: `Changed "${p.name}"` };
  }),
  tool('edit_slides', 'Changes slides that are there: words, notes, media, look and actions. Leave out what should stay. Slides are numbered from 1 in the order they play; ids stay right when others move.', { presentation: str('Name or id'), slides: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['slide'], properties: { slide: { type: ['number', 'string'], description: 'Number or id' }, ...SLIDE } } } }, ['presentation', 'slides'], async (c, i) => {
    const p = presentationOf(c, i.presentation), now = new Map<string, M.Slide>();
    for (const x of i.slides) { const s = slideIn(p, x.slide).slide; now.set(s.id, await dressed(c, p, now.get(s.id) ?? s, x)); }
    const next = eachSlide(p, s => now.get(s.id) ?? s); await checked(c, p, next, `Change "${p.name}"`); await touching(c, p, 'Change slides in');
    // Asking takes time, and the person may have worked on it meanwhile.
    const latest = presentationOf(c, p.id); if (latest !== p) throw new Error('It was changed by someone else just now. Read it again first.');
    c.update(next); return { text: show({ changed: now.size, slides: written(c, next).slides.filter(s => now.has(s.id)) }), did: `Changed ${people(now.size, 'slide')} in "${p.name}"` };
  }),
  tool('add_slides', 'Puts new slides into a presentation.', { presentation: str('Name or id'), after: { type: ['number', 'string'], description: 'Goes after this slide, by number or id. 0 is the start, and leaving it out is the end' }, group: str('Puts them in a new group with this name instead of the group they land in'), slides: { type: 'array', items: { type: 'object', additionalProperties: false, properties: SLIDE } } }, ['presentation', 'slides'], async (c, i) => {
    const p = presentationOf(c, i.presentation), made: M.Slide[] = []; for (const x of i.slides) made.push(await dressed(c, p, M.textSlide(''), x));
    const l = M.ordered(p), first = i.after === 0 || i.after === '0', at = i.after === undefined ? undefined : first ? l[0] : slideIn(p, i.after), g = at ? at.group : l.at(-1)?.group ?? p.groups.at(-1); let groups = p.groups, arrangements = p.arrangements;
    if (i.group || !g) { const n = M.group({ name: i.group ?? 'Slides', slides: made }); if (!at) groups = [...groups, n]; else {
      const tails = new Map<string, string[]>(); let tail: string | undefined;
      const cut = first ? 0 : at.group.slides.findIndex(s => s.id === at.slide.id) + 1, before = at.group.slides.slice(0, cut), after = at.group.slides.slice(cut);
      groups = groups.flatMap(x => (x.id !== at.group.id ? [x] : [...(before.length ? [{ ...x, slides: before }] : []), n, ...(after.length ? [before.length ? { ...M.group({ name: x.name, slides: after }), color: x.color, id: (tail = M.uuid()) } : { ...x, slides: after }] : [])]));
      // Arrangements play what they did, with the new slides in the same place.
      tails.set(at.group.id, [...(before.length ? [at.group.id] : []), n.id, ...(tail ? [tail] : after.length ? [at.group.id] : [])]);
      arrangements = arrangements.map(a => ({ ...a, groupIDs: a.groupIDs.flatMap(x => tails.get(x) ?? [x]) })); } if (!at) arrangements = arrangements.map(a => (a.id === p.arrangementID ? { ...a, groupIDs: [...a.groupIDs, n.id] } : a)); }
    else groups = groups.map(x => { if (x.id !== g.id) return x; const n = [...x.slides]; n.splice(!at ? n.length : first ? 0 : n.findIndex(s => s.id === at.slide.id) + 1, 0, ...made); return { ...x, slides: n }; });
    const next = M.presentation({ ...p, groups, arrangements }); await checked(c, p, next, `Add slides to "${p.name}"`); await touching(c, p, 'Add slides to'); if (presentationOf(c, p.id) !== p) throw new Error('It was changed by someone else just now. Read it again first.');
    c.update(next); return { text: show(written(c, next)), did: `Added ${people(made.length, 'slide')} to "${p.name}"` };
  }),
  tool('remove_slides', 'Takes slides out of a presentation, or moves them.', { presentation: str('Name or id'), slides: { type: 'array', items: { type: ['number', 'string'] }, description: 'Numbers or ids' }, move_after: { type: ['number', 'string'], description: 'Moves them after this slide instead of taking them out. 0 is the start' } }, ['presentation', 'slides'], async (c, i) => {
    const p = presentationOf(c, i.presentation), out = i.slides.map((x: unknown) => slideIn(p, x).slide) as M.Slide[], ids = new Set(out.map(s => s.id)); await touching(c, p, i.move_after === undefined ? 'Take slides out of' : 'Move slides in');
    let next = { ...p, groups: p.groups.map(g => ({ ...g, slides: g.slides.filter(s => !ids.has(s.id)) })) };
    if (i.move_after !== undefined) { const first = Number(i.move_after) === 0, to = first ? M.ordered(p)[0] : slideIn(p, i.move_after); if (!first && ids.has(to.slide.id)) throw new Error("A slide can't go after itself.");
      next = { ...next, groups: next.groups.map(g => { if (g.id !== to.group.id) return g; const l = [...g.slides]; l.splice(first ? 0 : l.findIndex(s => s.id === to.slide.id) + 1, 0, ...out); return { ...g, slides: l }; }) }; }
    next.groups = next.groups.filter(g => g.slides.length || !p.groups.find(x => x.id === g.id)!.slides.length); const left = new Set(next.groups.map(g => g.id)); next.arrangements = next.arrangements.map(a => ({ ...a, groupIDs: a.groupIDs.filter(x => left.has(x)) }));
    if (presentationOf(c, p.id) !== p) throw new Error('It was changed by someone else just now. Read it again first.');
    c.update(next); return { text: show(written(c, next)), did: `${i.move_after === undefined ? 'Took' : 'Moved'} ${people(ids.size, 'slide')} ${i.move_after === undefined ? 'out of' : 'in'} "${p.name}"` };
  }),
  tool('set_lyrics', "Rewrites a song's words all at once, written like new_song. Slides whose words don't change keep everything they have. Read it first.", { presentation: str('Name or id'), lyrics: str('') }, ['presentation', 'lyrics'], async (c, i) => { const p = presentationOf(c, i.presentation); await touching(c, p, 'Rewrite'); if (!parseLyrics(i.lyrics).length) throw new Error('There were no words in that.'); const now = presentationOf(c, p.id), next = applyLyrics(now, i.lyrics); c.update(next); return { text: lyricsText(next), did: `Rewrote the words of "${p.name}"` }; }),
  tool('new_service', 'Adds a service: the order of songs, sermon and everything else for one day.', { name: str('Like Sunday, January 3'), date: str('Like 2027-01-03'), folder: str(''), items: ITEMS }, ['name', 'items'], (c, i) => {
    const l = M.playlist({ name: i.name, ...(i.date ? { date: dated(i.date) } : {}), ...(i.folder ? { folder: i.folder } : {}), items: itemsOf(c, i.items, []) }), s = c.lib.show;
    c.editShow({ playlists: [...s.playlists, l], ...withFolder(s, 'serviceFolders', i.folder) }); return { text: show({ id: l.id, items: l.items.map(x => itemOut(c, x)) }), did: `Added the service "${l.name}" with ${people(l.items.length, 'item')}` };
  }),
  tool('edit_service', 'Changes a service. Items are the whole new list, so read it first and give the id of each one that stays.', { service: str('Name or id'), name: str(''), date: str('Like 2027-01-03'), folder: str(''), items: ITEMS }, ['service'], async (c, i) => {
    const was = pick(c.lib.show.playlists, i.service, 'service'); if (i.items && cuesOf(c.live()).some(x => x?.playlistID === was.id)) await c.allow('live', `Change the service "${was.name}", which is on the screens now`);
    const now = pick(c.lib.show.playlists, was.id, 'service'), next = { ...now, ...(i.name ? { name: i.name } : {}), ...(i.date ? { date: dated(i.date) } : {}), ...(i.folder !== undefined ? { folder: i.folder || undefined } : {}), ...(i.items ? { items: itemsOf(c, i.items, now.items) } : {}) }, s = c.lib.show;
    c.editShow({ playlists: s.playlists.map(x => (x.id === was.id ? next : x)), ...withFolder(s, 'serviceFolders', i.folder) }); return { text: show({ id: next.id, name: next.name, items: next.items.map(x => itemOut(c, x)) }), did: `Changed the service "${next.name}"` };
  }),
  tool('add_scripture', 'Makes slides of a Bible passage from a Bible on this computer. The words always come from there, never from memory.', { reference: str('Like John 3:16-18'), bible: str("Its short name, like KJV. The one last used unless said") }, ['reference'], async (c, i) => { const b = i.bible ? c.bibles().find(x => [x.id, x.abbreviation, x.name].some(n => n.toLowerCase() === String(i.bible).toLowerCase())) : undefined; if (i.bible && !b) throw new Error(`${i.bible} isn't on this computer. There is: ${c.bibles().map(x => x.abbreviation).join(', ')}. More are in Settings, Bibles.`); const p = await c.scripture(b?.id, i.reference); c.update(p); return { text: show(written(c, p)), did: `Added ${p.name}` }; }),

  tool('make_item', `Makes a macro, timer, theme, overlay, message, look, stage layout or lower third. \`like\` starts from a copy of one that is there, which is the best way for anything designed.\n${HOW}`, { what: { type: 'string', enum: KINDS }, name: str(''), like: str('Copies this one first'), values: { type: 'object', description: 'What to set' }, actions: { ...ACTIONS, description: 'For a macro: what it does, in order' } }, ['what', 'name'], async (c, i) => {
    const kind = i.what as Kind; let v = valued(c, kind, fresh(c, kind, i.name, i.like), { ...i.values, name: i.name }, []); if (i.actions) { if (kind !== 'macro') throw new Error('Only a macro has actions.'); v.actions = actionsOf(c, i.actions); }
    v = filled(kind, v); await checked(c, {}, v, `Make the ${said(kind)} "${v.name}"`); const s = c.lib.show;
    c.editShow({ [LISTS[kind]]: [...(s[LISTS[kind]] as Any[]), v], ...(kind === 'theme' ? withFolder(s, 'themeFolders', v.folder) : kind === 'stage_layout' ? withFolder(s, 'stageFolders', v.folder) : {}) }); return { text: show(itemWritten(c, kind, v)), did: `Made the ${said(kind)} "${v.name}"` };
  }),
  tool('edit_item', `Changes one of those. Only what is in values changes, null takes a value away, and a list replaces the whole list, so read_item first.\n${HOW}`, { what: { type: 'string', enum: KINDS }, name: str('Name or id'), values: { type: 'object', description: 'What to change' }, actions: { ...ACTIONS, description: 'For a macro: everything it does, in place of what it has' } }, ['what', 'name'], async (c, i) => {
    const kind = i.what as Kind, was = pick(c.lib.show[LISTS[kind]] as Any[], i.name, said(kind)), added: string[] = []; let v = valued(c, kind, was, i.values, added);
    if (i.actions) { if (kind !== 'macro') throw new Error('Only a macro has actions.'); v = { ...v, actions: actionsOf(c, i.actions) }; }
    v = filled(kind, v); await checked(c, was, v, `Change the ${said(kind)} "${was.name}"`);
    if (kind !== 'macro' && isUp(c)) await c.allow('live', `Change the ${said(kind)} "${was.name}" while something is on the screens`);
    if (pick(c.lib.show[LISTS[kind]] as Any[], was.id, said(kind)) !== was) throw new Error('It was changed by someone else just now. Read it again first.');
    c.editShow({ [LISTS[kind]]: (c.lib.show[LISTS[kind]] as Any[]).map(x => (x.id === was.id ? v : x)) }); return { text: show({ ...itemWritten(c, kind, v), ...(added.length ? { note: `These weren't set before, so check that the names are right: ${added.join(', ')}` } : {}) }), did: `Changed the ${said(kind)} "${v.name}"` };
  }),
  tool('delete', 'Deletes something. The person is asked first, and undo brings it back.', { what: { type: 'string', enum: ['presentation', 'service', ...KINDS] }, names: { type: 'array', items: { type: 'string' }, description: 'Names or ids' } }, ['what', 'names'], async (c, i) => {
    const s = () => c.lib.show, list = () => (i.what === 'presentation' ? c.lib.presentations : i.what === 'service' ? s().playlists : s()[LISTS[i.what as Kind]]) as { id: string; name: string }[], hits = [...new Set(i.names.map((n: string) => pick(list(), n, said(i.what))))] as { id: string; name: string }[];
    if (!hits.length) throw new Error('Say what to delete.'); if (i.what === 'look' && (hits.some(x => x.id === s().lookID) || hits.length >= s().looks.length)) throw new Error("The look in use can't be deleted.");
    if (i.what === 'presentation' && hits.some(x => cuesOf(c.live()).some(q => q?.presentationID === x.id))) throw new Error("It's on the screens now.");
    const names = hits.map(x => `"${x.name}"`).join(', '); await c.allow('delete', `Delete ${hits.length > 1 ? `${hits.length} ${said(i.what)}s: ` : `the ${said(i.what)} `}${names}`);
    for (const x of hits) if (i.what === 'presentation') c.remove(x.id); else if (i.what === 'service') c.editShow({ playlists: s().playlists.filter(p => p.id !== x.id) }); else c.editShow(removed(c, i.what, x.id));
    return { text: `Deleted ${names}.`, did: `Deleted ${names}` };
  }),
  tool('undo', 'Takes back everything you changed in the latest answer that changed something, this one included. It says so when the person has changed something since, and then nothing happens.', {}, [], c => { if (!c.undo()) throw new Error('Nothing you changed is the latest change any more, so nothing was undone. The person can use Undo.'); return { text: 'Taken back.', did: 'Took its last change back' }; }),
  tool('run', 'Does something on the screens now: goes to a slide, switches the look, runs a macro, starts a timer, clears. Only when the person asks for it to happen now. They may be asked first.', { actions: ACTIONS }, ['actions'], async (c, i) => {
    const l = actionsOf(c, i.actions); if (!l.length) throw new Error('Say what to do.'); const words = i.actions.map((a: Any) => [said(a.do), a.name && `"${a.name}"`, a.do === 'slide' ? a.slide ?? 1 : '', a.words && `"${a.words}"`].filter(Boolean).join(' ')).join(', then ');
    const out = [...sends(l)]; if (out.length) await c.allow('send', `Send this now: ${out.join('  ')}`); await c.allow('live', `On the screens now: ${words}`);
    for (const a of l) { if (a.wait) await new Promise(r => setTimeout(r, Math.min(30, a.wait._0) * 1000)); else c.perform(a); }
    const n = status(c.lib, c.live(), c.now()); return { text: show({ now: n.presentation, slide: n.slideNumber || undefined, words: n.current, layers: n.lit }), did: `On the screens: ${words}` };
  }),
];

// MARK: Running one

/** Whether what a model sent fits the tool. Models outside of strict modes get this wrong now and then, and are told how. */
export function misfit(schema: Any, v: Any, at = ''): string | undefined {
  const types = [schema.type].flat().filter(Boolean), is = Array.isArray(v) ? 'array' : v === null ? 'null' : typeof v;
  if (types.length && !types.includes(is)) return `${at || 'The input'} should be ${types.join(' or ')}, not ${is}.`;
  if (schema.enum && !schema.enum.includes(v)) return `${at} can be: ${schema.enum.join(', ')}.`;
  if (is === 'array' && schema.items) for (const [i, x] of v.entries()) { const m = misfit(schema.items, x, `${at}[${i}]`); if (m) return m; }
  if (is === 'object') {
    for (const k of schema.required ?? []) if (v[k] === undefined) return `${at ? `${at}.` : ''}${k} is missing.`;
    for (const [k, x] of Object.entries(v)) { const p = schema.properties?.[k] ?? (typeof schema.additionalProperties === 'object' ? schema.additionalProperties : undefined), n = at ? `${at}.${k}` : k; if (p) { const m = misfit(p, x, n); if (m) return m; } else if (schema.additionalProperties === false) return `There is no ${n}. There is: ${Object.keys(schema.properties ?? {}).join(', ')}.`; }
  }
  return undefined;
}
export async function runTool(c: AIContext, name: string, input: unknown, tools = TOOLS): Promise<Done & { failed?: boolean }> {
  const t = tools.find(x => x.name === name), i = input ?? {};
  if (!t) return { text: `There is no tool called ${name}.`, failed: true };
  try { const bad = misfit(t.input_schema, i); if (bad) throw new Error(bad); return await t.run(c, i); } catch (e) { return { text: (e as Error).message, failed: true }; }
}
