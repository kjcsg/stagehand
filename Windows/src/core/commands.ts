// Words that run the app, from the remote, other programs and controllers: "next", "slide 3", "look Worship".
//
//   next | previous | next item | previous item | go to <group or command>
//   clear [all|slide|media|music|overlays|messages|announcements|stage or a layer's name] | logo
//   look <name> | macro <name> | overlay <name> [on|off] | message <name> [key=value;key=value] | hide message
//   stage <words> | stage layout <name> [on <output>] | hide stage
//   timer start|stop|reset|restart <name> | group <name> | slide <n> | item <n> [slide <n>]
//   playlist <name> item <n> [slide <n>] | presentation <name> [<n>]
//   media <name> | camera <name> | ndi <name> | music <name>|next|stop | pause | play
//
// Capitals don't matter. A name is matched whole first, then by how it starts; an id works too.
import * as M from './model.ts';
import { messageFields, type LiveState } from './live.ts';

type Lib = { show: M.ShowConfig; presentations: M.Presentation[] };

export function named<T>(items: T[], query: string, name: (t: T) => string, id?: (t: T) => string): T | undefined {
  const q = query.trim().toLowerCase();
  if (!q) return undefined;
  return items.find(x => id?.(x).toLowerCase() === q) ?? items.find(x => name(x).trim().toLowerCase() === q) ?? items.find(x => name(x).toLowerCase().startsWith(q));
}
const byName = <T extends { id: string; name: string }>(l: T[], q: string) => named(l, q, x => x.name, x => x.id);

