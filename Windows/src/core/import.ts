// A church's own files to presentations: ProPresenter 7 and 6, plain text (SongSelect included), ChordPro and
// OpenLyrics. The ProPresenter field numbers are the ones Sources/CueScreens/Import documents.
import * as M from './model.ts';
import { background, counting, things } from './propresenter.ts';
import { PB } from './protobuf.ts';
import { cleanText, readRTF, weightNamed } from './rtf.ts';
import { parseLyrics, sectionName } from './lyrics.ts';
import { attachChords } from './chords.ts';

/** Finds a media file on this computer from the places a presentation says it was; undefined when it isn't here. */
export type FindMedia = (candidates: { absolute?: string; relative?: string }) => string | undefined;

/** What a slide's own actions become here. */
export type Act = (action: PB) => M.Action[];

export const IMPORT_EXTENSIONS = ['pro', 'pro6', 'txt', 'cho', 'chordpro', 'chopro', 'crd', 'xml'];

export function importFile(name: string, data: Uint8Array, folder = '', findMedia: FindMedia = () => undefined, act?: Act): M.Presentation {
  const dot = name.lastIndexOf('.'), ext = dot < 0 ? '' : name.slice(dot + 1).toLowerCase(), title = dot < 0 ? name : name.slice(0, dot);
  if (ext === 'pro') return proPresenter7(data, title, folder, findMedia, act);
  if (ext === 'pro6') return proPresenter6(readText(data), title, folder);
  if (ext === 'pro5' || ext === 'pro4') throw new Error(`${name} is from ProPresenter 5 or older, which can't be read.`);
  return importText(readText(data), title, ext);
}

/** Words copied or downloaded from somewhere, whatever way they are written. */
export function importText(text: string, title: string, ext = 'txt'): M.Presentation {
  const name = `${title}.${ext}`;
  if (/^\s*</.test(text)) return openLyrics(text, title);
  if (/^(cho|chordpro|chopro|crd)$/.test(ext) || /\{(title|t|soc|start_of_\w+)\s*[:}]/i.test(text)) return attachChords(text, chordPro(text, title));
  if (ext !== 'txt' && ext !== '') throw new Error(`${name} isn't a kind of file this app can import.`);
  return plain(text, title);
}

function readText(b: Uint8Array): string {
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(b);
  if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder('utf-16be').decode(b);
  if (b.includes(0)) throw new Error("That file isn't text.");
  try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { return new TextDecoder('windows-1252').decode(b); }
}

/** ProPresenter cuts long names at a bracket; one left open at the end goes, with what follows it. */
function cleanTitle(s: string): string {
  let t = s.trim();
  for (const [open, close] of ['[]', '()']) { const o = t.lastIndexOf(open); if (o > 0 && !t.slice(o).includes(close)) t = t.slice(0, o).trim(); }
  return t;
}

const SHEET = /^\s*ccli song/i;
/** It carries more than words: chords, or a title, author and song number. */
export const isSheet = (text: string) => text.split(/\r?\n/).some(l => SHEET.test(l)) || /^\s*\{(title|t|soc|start_of_\w+)\s*[:}]/im.test(text) || /^\s*<(\?xml|song)\b/i.test(text);

export function plain(text: string, title: string): M.Presentation {
  let lines = text.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n').split('\n'), name = title;
  const ccli = { songNumber: '', author: '', publisher: '', copyrightYear: '' };
  const at = lines.findIndex(l => SHEET.test(l));
  if (at >= 0) {
    const footer = lines.slice(at).map(l => l.trim()).filter(Boolean);
    ccli.songNumber = footer[0].replace(/\D/g, '');
    for (const l of footer.slice(1)) {
      if (/^(ccli licen|for use solely)/i.test(l)) continue;
      const c = /^(?:©|\(c\)|copyright)\s*(?:(\d{4})\s+)?(.*)$/i.exec(l);
      if (c) { ccli.copyrightYear ||= c[1] ?? ''; ccli.publisher = [ccli.publisher, c[2].trim()].filter(Boolean).join(', '); } else if (!ccli.author) ccli.author = l;
    }
    lines = lines.slice(0, at);
    // SongSelect puts the title first, alone above a blank line.
    const first = lines.findIndex(l => l.trim());
    if (first >= 0 && sectionName(lines[first]) === undefined && lines[first + 1] !== undefined && !lines[first + 1].trim()) { name = lines[first].trim(); lines = lines.slice(first + 1); }
  }
  return M.presentation({ name, kind: 'song', groups: parseLyrics(lines.join('\n')), ccli });
}

