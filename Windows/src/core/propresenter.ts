// Reads ProPresenter 7's own settings files, beside its songs: services, themes, stage layouts, timers, messages, props,
// macros, labels, section colors and the media list. Everything keeps ProPresenter's id, so reading it twice makes one.
import type { FindMedia } from './import.ts';
import * as M from './model.ts';
import { PB } from './protobuf.ts';
import { readRTF, weightNamed } from './rtf.ts';

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const idOf = (s?: string) => (s && UUID.test(s) && !/^[0-]+$/.test(s) ? s.toUpperCase() : undefined);
const ownID = (m?: PB, n = 1) => idOf(m?.message(n)?.string(1)) ?? M.uuid();
const positive = (n?: number) => (n !== undefined && n > 0 && Number.isFinite(n) ? n : undefined);
const colorOf = (c?: PB): M.RGBA | undefined => (c?.fields.length ? M.rgba(c.double(1) ?? 0, c.double(2) ?? 0, c.double(3) ?? 0, c.double(4) ?? 0) : undefined);
const solid = (c?: PB): M.RGBA | undefined => { const v = colorOf(c); return v && { ...v, a: v.a || 1 }; };
const mediaOf = (m: PB | undefined, find: FindMedia): M.MediaRef | undefined => {
  const u = m?.message(2), path = u && find({ absolute: u.string(1), relative: u.message(4)?.string(2) });
  return path ? M.mediaFromFile(path) : undefined;
};
/** The id a presentation file carries. */
export const presentationID = (data: Uint8Array) => idOf(new PB(data).message(2)?.string(1));

const lineHeight = (n?: number) => (n !== undefined && n !== 1 && n >= 0.3 && n <= 4 ? { lineHeight: n } : {});

// MARK: Things on a canvas

export interface Thing { el: M.SlideElement; words: boolean; /** The box had words in it, if only as an example. */ sample: string; links: PB[]; fillsAll: boolean }
/** A ProPresenter canvas of any size, fitted in the middle of the usual one. The one in front comes first. */
export function things(base: PB | undefined, find: FindMedia): { things: Thing[]; background?: M.RGBA; size: { w: number; h: number } } {
  const s = base?.message(6), w = positive(s?.double(1)) ?? M.CANVAS.w, h = positive(s?.double(2)) ?? M.CANVAS.h, k = w / h >= M.CANVAS.w / M.CANVAS.h ? M.CANVAS.h / h : M.CANVAS.w / w, ox = (M.CANVAS.w - w * k) / 2, oy = (M.CANVAS.h - h * k) / 2;
  const list = (base?.messages(1) ?? []).flatMap((e): Thing[] => {
    const g = e.message(1);
    if (!g) return [];
    const at = g.message(3)?.message(1), dim = g.message(3)?.message(2), t = g.message(13), a = t?.message(3), font = a?.message(1), rtf = t?.bytes(5), r = rtf ? readRTF(rtf) : undefined, l = r?.look, fontName = font?.string(1) || l?.font || '';
    const x = at?.double(1) ?? 0, y = at?.double(2) ?? 0, bw = positive(dim?.double(1)) ?? w, bh = positive(dim?.double(2)) ?? h, fill = g.message(9), on = !!fill?.bool(4), inside = on ? fill?.message(3) : undefined,
      // A fill with neither a file nor a color is a video input; which one isn't said.
      picture = mediaOf(inside, find) ?? (inside?.has(7) && !inside.has(2) ? M.anyCamera() : undefined), stroke = g.message(10), line = stroke?.bool(5) || stroke?.bool(4);
    const links = e.messages(6), words = !!r?.text || links.length > 0, shape = (['rectangle', 'rectangle', 'ellipse', 'triangle'] as const)[g.message(8)?.message(3)?.int(1) ?? 1] ?? 'rectangle', color = on ? colorOf(fill?.message(1)) : undefined;
    // A box with no words, picture or color shows nothing.
    if (!words && !picture && !color && !line) return [];
    const el = M.element({
      id: ownID(g), name: g.string(2) ?? '', kind: words ? 'text' : picture ? 'media' : 'shape', shape, opacity: g.double(5) ?? 1, text: r?.text ?? '', ...(r?.spans ? { spans: r.spans } : {}), box: { x: Math.round(x * k + ox), y: Math.round(y * k + oy), w: Math.round(bw * k), h: Math.round(bh * k) },
      ...(color ? { fill: color } : !words && !picture ? { fill: M.CLEAR } : {}), ...(picture ? { source: { media: { _0: picture } } } : {}), ...(line ? { stroke: solid(stroke?.message(3)) ?? M.WHITE, strokeWidth: Math.max(1, Math.round((stroke?.double(2) ?? 1) * k)) } : {}),
      ...(words ? { style: M.textStyle({ font: font?.string(9) || fontName.replace(/-.*$/, '') || 'Figtree', weight: l?.bold ? 700 : weightNamed(fontName), italic: l?.italic ?? font?.bool(4) ?? false, size: Math.max(8, Math.round((l?.size ?? font?.double(2) ?? 88) * k)), color: l?.color ?? solid(a?.message(3)) ?? M.WHITE,
        hAlign: l?.align ?? 'center', vAlign: (['top', 'middle', 'bottom'] as const)[t?.int(6) ?? 0] ?? 'middle', uppercase: a?.int(2) === 1, shadow: false,
        ...M.withFit((['off', 'box', 'down', 'up', 'both'] as const)[t?.int(7) ?? 0] ?? 'down'), ...lineHeight(a?.message(6)?.double(5)) }) } : {}),
    });
    return [{ el, words, sample: r?.text ?? '', links, fillsAll: x <= 1 && y <= 1 && bw >= w - 2 && bh >= h - 2 }];
  });
  return { things: list, background: base && background(base), size: { w: Math.round(w), h: Math.round(h) } };
}