export function parseCommand(text: string, lib: Lib, live: LiveState): M.Action[] {
  const line = text.trim(), show = lib.show, head = line.split(/\s+/)[0].toLowerCase(), rest = line.slice(head.length).trim(), lower = rest.toLowerCase(), words = lower.split(/\s+/).filter(Boolean);
  const to = <T extends { id: string }>(x: T | undefined, f: (id: string) => M.Action) => (x ? [f(x.id)] : []), whole = (s?: string) => (/^\d+$/.test(s ?? '') && Number(s) > 0 ? Number(s) : undefined);
  switch (head) {
    case 'go': case 'next':
      if (head === 'go' && lower.startsWith('to ')) { const t = rest.slice(3).trim().replace(/^the /i, ''), inner = parseCommand(t, lib, live); return inner.length || !t ? inner : [{ triggerGroup: { name: t } }]; }
      return !lower || lower === 'slide' ? [{ next: {} }] : lower === 'item' || lower === 'song' ? [{ nextItem: {} }] : lower === 'track' ? [{ nextTrack: {} }] : [];
    case 'prev': case 'previous': case 'back': return !lower || lower === 'slide' ? [{ previous: {} }] : lower === 'item' || lower === 'song' ? [{ previousItem: {} }] : [];
    case 'clear': {
      if (!lower || lower === 'all' || lower === 'everything') return [{ clearAll: {} }];
      if (lower === 'logo' || lower === 'to logo') return [{ clearToLogo: {} }];
      if (lower === 'stage' || lower === 'stage message') return [{ hideStageMessage: {} }];
      if (lower === 'audio' || lower === 'music') return [{ stopAudio: {} }];
      const usual: Record<string, string> = { slide: 'slide', slides: 'slide', text: 'slide', words: 'slide', lyrics: 'slide', media: 'media', video: 'media', background: 'media', props: 'props', prop: 'props', overlays: 'props', overlay: 'props', messages: 'messages', message: 'messages', announcements: 'announcements', announcement: 'announcements' };
      const layer = byName(M.layersOf(show), rest)?.id ?? usual[lower];
      return layer ? [{ clear: { _0: layer } }] : [];
    }
    case 'logo': return rest ? [] : [{ clearToLogo: {} }];
    case 'look': case 'mode': return to(byName(show.looks, rest), _0 => ({ setLook: { _0 } }));
    case 'macro': return to(byName(show.macros, rest), _0 => ({ macro: { _0 } }));
    case 'prop': case 'overlay': {
      // "overlay Bug off" says which way, unless an overlay has that whole name.
      const m = /^(.*\S)\s+(on|off|show|hide)$/i.exec(rest), whole = byName(show.props, rest);
      return m && !whole ? to(byName(show.props, m[1]), _0 => ({ toggleProp: { _0, on: /on|show/i.test(m[2]) } })) : to(whole, _0 => ({ toggleProp: { _0 } }));
    }
    case 'message': return lower === 'hide' || lower === 'clear' ? [{ hideMessage: {} }] : showMessage(rest, show);
    case 'hide': return lower === 'message' || lower === 'messages' ? [{ hideMessage: {} }] : lower === 'stage' || lower === 'stage message' ? [{ hideStageMessage: {} }] : [];
    case 'stage': {
      if (words[0] !== 'layout') return rest ? [{ stageMessage: { _0: rest } }] : [{ hideStageMessage: {} }];
      const name = rest.slice(6).trim(), at = name.toLowerCase().lastIndexOf(' on '), screen = at > 0 ? show.screens.find(s => s.name.toLowerCase() === name.slice(at + 4).trim().toLowerCase()) : undefined;
      return to(byName(show.stageLayouts, screen ? name.slice(0, at) : name), layout => ({ setStageLayout: { layout, ...(screen ? { screen: screen.id } : {}) } }));
    }
    case 'timer': {
      const verb = words[0] ?? '', name = rest.slice(verb.length).trim(), t = name ? byName(show.timers, name) : show.timers.length === 1 ? show.timers[0] : undefined;
      const act: Record<string, string[]> = { start: ['startTimer'], stop: ['stopTimer'], pause: ['stopTimer'], reset: ['resetTimer'], restart: ['resetTimer', 'startTimer'] };
      return t ? (act[verb] ?? []).map(k => ({ [k]: { _0: t.id } })) : [];
    }
    case 'group': return rest ? [{ triggerGroup: { name: rest } }] : [];
    case 'slide': {
      const n = words.length === 1 ? whole(words[0]) : undefined, id = live.slide?.presentationID ?? live.focus?.presentationID, p = lib.presentations.find(x => x.id === id);
      return n && p && n <= M.ordered(p).length ? [{ triggerSlide: { presentation: p.id, index: n - 1 } }] : [];
    }
    case 'item': {
      const m = /^(\d+)(?:\s+(?:slide\s+)?(\d+))?$/.exec(lower), pl = show.playlists.find(x => x.id === (live.slide?.playlistID ?? live.focus?.playlistID)) ?? latest(show);
      return m ? item(pl, Number(m[1]), Number(m[2] ?? 1)) : [];
    }
    case 'playlist': case 'service': { const m = /^(.+?)\s+item\s+(\d+)(?:\s+slide\s+(\d+))?$/i.exec(rest); return m ? item(byName(show.playlists, m[1]), Number(m[2]), Number(m[3] ?? 1)) : []; }
    case 'presentation': case 'song': {
      const cut = /^(.*\S)\s+(\d+)$/.exec(rest), exact = (q: string) => lib.presentations.find(p => p.name.toLowerCase() === q.toLowerCase());
      // "Psalm 23" is a name before it is slide 23 of Psalm.
      const hit = exact(rest) ? [exact(rest), 1] : cut && exact(cut[1]) ? [exact(cut[1]), Number(cut[2])] : byName(lib.presentations, rest) ? [byName(lib.presentations, rest), 1] : cut ? [byName(lib.presentations, cut[1]), Number(cut[2])] : [];
      const p = hit[0] as M.Presentation | undefined, n = hit[1] as number;
      return p && n >= 1 && n <= Math.max(1, M.ordered(p).length) ? [{ triggerSlide: { presentation: p.id, index: n - 1 } }] : [];
    }
    case 'media': { const m = named(show.media, rest, M.mediaName, x => x.id); return m ? [{ playMedia: { _0: m } }] : []; }
    case 'camera': case 'input': case 'ndi': {
      const l = show.media.filter(m => m.kind === (head === 'ndi' ? 'ndi' : 'camera')), m = rest ? named(l, rest, M.mediaName, x => x.id) : l[0];
      return m ? [{ playMedia: { _0: m } }] : [];
    }
    case 'music': case 'audio': return lower === 'next' || lower === 'skip' ? [{ nextTrack: {} }] : ['stop', 'off', 'fade', 'fade out'].includes(lower) ? [{ stopAudio: {} }] : to(byName((show.audioPlaylists as M.AudioPlaylist[]) ?? [], rest), _0 => ({ playAudioPlaylist: { _0 } }));
    case 'pause': return !rest || lower === 'media' ? [{ pauseMedia: {} }] : [];
    case 'play': case 'resume': return !rest || lower === 'media' ? [{ resumeMedia: {} }] : [];
    default: return [];
  }
}
/** The service that is next, else the last one made. */
const latest = (show: M.ShowConfig) => { const now = M.isoDate(new Date(Date.now() - 12 * 3600_000)), l = show.playlists.filter(p => p.date).sort((a, b) => a.date!.localeCompare(b.date!)); return l.find(p => p.date! >= now) ?? l.at(-1) ?? show.playlists.at(-1); };
const item = (pl: M.Playlist | undefined, n: number, slide: number): M.Action[] => (pl && n >= 1 && n <= pl.items.length && slide >= 1 ? [{ triggerPlaylistItem: { playlist: pl.id, item: n - 1, slide: slide - 1 } }] : []);