function chordPro(text: string, fallback: string): M.Presentation {
  let title = '', tab = false;
  const ccli = { songNumber: '', author: '', publisher: '', copyrightYear: '' }, out: string[] = [], counts: Record<string, number> = {};
  const start = (base: string, label: string) => {
    const n = (counts[base] = (counts[base] ?? 0) + 1);
    out.push('', `[${label.trim() || (base === 'Verse' ? `Verse ${n}` : base)}]`);
  };
  for (const raw of text.replace(/\r\n?/g, '\n').split('\n')) {
    const line = raw.trim();
    if (line.startsWith('#')) continue;
    const d = /^\{\s*([a-z_]+(?: song #)?)\s*(?::\s*(.*?)|\s+(.*?))?\s*\}$/i.exec(line);
    if (d) {
      const value = d[2] ?? '', label = /label\s*=\s*["']?([^"']*)/.exec(d[3] ?? '')?.[1] ?? d[3] ?? value;
      switch (d[1].toLowerCase()) {
        case 'title': case 't': title = value; break;
        case 'artist': case 'composer': case 'lyricist': case 'subtitle': case 'st': case 'author': ccli.author ||= value; break;
        case 'copyright': ccli.publisher = value; break;
        case 'year': ccli.copyrightYear = value; break;
        case 'ccli': case 'ccli_song_number': case 'ccli song #': ccli.songNumber = value.replace(/\D/g, ''); break;
        case 'soc': case 'start_of_chorus': start('Chorus', label); break;
        case 'sov': case 'start_of_verse': start('Verse', label); break;
        case 'sob': case 'start_of_bridge': start('Bridge', label); break;
        case 'eoc': case 'end_of_chorus': case 'eov': case 'end_of_verse': case 'eob': case 'end_of_bridge': out.push(''); break;
        case 'sot': case 'start_of_tab': case 'sog': case 'start_of_grid': tab = true; break;
        case 'eot': case 'end_of_tab': case 'eog': case 'end_of_grid': tab = false; break;
        case 'c': case 'comment': case 'ci': case 'comment_italic': case 'cb': case 'comment_box': {
          const v = value.replace(/^[[\]() ]+|[[\]() ]+$/g, '');
          if (v) out.push('', `[${sectionName(v) ?? v}]`);
        }
      }
      continue;
    }
    if (tab || line.startsWith('{')) continue;
    // A section named in brackets on its own line, as some charts write it, stays a section.
    if (/^\[[^\]]+\]$/.test(line) && sectionName(line.slice(1, -1)) !== undefined) { out.push(line); continue; }
    const words = line.replace(/\[[^\]]*\]/g, '').replace(/ {2,}/g, ' ').trim();
    if (words || !line) out.push(words);
  }
  return M.presentation({ name: title || fallback, kind: 'song', groups: parseLyrics(out.join('\n')), ccli });
}

// MARK: XML

interface Node { name: string; attrs: Record<string, string>; children: (Node | string)[] }
const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const decode = (s: string) => s.replace(/&(#x?[0-9a-f]+|\w+);/gi, (all, e: string) => {
  if (e[0] !== '#') return ENTITIES[e] ?? all;
  const code = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
  return code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : all;
});
function parseXML(text: string): Node {
  const root: Node = { name: '', attrs: {}, children: [] }, stack = [root];
  const re = /<!--[\s\S]*?-->|<!\[CDATA\[([\s\S]*?)\]\]>|<[?!][^>]*>|<\/([^\s>]+)\s*>|<([^\s/>]+)((?:\s+[^\s=/>]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g;
  for (const m of text.matchAll(re)) {
    const top = stack[stack.length - 1];
    if (m[1] !== undefined) top.children.push(m[1]);
    else if (m[2]) { if (stack.length > 1) stack.pop(); }
    else if (m[3]) {
      const attrs: Record<string, string> = {};
      for (const a of m[4].matchAll(/([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) attrs[a[1]] = decode(a[2] ?? a[3] ?? '');
      const node = { name: m[3].replace(/^.*:/, ''), attrs, children: [] };
      top.children.push(node);
      if (!m[5]) stack.push(node);
    } else if (m[6]) top.children.push(decode(m[6]));
  }
  return root;
}
const all = (n: Node, name: string): Node[] => n.children.flatMap(c => (typeof c === 'string' ? [] : [...(c.name === name ? [c] : []), ...all(c, name)]));
const words = (n?: Node): string => (n ? n.children.map(c => (typeof c === 'string' ? c : words(c))).join('') : '');

function openLyrics(text: string, fallback: string): M.Presentation {
  const song = all(parseXML(text), 'song')[0];
  if (!song) throw new Error(`${fallback} isn't an OpenLyrics song.`);
  const one = (n: string) => words(all(song, n)[0]).trim(), NAMES: Record<string, string> = { v: 'Verse', c: 'Chorus', p: 'Pre-Chorus', b: 'Bridge', e: 'Ending', i: 'Intro', o: 'Outro', t: 'Tag' };
  const lines = (n: Node): string => n.children.map(c => (typeof c === 'string' ? c.replace(/\s+/g, ' ') : c.name === 'br' ? '\n' : c.name === 'comment' ? '' : c.name === 'line' ? lines(c) + '\n' : lines(c))).join('');
  const verses = all(song, 'verse'), lang = verses[0]?.attrs.lang, codes = new Map<string, string>(), groups: M.SlideGroup[] = [];
  for (const v of verses) {
    const code = (v.attrs.name ?? `v${groups.length + 1}`).toLowerCase();
    if (codes.has(code) || (v.attrs.lang && v.attrs.lang !== lang)) continue;
    const slides = all(v, 'lines').map(l => lines(l).split('\n').map(x => x.trim()).join('\n').trim()).filter(Boolean).map(t => M.textSlide(t));
    if (!slides.length) continue;
    const m = /^([a-z])(\d*)/.exec(code), base = m && NAMES[m[1]];
    const g = M.group({ name: base ? `${base}${m![2] ? ' ' + m![2] : m![1] === 'v' ? ' 1' : ''}` : code, slides });
    codes.set(code, g.id); groups.push(g);
  }
  if (!groups.length) throw new Error(`${fallback} has no words in it.`);
  const order = one('verseOrder').toLowerCase().split(/[\s,]+/).map(c => codes.get(c) ?? codes.get(c + '1')).filter((x): x is string => !!x);
  const arr = order.length ? { id: M.uuid(), name: 'Default', groupIDs: order } : undefined;
  const c = /^(?:©|\(c\)|copyright)?\s*(\d{4})?\s*(.*)$/i.exec(one('copyright'))!;
  return M.presentation({
    name: one('title') || fallback, kind: 'song', groups, arrangements: arr ? [arr] : [], ...(arr ? { arrangementID: arr.id } : {}),
    ccli: { songNumber: one('ccliNo'), author: all(song, 'author').map(a => words(a).trim()).filter(Boolean).join(', '), publisher: c[2], copyrightYear: c[1] ?? '' },
  });
}

// MARK: ProPresenter

function proPresenter6(text: string, title: string, folder: string): M.Presentation {
  const doc = all(parseXML(text), 'RVPresentationDocument')[0];
  if (!doc) throw new Error(`${title} isn't a ProPresenter 6 presentation.`);
  const bytes = (s: string) => Uint8Array.from(atob(s.replace(/\s/g, '')), c => c.charCodeAt(0));
  const ids = new Map<string, string>();
  const slideOf = (n: Node): M.Slide => {
    const boxes = all(n, 'RVTextElement').map(e => {
      const str = (kind: string) => all(e, 'NSString').find(x => x.attrs.rvXMLIvarName === kind);
      try {
        const rtf = str('RTFData'), flat = str('PlainText');
        return rtf ? readRTF(bytes(words(rtf))).text : flat ? new TextDecoder().decode(bytes(words(flat))).trim() : '';
      } catch { return ''; }
    });
    // ProPresenter's empty box prompt isn't slide text.
    const t = boxes.filter(x => x && x !== 'Double-click to edit').join('\n');
    return { ...M.textSlide(t, n.attrs.label ?? ''), notes: n.attrs.notes ?? '', enabled: n.attrs.enabled !== 'false' };
  };
  const groups = all(doc, 'RVSlideGrouping').map((g, i) => {
    const c = (g.attrs.color ?? '').split(' ').map(Number), name = g.attrs.name || `Group ${i + 1}`;
    const made = M.group({ name, color: c.length >= 3 && c.every(Number.isFinite) && c[3] !== 0 ? M.rgba(c[0], c[1], c[2]) : undefined, slides: all(g, 'RVDisplaySlide').map(slideOf) });
    if (g.attrs.uuid) ids.set(g.attrs.uuid, made.id);
    return made;
  });
  if (!groups.length) throw new Error(`${title} has no slides in it.`);
  let selected: string | undefined;
  const arrangements = all(doc, 'RVSongArrangement').flatMap(a => {
    const list = all(a, 'array').find(x => x.attrs.rvXMLIvarName === 'groupIDs');
    const groupIDs = (list ? all(list, 'NSString') : []).map(x => ids.get(words(x).trim())).filter((x): x is string => !!x);
    if (!groupIDs.length) return [];
    const made = { id: M.uuid(), name: a.attrs.name || 'Arrangement', groupIDs };
    if (a.attrs.uuid && a.attrs.uuid === doc.attrs.selectedArrangementID) selected = made.id;
    return [made];
  });
  const p = M.presentation({
    name: cleanTitle(title), groups, arrangements, ...(selected ? { arrangementID: selected } : {}),
    ccli: { songNumber: doc.attrs.CCLISongNumber ?? '', author: doc.attrs.CCLIAuthor ?? '', publisher: doc.attrs.CCLIPublisher ?? '', copyrightYear: doc.attrs.CCLICopyrightYear ?? '' },
  });
  return { ...p, kind: guessKind(p, folder) };
}

const filled = (s?: string) => s?.trim() || undefined;
const positive = (n?: number) => (n !== undefined && n > 0 && Number.isFinite(n) ? n : undefined);

function proPresenter7(data: Uint8Array, title: string, folder: string, findMedia: FindMedia, act?: Act): M.Presentation {
  if (/^\s*<(\?xml|RVPresentation)/.test(new TextDecoder('latin1').decode(data.subarray(0, 64)))) return proPresenter6(readText(data), title, folder);
  const m = new PB(data);
  if (!m.fields.length || !(m.has(13) || m.has(12) || (m.has(2) && m.string(3) !== undefined))) throw new Error(`${title} isn't a ProPresenter presentation.`);
  const ids = new Map<string, string>();
  // ProPresenter's own ids are kept when they are UUIDs, so importing a file again gives the same ones.
  const id = (key: string) => { let v = ids.get(key); if (!v) ids.set(key, (v = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(key) ? key.toUpperCase() : M.uuid())); return v; };
  const cues = m.messages(13).map((c, i) => { const key = c.message(1)?.string(1) ?? `cue-${i}`; return { key, slide: cueSlide(c, id(key), findMedia, act) }; });
  const used = new Set<string>();
  const groups = m.messages(12).map((g, i) => {
    const info = g.message(1), name = filled(info?.string(2)) ?? `Group ${i + 1}`, col = info?.message(3);
    const slides = g.messages(2).flatMap(ref => {
      const key = ref.string(1), cue = cues.find(c => c.key === key);
      if (!cue) return [];
      const again = used.has(cue.key);
      used.add(cue.key);
      return [again ? { ...cue.slide, id: M.uuid() } : cue.slide];
    });
    const color = col?.fields.length ? M.rgba(col.double(1) ?? 0, col.double(2) ?? 0, col.double(3) ?? 0, col.double(4) || 1) : undefined;
    return M.group({ id: id(info?.message(1)?.string(1) ?? `group-${i}`), name, color, slides });
  });
  const loose = cues.filter(c => !used.has(c.key)).map(c => c.slide);
  if (loose.length) groups.push(M.group({ name: groups.length ? 'Other Slides' : 'Slides', slides: loose }));
  const arrangements = m.messages(11).map((a, i) => ({
    id: id(a.message(1)?.string(1) ?? `arrangement-${i}`), name: filled(a.string(2)) ?? `Arrangement ${i + 1}`,
    groupIDs: a.messages(3).map(r => ids.get(r.string(1) ?? '')).filter((x): x is string => !!x && groups.some(g => g.id === x)),
  }));
  const selected = ids.get(m.message(10)?.string(1) ?? '');
  // Some files carry an arrangement but select none: use it, not the file's order.
  const arrangementID = (arrangements.find(a => a.id === selected) ?? arrangements.find(a => a.groupIDs.length))?.id;
  const c = m.message(14);
  const p = M.presentation({
    name: cleanTitle(title), groups, arrangements, ...(arrangementID ? { arrangementID } : {}),
    ccli: { author: filled(c?.string(1)) ?? filled(c?.string(2)) ?? '', publisher: c?.string(4) ?? '', copyrightYear: c?.int(5) ? String(c.int(5)) : '', songNumber: c?.int(6) ? String(c.int(6)) : '' },
  });
  return { ...p, kind: guessKind(p, folder) };
}

function cueSlide(c: PB, id: string, findMedia: FindMedia, act?: Act): M.Slide {
  const s = M.slide({ id, enabled: c.bool(12) });
  let label = '';
  for (const a of c.messages(10)) {
    const base = a.message(23)?.message(2);
    if (a.has(23)) {
      label ||= a.message(3)?.string(2) ?? '';
      const found = boxes(base?.message(1));
      s.elements = found.elements;
      // Pictures and shapes come too. The first thing in the file is the one in front.
      const all = things(base?.message(1), findMedia).things;
      if (all.some(t => !t.words || t.el.fill || t.el.source || t.links.length)) s.elements = [...all].reverse().map(counting);
      if (base?.message(1)?.bool(4)) { const b = background(base.message(1)!); if (b) s.background = b; }
      if (found.chords) s.chords = found.chords;
      const notes = base?.message(2)?.bytes(1);
      if (notes) s.notes = readRTF(notes).text;
    } else if ((a.int(9) === 2 || a.has(20)) && !s.media) {
      const u = a.message(20)?.message(5)?.message(2);
      const path = u && findMedia({ absolute: u.string(1), relative: u.message(4)?.string(2) });
      const ref = path && M.mediaFromFile(path);
      if (ref) s.media = ref;
    } else if (act) s.actions.push(...act(a));
  }
  s.label = filled(label) ?? (s.elements.length ? '' : c.string(2) ?? '');
  return s;
}

function boxes(base?: PB): { elements: M.SlideElement[]; chords?: string } {
  if (!base) return { elements: [] };
  const size = base.message(6), sw = positive(size?.double(1)) ?? M.CANVAS.w, sh = positive(size?.double(2)) ?? M.CANVAS.h;
  const sx = M.CANVAS.w / sw, sy = M.CANVAS.h / sh, out: M.SlideElement[] = [], chords: string[] = [];
  for (const e of base.messages(1)) {
    const g = e.message(1), t = g?.message(13), rtf = t?.bytes(5);
    if (!g || !t || !rtf) continue;
    const r = readRTF(rtf);
    if (!r.text) continue;
    const at = g.message(3)?.message(1), dim = g.message(3)?.message(2), font = t.message(3)?.message(1), l = r.look;
    const name = filled(font?.string(1)) ?? l?.font ?? '';
    out.push(M.element({
      text: r.text, ...(r.spans ? { spans: r.spans } : {}), box: { x: (at?.double(1) ?? 0) * sx, y: (at?.double(2) ?? 0) * sy, w: (positive(dim?.double(1)) ?? sw) * sx, h: (positive(dim?.double(2)) ?? sh) * sy },
      style: M.textStyle({
        font: filled(font?.string(9)) ?? (name.replace(/-.*$/, '') || 'Figtree'), weight: l?.bold ? 700 : weightNamed(name), italic: l?.italic ?? false,
        size: Math.max(8, Math.round((l?.size ?? font?.double(2) ?? 88) * Math.min(sx, sy))), color: l?.color, hAlign: l?.align ?? 'center',
        vAlign: (['top', 'middle', 'bottom'] as const)[t.int(6) ?? 0] ?? 'middle', shadow: false,
      }),
    }));
    // Chords sit on the words by character place.
    const marks = (t.message(3)?.messages(13) ?? []).flatMap(x => (filled(x.string(7)) ? [{ at: x.message(1)?.int(1) ?? 0, chord: x.string(7)!.trim() }] : [])).sort((a, b) => a.at - b.at);
    if (marks.length) {
      let text = '', from = 0;
      for (const k of marks) { const to = Math.min(Math.max(k.at, from), r.raw.length); text += r.raw.slice(from, to) + `[${k.chord}]`; from = to; }
      chords.push(cleanText(text + r.raw.slice(from)));
    }
  }
  // One block of words follows the theme.
  return { elements: out.length === 1 ? [M.element({ text: out[0].text, ...(out[0].spans ? { spans: out[0].spans } : {}) })] : out, ...(chords.length ? { chords: chords.join('\n') } : {}) };
}

/** What an imported presentation is: its library's folder says the most, then its name, then what is in it. */
function guessKind(p: M.Presentation, folder: string): M.PresentationKind {
  const name = p.name.toLowerCase(), f = folder.toLowerCase();
  if (name.includes('announcement') || f.includes('announcement')) return 'announcement';
  if (p.ccli.songNumber || p.ccli.author) return 'song';
  const song = p.groups.some(g => sectionName(g.name) !== undefined || /^(verse|chorus|prechorus|bridge|refrain|tag|vamp|interlude|turnaround)/.test(g.name.toLowerCase().replace(/[ -]/g, '')));
  if (/song|worship/.test(f)) return song || p.groups.length > 1 ? 'song' : 'other';
  if (/message|sermon/.test(f)) return 'message';
  if (/loop|countdown|bumper|video|walk.?in|walk.?out|closing|offering|welcome|lobby|pre-service|post-service|intro|outro/.test(name)
    || /service elements|pre-service|post-service|lobby|videos|media|elements/.test(f)) return song ? 'song' : 'other';
  if (song) return 'song';
  return /scripture|reading/.test(name) ? 'scripture' : 'message';
}