export const background = (base: PB) => (base.bool(4) ? colorOf(base.message(5)) : undefined);
/** Words that show a timer or the time keep doing that. */
export function counting(t: Thing): M.SlideElement {
  const timer = t.links.map(timerName).find(Boolean);
  return timer ? { ...t.el, text: `{timer:${timer}}`, spans: undefined } : t.links.some(l => l.has(4)) ? { ...t.el, text: '{time}', spans: undefined } : t.el;
}

// MARK: Themes

/** Each slide of a ProPresenter theme is a theme here, in a folder with its name. */
export function readThemes(data: Uint8Array, folder: string, find: FindMedia): M.Theme[] {
  return new PB(data).messages(3).flatMap((s, i) => {
    const base = s.message(1), { things: all, background } = things(base, find), texts = all.filter(t => t.words), area = (t: Thing) => t.el.box.w * t.el.box.h;
    // The biggest text box is where a slide's words go.
    const main = [...texts].sort((a, b) => area(b) - area(a))[0], back = all.at(-1), whole = back?.fillsAll && back.el.kind === 'media' ? back : undefined;
    const elements = [...all].reverse().filter(t => t !== whole && t !== main && !(t.words && !t.el.fill && !t.el.source)).map(t => (t.words ? { ...t.el, kind: t.el.source ? 'media' as const : 'shape' as const, text: '', style: undefined } : t.el));
    if (main && (main.el.fill || main.el.source)) elements.push({ ...main.el, id: M.uuid(), kind: main.el.source ? 'media' : 'shape', text: '', style: undefined });
    return [M.theme({ id: ownID(base, 7), name: s.string(2) || `${folder} ${i + 1}`, folder, background: background ?? M.CLEAR, ...(main ? { text: main.el.style, textBox: main.el.box } : { text: M.textStyle({}) }), ...(whole ? { media: whole.el.source!.media!._0 } : {}), ...(elements.length ? { elements } : {}) })];
  });
}

// MARK: Services and the media list

