// Chords for the stage: words with [chord] marks, moved to the key the band plays in, or shown as numbers.
import type { Presentation } from './model.ts';

export interface Segment { chord?: string; text: string }
/** "[G]Amazing [D]grace" to (G, "Amazing "), (D, "grace"). */
export function segments(line: string): Segment[] {
  const out: Segment[] = [];
  let at = 0, chord: string | undefined;
  for (const m of line.matchAll(/\[([^\]]*)\]/g)) {
    const text = line.slice(at, m.index);
    if (chord !== undefined || text) out.push({ chord, text });
    chord = m[1]; at = m.index! + m[0].length;
  }
  const text = line.slice(at);
  if (chord !== undefined || text) out.push({ chord, text });
  return out;
}

/** Chords by their place in the words. */
export function chordPlaces(marked: string): { text: string; places: { at: number; chord: string }[] } {
  let text = '', from = 0;
  const places: { at: number; chord: string }[] = [];
  for (const m of marked.matchAll(/\[([^\]\n]*)\]/g)) { text += marked.slice(from, m.index); from = m.index! + m[0].length; places.push({ at: text.length, chord: m[1] }); }
  return { text: text + marked.slice(from), places };
}
export function markChords(text: string, places: { at: number; chord: string }[]): string | undefined {
  let out = '', from = 0;
  const put = [...places].filter(p => p.chord.trim()).sort((a, b) => a.at - b.at);
  for (const p of put) { const at = Math.min(Math.max(p.at, from), text.length); out += text.slice(from, at) + `[${p.chord.trim()}]`; from = at; }
  return put.length ? out + text.slice(from) : undefined;
}
/** The same chords over changed words: what comes before and after the change keeps its place. */
export function moveChords(marked: string, next: string): string | undefined {
  const { text, places } = chordPlaces(marked);
  if (!next.trim()) return undefined;
  let a = 0, z = 0;
  while (a < text.length && a < next.length && text[a] === next[a]) a++;
  while (z < text.length - a && z < next.length - a && text[text.length - 1 - z] === next[next.length - 1 - z]) z++;
  return markChords(next, places.map(p => ({ ...p, at: p.at <= a ? p.at : p.at >= text.length - z ? p.at + next.length - text.length : Math.min(p.at, next.length - z) })));
}

const PC: Record<string, number> = { C: 0, 'B#': 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, Fb: 4, 'E#': 5, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11, Cb: 11 };
const SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'], FLAT = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
const SHARP_KEYS = new Set([7, 2, 9, 4, 11, 6]);
const DEGREES = ['1', 'b2', '2', 'b3', '3', '4', '#4', '5', 'b6', '6', 'b7', '7'];
export const KEYS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];