function showMessage(rest: string, show: M.ShowConfig): M.Action[] {
  const lower = rest.toLowerCase(), eq = rest.indexOf('=');
  let def = show.messages.filter(m => m.name && (lower === m.name.toLowerCase() || lower.startsWith(m.name.toLowerCase() + ' '))).sort((a, b) => b.name.length - a.name.length)[0] as M.MessageDef | undefined, args = def ? rest.slice(def.name.length).trim() : '';
  if (!def && eq > 0) { const cut = Math.max(0, rest.slice(0, eq).lastIndexOf(' ')); def = byName(show.messages, rest.slice(0, cut)); args = rest.slice(cut).trim(); }
  def ??= byName(show.messages, rest);
  if (!def) return [];
  const fields = messageFields(def.template), values = Object.fromEntries(fields.map(f => [f.name, f.start]));
  if (args.includes('=')) for (const pair of args.split(/[;|&]/)) { const [k, ...v] = pair.split('='); if (v.length && k.trim()) values[fields.find(f => f.name.toLowerCase() === k.trim().toLowerCase())?.name ?? k.trim()] = v.join('=').trim(); }
  else if (args && fields[0]) values[fields[0].name] = args;
  return [{ showMessage: { _0: def.id, _1: values } }];
}

/** Puts a camera or another computer's picture on a screen. Only someone at this computer may, or a control set up here. */
export const showsInput = (a: M.Action) => ['camera', 'ndi', 'window'].includes((a.playMedia ?? a.canvasMedia)?._0?.kind ?? a.canvasMedia?.media?.kind ?? '');

// MARK: Controls set up by the operator

/** One key: {"midiNote": {"channel": 1, "note": 60}}, {"text": {"_0": "go"}}. No channel is any channel. */
export type Trigger = Record<string, any>;
export interface Mapping { id: string; trigger: Trigger; action: M.Action; enabled: boolean }

export function matches(set: Trigger, got: Trigger): boolean {
  const k = Object.keys(set)[0], a = set[k], b = got[k];
  if (!a || !b) return false;
  const channel = a.channel == null || a.channel === b.channel, text = (v: any) => String(v._0 ?? '').trim().toLowerCase();
  switch (k) {
    case 'midiNote': return channel && a.note === b.note;
    case 'midiCC': return channel && a.cc === b.cc && (a.value == null ? (b.value ?? 1) > 0 : a.value === b.value);
    case 'midiProgram': return channel && a.program === b.program;
    case 'rossGPI': return a._0 === b._0;
    case 'rossCC': return a.bank === b.bank && a.number === b.number;
    case 'text': return !!text(a) && text(a) === text(b);
    case 'osc': return a._0 === b._0;
    default: return false;
  }
}
export const mappingsOf = (s: M.ShowConfig) => (Array.isArray(s.mappings) ? s.mappings : []) as Mapping[];
export function triggerName(t: Trigger): string {
  const k = Object.keys(t)[0], v = t[k] ?? {}, ch = v.channel == null ? '' : `, channel ${v.channel}`;
  return { midiNote: `MIDI note ${v.note}${ch}`, midiCC: `MIDI control ${v.cc}${v.value == null ? '' : ` at ${v.value}`}${ch}`, midiProgram: `MIDI program ${v.program}${ch}`, rossGPI: `RossTalk GPI ${v._0}`, rossCC: `RossTalk CC ${v.bank}:${v.number}`, text: `“${v._0}”`, osc: `OSC ${v._0}` }[k] ?? k;
}
/** What a MIDI message set off, if it is one a control can use. Letting go of a key isn't. */
export function midiTrigger(b: ArrayLike<number>): Trigger | undefined {
  const kind = b[0] >> 4, channel = (b[0] & 15) + 1;
  if (kind === 9 && b[2] > 0) return { midiNote: { channel, note: b[1] } };
  if (kind === 11) return { midiCC: { channel, cc: b[1], value: b[2] } };
  if (kind === 12) return { midiProgram: { channel, program: b[1] } };
  return undefined;
}
export function midiBytes(v: { kind: string; channel: number; number: number; value: number }): number[] {
  const status = ({ noteOn: 0x90, noteOff: 0x80, controlChange: 0xb0, programChange: 0xc0 } as Record<string, number>)[v.kind] ?? 0x90, lim = (n: number, hi: number) => Math.min(hi, Math.max(0, Math.round(n) || 0));
  return [status | lim(v.channel - 1, 15), lim(v.number, 127), ...(v.kind === 'programChange' ? [] : [lim(v.value, 127)])];
}
/** RossTalk from a switcher: "GPI 05" and "CC 2:07". Anything else is an ordinary command. */
export function rossTrigger(line: string): Trigger | undefined {
  const g = /^GPI\s+0*(\d+)/i.exec(line), c = /^CC\s+0*(\d+):0*(\d+)/i.exec(line);
  return g ? { rossGPI: { _0: Number(g[1]) } } : c ? { rossCC: { bank: Number(c[1]), number: Number(c[2]) } } : undefined;
}