export interface Library { /** The presentation a file name stands for. */ presentation: (path: string) => M.Presentation | undefined; find: FindMedia }
const node = (n: PB, visit: (n: PB, folder: string) => void, folder = '') => {
  visit(n, folder);
  const inside = n.message(12)?.messages(1) ?? [], name = n.string(2) ?? '';
  for (const c of inside) node(c, visit, name && !/^(PLAYLIST|root)$/i.test(name) ? (folder ? `${folder} / ${name}` : name) : folder);
};
export function readServices(data: Uint8Array, lib: Library): { services: M.Playlist[]; missing: string[] } {
  const services: M.Playlist[] = [], missing: string[] = [], root = new PB(data).message(3);
  if (root) node(root, (n, folder) => {
    const list = n.message(13);
    if (!list) return;
    const items = list.messages(1).flatMap((i): M.PlaylistItem[] => {
      const name = i.string(2) ?? '', id = ownID(i), cue = i.message(5);
      // A placeholder that has been filled holds the presentation one level further in.
      const doc = i.message(4) ?? i.message(8)?.message(1)?.message(4);
      if (i.has(3)) return [{ id, kind: { header: { _0: name } }, ...(solid(i.message(3)?.message(1)) ? { color: solid(i.message(3)?.message(1)) } : {}) }];
      if (doc) {
        const u = doc.message(1), p = lib.presentation(u?.message(4)?.string(2) ?? u?.string(1) ?? '') ?? lib.presentation(`${name}.pro`), arr = p?.arrangements.find(a => a.id === idOf(doc.message(2)?.string(1))) ?? p?.arrangements.find(a => a.name === doc.string(5));
        if (!p) { missing.push(name); return [{ id, kind: { placeholder: { _0: name } } }]; }
        return [{ id, kind: { presentation: { _0: p.id } }, ...(arr ? { arrangementID: arr.id } : {}), ...(name && name !== p.name ? { label: name } : {}) }];
      }
      const m = mediaOf(cue?.messages(10).map(a => a.message(20)?.message(5)).find(Boolean), lib.find);
      if (m) return [{ id, kind: { media: { _0: { ...m, name: name || undefined } } } }];
      if (cue) missing.push(name);
      return name ? [{ id, kind: { placeholder: { _0: name } } }] : [];
    });
    services.push(M.playlist({ id: ownID(n), name: n.string(2) || 'Service', ...(folder ? { folder } : {}), items }));
  });
  return { services, missing };
}
export function readMediaList(data: Uint8Array, find: FindMedia): { media: M.MediaRef[]; missing: number } {
  const media: M.MediaRef[] = [], root = new PB(data).message(3); let missing = 0;
  if (root) node(root, (n, folder) => { for (const i of n.message(13)?.messages(1) ?? []) {
    const m = mediaOf(i.message(5)?.messages(10).map(a => a.message(20)?.message(5)).find(Boolean), find), name = i.string(2), place = [folder, n.string(2)].filter(Boolean).join(' / ');
    if (m) media.push({ ...m, ...(name ? { name } : {}), ...(place ? { folder: place } : {}) }); else missing++;
  } });
  return { media, missing };
}

/** Lists of music. Whether a list goes round isn't known, so each plays once through. */
export function readMusic(data: Uint8Array, find: FindMedia): { lists: M.AudioPlaylist[]; missing: number } {
  const lists: M.AudioPlaylist[] = [], root = new PB(data).message(3); let missing = 0;
  if (root) node(root, (n, folder) => {
    if (!n.has(13)) return;
    const tracks = (n.message(13)?.messages(1) ?? []).flatMap((i): M.MediaRef[] => {
      const m = mediaOf(i.message(5)?.messages(10).map(a => a.message(20)?.message(5)).find(Boolean), find), name = i.string(2);
      if (m?.kind !== 'audio') { missing++; return []; }
      return [{ ...m, id: ownID(i), loop: false, ...(name ? { name } : {}) }];
    });
    lists.push({ id: ownID(n), name: [folder, n.string(2) || 'Music'].filter(Boolean).join(' / '), tracks, shuffle: false, loop: false, crossfade: 0 });
  });
  return { lists, missing };
}

/** What each clear group clears. Its targets are numbers for layers, the same ones a clear action has. */
export function readClearGroups(data: Uint8Array): { id: string; name: string; color?: M.RGBA; actions: M.Action[] }[] {
  return new PB(data).messages(2).map(g => {
    const t = g.messages(3), has = (n: number) => t.some(x => x.int(2) === n), actions = [7, 4, 5, 2, 1].filter(has).map(n => CLEARS[n]);
    if (t.some(x => x.int(4) === 1)) actions.push({ clear: { _0: 'announcements' } });
    // One that takes everything is the app's own Clear all.
    return { id: ownID(g), name: g.string(2) || 'Clear', color: solid(g.message(8)), actions: actions.length === 6 ? [{ clearAll: {} }] : actions };
  });
}