function parse(s: string) {
  const m = /^([A-G][#b]?)(.*?)(?:\/([A-G][#b]?))?$/.exec(s.trim());
  return m && PC[m[1]] !== undefined ? { root: m[1], quality: m[2], bass: m[3] as string | undefined } : undefined;
}
const tonic = (key: string) => { const minor = key.trim().endsWith('m'), pc = PC[key.trim().replace(/m$/, '')]; return pc === undefined ? undefined : { pc, minor }; };

export function transpose(s: string, from: string, to: string): string {
  const c = parse(s), a = tonic(from), b = tonic(to);
  if (!c || !a || !b) return s;
  const shift = (b.pc - a.pc + 12) % 12, names = SHARP_KEYS.has(b.minor ? (b.pc + 3) % 12 : b.pc) ? SHARP : FLAT;
  const move = (n: string) => names[(PC[n] + shift) % 12];
  return move(c.root) + c.quality + (c.bass ? '/' + move(c.bass) : '');
}
export function nashville(s: string, key: string): string {
  const c = parse(s), k = tonic(key);
  if (!c || !k) return s;
  const home = k.minor ? (k.pc + 3) % 12 : k.pc, deg = (n: string) => DEGREES[(PC[n] - home + 12) % 12];
  return deg(c.root) + c.quality + (c.bass ? '/' + deg(c.bass) : '');
}

/** The major key a chart's chords fit best, for charts that don't say. */
export function guessKey(lines: string[]): string | undefined {
  const chords = lines.flatMap(segments).map(s => s.chord && parse(s.chord)).filter((c): c is NonNullable<ReturnType<typeof parse>> => !!c);
  if (!chords.length) return undefined;
  const scale: Record<number, boolean> = { 0: false, 2: true, 4: true, 5: false, 7: false, 9: true, 11: true };
  const minor = (c: { quality: string }) => c.quality.startsWith('m') && !c.quality.startsWith('maj');
  let best = 0, top = -1;
  for (let k = 0; k < 12; k++) {
    let score = 0;
    for (const c of chords) {
      const d = (PC[c.root] - k + 12) % 12;
      if (scale[d] === undefined) continue;
      score += 1 + (scale[d] === minor(c) ? 1 : 0) + (d === 0 && !minor(c) ? 0.5 : 0);
    }
    if (score > top) { top = score; best = k; }
  }
  const f = chords[0], r = PC[f.root];
  if (minor(f) && (r - best + 12) % 12 === 9 && chords.filter(c => PC[c.root] === r && minor(c)).length > chords.filter(c => PC[c.root] === best && !minor(c)).length) return f.root + 'm';
  return (SHARP_KEYS.has(best) ? SHARP : FLAT)[best];
}
export const chartKey = (p: Presentation) => p.key ?? guessKey(p.groups.flatMap(g => g.slides.flatMap(s => (s.chords ?? '').split('\n'))));

export const stageChords = (marked: string, from: string | undefined, to: string | undefined, numbers: boolean): Segment[][] =>
  marked.split('\n').map(line => segments(line).map(s => {
    let c = s.chord;
    if (c && from && to && from !== to) c = transpose(c, from, to);
    if (c && numbers && (to ?? from)) c = nashville(c, (to ?? from)!);
    return { chord: c, text: s.text };
  }));

/** Lines a chart's chords up with a song's slides, ignoring case, punctuation and spacing. */
export function attachChords(chart: string, p: Presentation): Presentation {
  const norm = (c: string) => (/[\p{L}\p{N}]/u.test(c) ? c.toLowerCase() : '');
  let stream = '', key: string | undefined;
  const before = new Map<number, string[]>(), after = new Map<number, string[]>(), used: string[] = [];
  const add = (m: Map<number, string[]>, i: number, c: string[]) => m.set(i, [...(m.get(i) ?? []), ...c]);
  for (const raw of chart.replace(/\r\n?/g, '\n').split('\n')) {
    const line = raw.trim(), k = /^\{\s*(?:k|key)\s*:\s*([^}]+)\}/i.exec(line);
    if (k) key = k[1].trim();
    if (!line || /^[{#|]/.test(line) || line.startsWith('[|') || !line.replace(/\[[^\]]*\]/g, '').trim()) continue;
    used.push(line);
    let wait: string[] = [];
    for (const s of segments(line)) {
      if (s.chord) wait.push(s.chord);
      for (const ch of s.text) { if (!norm(ch)) continue; if (wait.length) { add(before, stream.length, wait); wait = []; } stream += norm(ch).slice(0, 1); }
    }
    if (wait.length && stream) add(after, stream.length - 1, wait);
  }
  let cursor = 0;
  const groups = p.groups.map(g => ({
    ...g, slides: g.slides.map(s => {
      const box = s.elements.find(e => e.kind === 'text' && !e.layerID && !e.shows);
      if (!box) return s;
      let any = false;
      const marked = box.text.split('\n').map(line => {
        const letters = [...line].map(norm).map(c => c.slice(0, 1)).join('');
        if (letters.length < 3) return line;
        let at = stream.indexOf(letters, cursor);
        if (at < 0) at = stream.indexOf(letters);
        if (at < 0) return line;
        cursor = at + letters.length;
        let out = '', n = 0;
        for (const ch of line) {
          if (!norm(ch)) { out += ch; continue; }
          for (const c of before.get(at + n) ?? []) { out += `[${c}]`; any = true; }
          out += ch;
          for (const c of after.get(at + n) ?? []) { out += ` [${c}]`; any = true; }
          n++;
        }
        return out;
      }).join('\n');
      return any ? { ...s, chords: marked } : s;
    }),
  }));
  const found = key ?? guessKey(used);
  return { ...p, groups, ...(found ? { key: found } : {}) };
}
