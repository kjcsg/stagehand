// A Planning Center plan as a service here: its headers, songs matched to the library or made from Planning Center's
// words and chords, each with its key and order. Ported from Sources/CueScreens/Import/PlanningCenter.swift.
import * as M from './model.ts';
import { attachChords, KEYS } from './chords.ts';
import { parseLyrics } from './lyrics.ts';
import { nextName } from './names.ts';

interface Row { type?: string; id?: string; attributes?: Record<string, any>; relationships?: Record<string, { data?: { id?: string } | null }> }
export interface Answer { data?: Row[]; included?: Row[] }
/** `plan` and `from` remember what an item came from, so the same plan can be brought in again. */
type Item = M.PlaylistItem & { from?: string };
export type PlanService = Omit<M.Playlist, 'items'> & { plan?: string; items: Item[] };
export interface Planned { service: PlanService; songs: M.Presentation[]; notes: string[] }

/** Letters and digits only, without anything in brackets. */
export const loose = (s: string) => s.replace(/\([^)]*\)?|\[[^\]]*\]?/g, '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '') || s.trim().toLowerCase();
const text = (v: unknown) => (typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '');
const keyOf = (v: string) => { const m = /^([A-G])([#b♯♭]?)(m(?:in(?:or)?)?)?$/.exec(v.trim()); if (!m) return undefined; const flat: Record<string, string> = { 'C#': 'Db', 'D#': 'Eb', 'G#': 'Ab', 'A#': 'Bb', Gb: 'F#', Cb: 'B', Fb: 'E', 'E#': 'F', 'B#': 'C' }, k = m[1] + (m[2] === '♯' ? '#' : m[2] === '♭' ? 'b' : m[2]); return KEYS.includes(flat[k] ?? k) ? (flat[k] ?? k) + (m[3] ? 'm' : '') : undefined; };

export function plan(answer: Answer, about: { id: string; name: string; date?: string }, library: M.Presentation[], old?: PlanService): Planned {
  const more = new Map((answer.included ?? []).map(r => [`${r.type}/${r.id}`, r.attributes ?? {}])), rel = (r: Row, k: string, type: string) => more.get(`${type}/${r.relationships?.[k]?.data?.id}`) ?? {};
  const songs = new Map<string, M.Presentation>(), notes: string[] = [], now = () => library.map(p => songs.get(p.id) ?? p).concat([...songs.values()].filter(p => !library.some(x => x.id === p.id)));
  const items = [...(answer.data ?? [])].sort((a, b) => (a.attributes?.sequence ?? 0) - (b.attributes?.sequence ?? 0)).flatMap((r): Item[] => {
    const a = r.attributes ?? {}, title = text(a.title), was = old?.items.find(i => i.from === r.id), made = (x: Partial<Item>): Item => ({ ...(was ?? { id: M.uuid() }), kind: { header: { _0: title } }, ...x, from: r.id });
    // What the operator put in a place left empty stays there.
    const theirs = was?.kind.presentation && now().some(p => p.id === was.kind.presentation!._0) ? was.kind : undefined;
    if (a.item_type === 'header') return title ? [made({})] : [];
    if (a.item_type !== 'song') { const p = title ? now().find(x => loose(x.name) === loose(title)) : undefined; return title || theirs ? [made({ kind: theirs ?? (p ? { presentation: { _0: p.id } } : { placeholder: { _0: title } }) })] : []; }
    const song = rel(r, 'song', 'Song'), arr = rel(r, 'arrangement', 'Arrangement'), key = rel(r, 'key', 'Key'), name = text(song.title) || title || 'Song', number = text(song.ccli_number), said: string[] = [];
    let p = (theirs && now().find(x => x.id === theirs.presentation!._0)) ?? (number ? now().find(x => x.ccli.songNumber === number) : undefined) ?? now().find(x => loose(x.name) === loose(name));
    const first = p;
    if (!p) {
      if (!text(arr.lyrics)) { notes.push(`${name}: not in the library, and Planning Center has no words for it. Its place is kept in the service.`); return [made({ kind: { placeholder: { _0: name } } })]; }
      p = M.presentation({ name, kind: 'song', groups: parseLyrics(arr.lyrics), ccli: { songNumber: number, author: text(song.author), ...copyright(text(song.copyright)) } });
      said.push("made from Planning Center's words");
    }
    const chart = text(arr.chord_chart);
    if (chart.includes('[') && !p.groups.some(g => g.slides.some(s => s.chords))) {
      const c = attachChords(chart, p), k = keyOf(text(arr.chord_chart_key));
      if (c.groups.some(g => g.slides.some(s => s.chords))) { p = { ...c, ...(k ? { key: k } : {}) }; said.push('chords added'); }
    }
    const k = keyOf(text(key.name) || text(key.starting_key) || text(a.key_name));
    if (k && k !== p.playKey) { p = { ...p, playKey: k }; said.push(`the band's key is ${k}`); }
    // The plan's own order for this Sunday, or else the arrangement's. The song's other arrangements are left alone.
    const order = [a.custom_arrangement_sequence, arr.sequence].find((x): x is string[] => Array.isArray(x) && x.length > 0) ?? [], groups = p.groups;
    const find = (n: string) => groups.find(g => g.name.toLowerCase() === n.toLowerCase()) ?? groups.find(g => loose(g.name) === loose(n)) ?? (/ 1$/.test(n) ? groups.find(g => loose(g.name) === loose(n.slice(0, -2))) : groups.find(g => loose(g.name) === loose(n + ' 1')));
    const ids = order.map(n => find(String(n))?.id), missed = [...new Set(order.filter((_, i) => !ids[i]))], groupIDs = ids.filter((x): x is string => !!x);
    let arrangementID: string | undefined;
    if (groupIDs.length && groupIDs.length >= order.length / 2) {
      const same = p.arrangements.find(x => x.groupIDs.join() === groupIDs.join());
      if (same) arrangementID = same.id;
      else {
        const base = text(arr.name) || 'Planning Center', n = { id: M.uuid(), name: p.arrangements.some(x => x.name === base) ? nextName(base, p.arrangements.map(x => x.name)) : base, groupIDs };
        p = { ...p, arrangements: [...p.arrangements, n] }; arrangementID = n.id; said.push(`the arrangement “${n.name}” added`);
      }
      if (missed.length) said.push(`it has no ${missed.join(' or ')}, so that is left out`);
    } else if (order.length) said.push("its groups don't match the plan's order, so it plays in its usual one");
    if (p !== first) songs.set(p.id, p);
    if (said.length) notes.push(`${p.name}: ${said.join(', ')}.`);
    return [made({ kind: { presentation: { _0: p.id } }, ...(arrangementID ? { arrangementID } : {}) })];
  });
  // Things added here since keep their place after whatever they followed.
  if (old) old.items.forEach((i, n) => {
    if (i.from) return;
    const before = old.items.slice(0, n).reverse().find(x => items.some(y => y.id === x.id)), at = before ? items.findIndex(y => y.id === before.id) + 1 : 0;
    items.splice(at, 0, i);
  });
  return { service: { ...(old ?? { id: M.uuid(), name: about.name }), ...(about.date ? { date: about.date } : {}), items, plan: about.id }, songs: [...songs.values()], notes };
}
export function copyright(s: string) { const m = /^(?:©|\(c\)|copyright)?\s*(?:(\d{4})\s+)?(.*)$/i.exec(s)!; return { copyrightYear: m[1] ?? '', publisher: m[2].trim() }; }