// MARK: Timers, messages, overlays, labels

export function readTimers(data: Uint8Array): M.TimerDef[] {
  return new PB(data).messages(3).map(t => {
    const c = t.message(10), at = new Date(), sec = c?.message(2)?.double(1) ?? 0; at.setHours(0, 0, sec, 0);
    return { id: ownID(t), name: t.string(2) || 'Timer', kind: c?.has(1) ? 'countdown' : c?.has(2) ? 'countdownToTime' : c ? 'elapsed' : 'countdown', duration: c?.message(1)?.double(1) ?? 300, target: M.isoDate(at), allowsOverrun: t.bool(4), cues: [] } satisfies M.TimerDef;
  });
}
const timerName = (l: PB) => l.message(3)?.message(1)?.string(2) || l.message(3)?.string(2);
export function readMessages(data: Uint8Array): M.MessageDef[] {
  return new PB(data).messages(2).map(m => {
    const names = new Map<string, string>();
    m.messages(12).forEach((t, i) => { const id = t.message(1)?.string(1), timer = t.message(5)?.string(2) ?? t.message(5)?.message(1)?.string(2); if (id) names.set(id.toUpperCase(), timer ? `timer:${timer}` : t.message(1)?.string(2) || t.string(2) || (i ? `Words ${i + 1}` : 'Words')); });
    const template = (m.string(10) ?? '').replace(/\$\{([^}]+)\}/g, (_, id: string) => `{${names.get(id.toUpperCase()) ?? 'Words'}}`);
    return { id: ownID(m), name: m.string(2) || 'Message', template: template || '{Words}', style: M.textStyle({ size: 56 }), box: { x: 160, y: 900, w: 1600, h: 120 }, fill: M.rgba(0, 0, 0, 0.75) };
  });
}
/** ProPresenter's props are overlays here. A timer in one keeps counting. */
export function readOverlays(data: Uint8Array, find: FindMedia): M.Prop[] {
  return new PB(data).messages(2).flatMap(p => {
    const base = p.messages(10).map(a => a.message(23)?.message(3)?.message(1)).find(Boolean), { things: all } = things(base, find);
    const elements = [...all].reverse().map(counting);
    return elements.length ? [{ id: ownID(p), name: p.string(2) || 'Overlay', elements }] : [];
  });
}
export const readLabels = (data: Uint8Array): M.NamedColor[] => new PB(data).messages(1).flatMap(l => { const name = l.string(2); return name ? [{ name, color: solid(l.message(3)) ?? M.hex('#6B747D')! }] : []; });
/** Section names with their colors; the number is left off, as colors go by how a name starts. */
export const readSections = (data: Uint8Array): M.NamedColor[] => new PB(data).messages(1).flatMap(g => { const x = g.message(1) && !g.string(2) ? g.message(1)! : g, name = x.string(2), color = solid(x.message(3)); return name && color ? [{ name, color }] : []; });
export function readCopyright(data: Uint8Array): Partial<M.Copyright> { const m = new PB(data), license = m.string(3); return { on: m.bool(2), ...(license ? { license } : {}) }; }

// MARK: Stage layouts

