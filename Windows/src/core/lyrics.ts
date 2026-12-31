// Pasted lyrics to groups and slides. A line in brackets, or a line that is only a known section name, starts a
// group; a blank line starts a new slide.
import { group, groupColor, textSlide, type SlideGroup, ordered, plainText, type Presentation, type Slide, element } from './model.ts';

const WORDS = ['verse', 'chorus', 'pre-chorus', 'prechorus', 'pre chorus', 'bridge', 'tag', 'intro', 'outro', 'ending', 'interlude',
  'instrumental', 'vamp', 'refrain', 'turnaround', 'title', 'hook'];

const capitalized = (s: string) => s.toLowerCase().replace(/(^|[\s-])(\p{L})/gu, (_, a, b) => a + b.toUpperCase());

export function sectionName(line: string): string | undefined {
  let t = line.trim();
  if (t.startsWith('[') && t.endsWith(']')) return t.slice(1, -1).trim();
  if (t.endsWith(':')) t = t.slice(0, -1);
  const lower = t.toLowerCase();
  for (const w of WORDS) {
    if (lower !== w && !lower.startsWith(w + ' ')) continue;
    if (/^[\dx ]*$/.test(lower.slice(w.length).trim())) return capitalized(t);
  }
  return undefined;
}

export function parseLyrics(text: string, linesPerSlide = 0): SlideGroup[] {
  const groups: SlideGroup[] = [];
  let current: SlideGroup | undefined;
  let stanza: string[] = [];
  const flushStanza = () => {
    if (!stanza.length) return;
    current ??= group({ name: 'Verse 1' });
    const step = linesPerSlide > 0 ? linesPerSlide : stanza.length;
    for (let i = 0; i < stanza.length; i += step) current.slides.push(textSlide(stanza.slice(i, i + step).join('\n')));
    stanza = [];
  };
  const flushGroup = () => { flushStanza(); if (current?.slides.length) groups.push(current); current = undefined; };
  for (const raw of text.replace(/\r\n?/g, '\n').split('\n')) {
    const line = raw.trim();
    const name = sectionName(line);
    if (name !== undefined) { flushGroup(); current = group({ name, color: groupColor(name) }); }
    else if (!line) flushStanza();
    else stanza.push(line);
  }
  flushGroup();
  // The same section with the same words twice is one group; an arrangement repeats it.
  const out: SlideGroup[] = [];
  const words = (g: SlideGroup) => g.slides.map(plainText).join('\u0000');
  for (const g of groups) if (!out.some(o => o.name === g.name && words(o) === words(g))) out.push(g);
  return out;
}

/** The groups as text to edit: the opposite of parseLyrics. */
export const lyricsText = (p: Presentation) =>
  p.groups.map(g => `[${g.name}]\n` + g.slides.map(plainText).join('\n\n')).join('\n\n');

/**
 * Edited text back onto a presentation. A slide whose words are unchanged stays the same slide, with its media,
 * notes, chords and layout; a changed one keeps everything but its words when it is still at the same place in
 * its group. Groups are matched by name, so arrangements keep working.
 */
export function applyLyrics(p: Presentation, text: string): Presentation {
  const parsed = parseLyrics(text);
  const free = [...p.groups];
  const groups = parsed.map(g => {
    const at = free.findIndex(o => o.name === g.name);
    const old = at >= 0 ? free.splice(at, 1)[0] : undefined;
    if (!old) return g;
    const taken = new Set<string>();
    const exact = g.slides.map(s => {
      const hit = old.slides.find(o => !taken.has(o.id) && plainText(o) === plainText(s));
      if (hit) taken.add(hit.id);
      return hit;
    });
    const slides = g.slides.map((s, i) => {
      if (exact[i]) return exact[i]!;
      const was = old.slides[i];
      if (!was || taken.has(was.id)) return s;
      taken.add(was.id);
      return reworded(was, plainText(s));
    });
    return { ...old, slides };
  });
  // A slide with no words can't be written as text, so its group would lose it: keep those where they were.
  for (const g of groups) {
    const old = p.groups.find(o => o.id === g.id);
    old?.slides.forEach((s, i) => { if (!plainText(s).trim() && !g.slides.some(x => x.id === s.id)) g.slides.splice(Math.min(i, g.slides.length), 0, s); });
  }
  const wordless = p.groups.filter(g => !groups.some(x => x.id === g.id) && g.slides.length > 0 && g.slides.every(s => !plainText(s).trim()));
  for (const g of wordless) groups.splice(Math.min(p.groups.indexOf(g), groups.length), 0, g);
  const ids = new Set(groups.map(g => g.id));
  return { ...p, groups, arrangements: p.arrangements.map(a => ({ ...a, groupIDs: a.groupIDs.filter(id => ids.has(id)) })) };
}

/** A slide with new words in its first text box. Chords belong to the old words, so they go. */
export function reworded(s: Slide, text: string): Slide {
  const i = s.elements.findIndex(e => e.kind === 'text');
  const { chords: _, ...rest } = s;
  if (i < 0) return { ...rest, elements: [...s.elements, element({ text })] };
  const texts = s.elements.filter(e => e.kind === 'text');
  const { spans: __, ...box } = s.elements[i];
  // Several text boxes read as one block in the editor; the edited block goes in the first and the rest go.
  return { ...rest, elements: s.elements.map((e, k) => (k === i ? { ...box, text } : e)).filter((e, k) => k === i || !(texts.length > 1 && e.kind === 'text')) };
}

export const slideCount = (p: Presentation) => ordered(p).length;