export function readStage(data: Uint8Array, screens: { id: string; name: string }[]): { layouts: M.StageLayout[]; dropped: Map<string, number>; waiting: Set<string> } {
  const waiting = new Set<string>(), dropped = new Map<string, number>(), drop = (what: string) => dropped.set(what, (dropped.get(what) ?? 0) + 1);
  const layouts = new PB(data).messages(2).map((l): M.StageLayout => {
    const { things: all, background, size } = things(l.message(3), () => undefined), items: M.StageItem[] = [], extras: M.SlideElement[] = [];
    for (const { el, links } of [...all].reverse()) {
      const st = el.style, put = (kind: string, x: Partial<M.StageItem> = {}) => { let i = M.stageItem({ id: el.id, kind, box: el.box, size: st?.size ?? 80, color: st?.color ?? M.WHITE, ...(el.fill ? { fill: el.fill } : {}), ...(el.stroke ? { borderColor: el.stroke, borderWidth: el.strokeWidth } : {}), ...x }); if (st) i = M.withStageStyle(i, { font: st.font, weight: st.weight, italic: st.italic, hAlign: st.hAlign, vAlign: st.vAlign, uppercase: st.uppercase, lineHeight: st.lineHeight, ...(M.fitOf(st) === 'box' ? M.withFit('down') : { fit: st.fit, shrinkToFit: st.shrinkToFit }) }); items.push(i); };
      const k = links[0];
      if (!k) { extras.push(el); continue; }
      if (k.has(10)) { const s = k.message(10)!; put(s.int(2) ? 'notes' : s.int(1) ? 'nextText' : 'currentText', { showChords: false }); }
      else if (k.has(5)) put(k.message(5)!.int(1) ? 'nextText' : 'currentText', { showChords: true });
      else if (k.has(23)) put('videoCountdown', { prefix: '', of: 'music' });
      else if (k.has(15) || k.has(16)) put((k.message(15) ?? k.message(16))!.int(1) ? 'nextGroup' : 'groupName', { prefix: '' });
      else if (k.has(4)) put('clock', { clockFormat: 'h:mm:ss' });
      else if (k.has(3)) put('timer', { timerID: idOf(k.message(3)!.message(1)?.string(1)), showLabel: false });
      else if (k.has(12)) put('videoCountdown', { prefix: '' });
      else if (k.has(11)) put('stageMessage');
      else if (k.has(24)) put('playlistItem', { prefix: '' });
      else if (k.has(6)) { const name = k.message(6)!.string(2) ?? 'unnamed', c = screens.find(x => x.name.toLowerCase() === name.toLowerCase()); put('screen', { ...(c ? { screenID: c.id } : {}), screenName: name }); if (!c) waiting.add(name); }
      else if (k.has(13)) put(k.message(13)!.int(1) ? 'nextSlide' : 'currentSlide');
      else drop(k.has(7) ? 'Planning Center items' : 'items of another kind');
    }
    return { id: ownID(l), name: l.string(2) || 'Stage layout', folder: 'ProPresenter', background: background ?? M.BLACK, items, ...(extras.length ? { extras } : {}), ...(Math.abs(size.w / size.h - 16 / 9) > 0.01 ? { shape: size } : {}) };
  });
  return { layouts, dropped, waiting };
}

// MARK: Macros and the actions on slides

export interface Known { show: Pick<M.ShowConfig, 'looks' | 'macros' | 'props' | 'timers' | 'stageLayouts' | 'screens' | 'audioPlaylists'>; macros: { id: string }[]; find: FindMedia; /** What its own clear groups clear. */ clears?: { id: string; name: string; actions: M.Action[] }[]; /** Told what couldn't be brought over. */ lost: (what: string) => void; /** Told of an output that isn't set up here yet. */ waiting?: (output: string) => void }
const CLEARS: Record<number, M.Action> = { 1: { stopAudio: {} }, 2: { clear: { _0: 'media' } }, 4: { clear: { _0: 'props' } }, 5: { clear: { _0: 'slide' } }, 7: { clear: { _0: 'messages' } } };
/** One ProPresenter action as the ones here. What it is about has to be in the library already. */
export function readAction(a: PB, k: Known): M.Action[] {
  const s = k.show, id = (m?: PB) => idOf(m?.string(1)), has = (l: { id: string }[], x?: string) => x !== undefined && l.some(y => y.id === x), name = a.string(2) ?? '';
  switch (a.int(9)) {
    case 1: return (a.message(27)?.messages(4) ?? []).flatMap((x): M.Action[] => {
      const layout = id(x.message(2)?.message(1)), on = x.message(1)?.string(2) ?? x.message(1)?.message(1)?.string(2), c = s.screens.find(y => y.name.toLowerCase() === on?.toLowerCase());
      if (!has(s.stageLayouts, layout)) return [];
      if (on && !c) k.waiting?.(on);
      return [{ setStageLayout: { ...(c ? { screen: c.id } : {}), ...(on ? { screenName: on } : {}), layout } }];
    });
    case 2: { const m = mediaOf(a.message(20)?.message(5), k.find); return m ? [{ playMedia: { _0: m } }] : []; }
    case 3: { const t = a.message(25), x = id(t?.message(4)?.message(1)); if (!has(s.timers, x)) { k.lost('timer'); return []; } return t!.int(2) === 2 ? [{ resetTimer: { _0: x } }] : t!.int(2) === 3 ? [{ resetTimer: { _0: x } }, { startTimer: { _0: x } }] : t!.int(2) === 1 ? [{ stopTimer: { _0: x } }] : [{ startTimer: { _0: x } }]; }
    case 5: { const c = a.message(26); if (c?.int(4) === 1) return [{ clear: { _0: 'announcements' } }]; const x = CLEARS[c?.int(2) ?? 0]; if (!x) k.lost(c?.int(2) === 3 ? 'clear video input' : 'clear'); return x ? [x] : []; }
    case 6: { const p = a.message(28), called = p?.message(3)?.string(2) ?? 'unnamed', given = id(p?.message(3)?.message(1)), x = has(s.props, given) ? given : s.props.find(y => y.name === called)?.id; if (!x) { k.lost(`prop “${called}”`); return []; } return [{ toggleProp: { _0: x, on: !p!.has(5) } }]; }
    case 18: { const n = a.message(37)?.message(1)?.string(2) ?? name, l = s.looks.find(x => x.name.toLowerCase() === n.toLowerCase()); if (!l) k.lost(`look “${n}”`); return l ? [{ setLook: { _0: l.id } }] : []; }
    case 23: { const x = id(a.message(40)?.message(1)?.message(1)); if (!has(k.macros, x)) { k.lost('macro'); return []; } return [{ macro: { _0: x } }]; }
    case 24: { const n = a.message(41)?.message(1)?.string(2) ?? name, given = id(a.message(41)?.message(1)?.message(1)), own = k.clears?.find(c => c.id === given) ?? k.clears?.find(c => c.name === n); if (own) return own.actions; if (/^clear all$/i.test(n)) return [{ clearAll: {} }]; if (/^clear all but (audio|music)$/i.test(n)) return ['messages', 'props', 'announcements', 'slide', 'media'].map(_0 => ({ clear: { _0 } })); k.lost(`clear group “${n}”`); return []; }
    case 20: { const g = a.message(17), given = id(g?.message(1)), l = M.audioLists(s), x = l.find(y => y.id === given) ?? l.find(y => y.name === g?.string(2)); if (!x) k.lost(`music playlist “${g?.string(2) ?? 'unnamed'}”`); return x ? [{ playAudioPlaylist: { _0: x.id } }] : []; }
    // The slide itself, which every cue has.
    case 11: case undefined: return [];
    default: k.lost(`“${name || 'an action'}”`); return [];
  }
}
/** The looks a file's macros switch to, by name. */
export const lookNames = (data: Uint8Array): string[] => [...new Set(new PB(data).messages(2).flatMap(m => m.messages(4).filter(a => a.int(9) === 18).map(a => a.message(37)?.message(1)?.string(2) ?? a.string(2) ?? '')))].filter(Boolean);
export function readMacros(data: Uint8Array, k: Omit<Known, 'macros' | 'lost'>): { macros: M.Macro[]; lost: Map<string, string[]> } {
  const all = new PB(data).messages(2), ids = all.map(m => ({ id: ownID(m) })), lost = new Map<string, string[]>();
  const macros = all.map((m, i): M.Macro => {
    const name = m.string(2) || 'Macro';
    return { id: ids[i].id, name, color: solid(m.message(3)) ?? M.hex('#8FD0C0')!, moment: false, actions: m.messages(4).flatMap(a => readAction(a, { ...k, macros: [...k.show.macros, ...ids], lost: what => lost.set(what, [...new Set([...(lost.get(what) ?? []), name])]) })) };
  });
  return { macros, lost };
}
