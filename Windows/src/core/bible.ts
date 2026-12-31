// Scripture built in: the King James Version from the app's Resources. Finds the references people type
// ("John 3:16", "1 Cor 13:4-7", "Psalm 23", "Luke 10:38-42; 11:1-4") and makes slides of them.
import * as M from './model.ts';

export interface BibleData { abbreviation: string; books: { name: string; chapters: string[][] }[] }
interface Verse { book: number; chapter: number; verse: number; text: string }
export interface Passage { reference: string; verses: Verse[] }

// Short forms that aren't the only book starting that way.
const ALIASES: Record<string, string> = {
  dt: 'Deuteronomy', jdg: 'Judges', judg: 'Judges', ps: 'Psalms', pss: 'Psalms', prv: 'Proverbs', qoh: 'Ecclesiastes', sos: 'Song of Solomon', songofsongs: 'Song of Solomon',
  canticles: 'Song of Solomon', mt: 'Matthew', mk: 'Mark', mrk: 'Mark', lk: 'Luke', jn: 'John', jhn: 'John', phil: 'Philippians', php: 'Philippians', phm: 'Philemon',
  jas: 'James', jude: 'Jude', jon: 'Jonah', revelations: 'Revelation', apoc: 'Revelation', ex: 'Exodus', eze: 'Ezekiel', zeph: 'Zephaniah', hab: 'Habakkuk',
  '1kgs': '1 Kings', '2kgs': '2 Kings', '1jn': '1 John', '2jn': '2 John', '3jn': '3 John',
};
const key = (s: string) => {
  let t = s.toLowerCase();
  for (const [w, n] of [['iii ', '3'], ['ii ', '2'], ['i ', '1'], ['first ', '1'], ['second ', '2'], ['third ', '3']]) if (t.startsWith(w)) t = n + t.slice(w.length);
  return t.replace(/[^a-z0-9]/g, '');
};

export class Bible {
  data: BibleData;
  constructor(d: BibleData) {
    // The source sets a space before some punctuation ("the LORD , all").
    this.data = { ...d, books: d.books.map(b => ({ ...b, chapters: b.chapters.map(c => c.map(v => v.replace(/\s+([,;:.?!])/g, '$1'))) })) };
  }

  private book(name: string): number {
    const k = key(name), books = this.data.books;
    const exact = books.findIndex(b => b.name === ALIASES[k] || key(b.name) === k);
    if (exact >= 0) return exact;
    const starts = books.map((b, i) => (key(b.name).startsWith(k) ? i : -1)).filter(i => i >= 0);
    if (starts.length === 1) return starts[0];
    throw new Error(starts.length ? `"${name}" could be ${starts.map(i => books[i].name).join(' or ')}.` : `There's no book called ${name}.`);
  }

  passages(text: string): Passage[] {
    const out: Passage[] = [];
    let book: number | undefined, last: number | undefined;
    for (const part of text.replace(/[–—]/g, '-').split(';').map(s => s.trim()).filter(Boolean)) {
      const m = /^((?:[1-3]\s*)?[A-Za-z][A-Za-z .]*?)?\s*(\d+)(?:\s*:\s*(\d+))?(?:\s*-\s*(\d+)(?:\s*:\s*(\d+))?)?$/.exec(part);
      if (!m) throw new Error(`I couldn't read "${part}" as a reference. Try "John 3:16" or "Psalm 23".`);
      if (m[1]) { book = this.book(m[1]); last = undefined; }
      if (book === undefined) throw new Error(`"${part}" needs a book name.`);
      const bk = this.data.books[book], [n1, v1, n2, v2] = m.slice(2, 6).map(x => (x ? parseInt(x, 10) : undefined));
      let chapter = n1!, from = v1, toChapter = chapter, to: number | undefined;
      if (v1 !== undefined) { if (v2 !== undefined) { toChapter = n2!; to = v2; } else to = n2 ?? v1; }
      // "28-30" after "Matthew 11:25" is verses in the same chapter; a one-chapter book has only verses.
      else if ((!m[1] && last !== undefined) || bk.chapters.length === 1) { chapter = toChapter = last ?? 1; from = n1; to = n2 ?? n1; }
      else if (n2 !== undefined) toChapter = n2;
      if (!bk.chapters[chapter - 1]) throw new Error(`${bk.name} has ${bk.chapters.length} chapter${bk.chapters.length === 1 ? '' : 's'}.`);
      toChapter = Math.min(toChapter, bk.chapters.length);
      if (toChapter < chapter || (toChapter === chapter && to !== undefined && to < (from ?? 1))) throw new Error(`"${part}" runs backwards.`);
      const verses: Verse[] = [];
      for (let c = chapter; c <= toChapter; c++) {
        const ch = bk.chapters[c - 1], a = c === chapter ? from ?? 1 : 1, z = Math.min(c === toChapter ? to ?? ch.length : ch.length, ch.length);
        if (a < 1 || a > ch.length) throw new Error(`${bk.name} ${c} has ${ch.length} verses.`);
        for (let v = a; v <= z; v++) verses.push({ book, chapter: c, verse: v, text: ch[v - 1] });
      }
      out.push({ reference: this.reference(verses), verses });
      last = v1 !== undefined || last !== undefined ? toChapter : undefined;
    }
    if (!out.length) throw new Error('Type a reference, like John 3:16.');
    return out;
  }

  reference(vs: Verse[]): string {
    const a = vs[0], z = vs[vs.length - 1], bk = this.data.books[a.book], same = a.chapter === z.chapter, name = bk.name === 'Psalms' && same ? 'Psalm' : bk.name;
    if (!same) return `${name} ${a.chapter}:${a.verse}–${z.chapter}:${z.verse}`;
    if (a.verse === 1 && z.verse === bk.chapters[a.chapter - 1].length && z.verse > 1) return `${name} ${a.chapter}`;
    return `${name} ${a.chapter}:${a.verse}${a.verse === z.verse ? '' : `–${z.verse}`}`;
  }

  /** Whole verses filling each slide to about `max` characters; a longer verse is split at a sentence or clause. */
  slides(p: Passage, max = 220, numbers = false): { text: string; label: string }[] {
    const out: { text: string; label: string }[] = [];
    let cur: string[] = [], verses: Verse[] = [];
    const flush = () => { if (cur.length) out.push({ text: cur.join(' '), label: this.reference(verses) }); cur = []; verses = []; };
    for (const v of p.verses) {
      const shown = numbers ? `${v.verse} ${v.text}` : v.text;
      if (shown.length > max) { flush(); for (const piece of split(shown, max)) out.push({ text: piece, label: this.reference([v]) }); continue; }
      if (cur.join(' ').length + shown.length + 1 > max) flush();
      cur.push(shown); verses.push(v);
    }
    flush();
    return out;
  }

  presentation(ps: Passage[], max = 220, numbers = false): M.Presentation {
    const abbr = this.data.abbreviation;
    return M.presentation({
      name: `${ps.map(p => p.reference).join('; ')} (${abbr})`, kind: 'scripture',
      groups: ps.map(p => ({
        name: p.reference, color: M.groupColor('Scripture'),
        slides: this.slides(p, max, numbers).map((s, i) => ({ ...M.textSlide(`${s.text}\n${s.label} ${abbr}`, s.label), notes: i ? '' : p.verses.map(v => `${v.verse} ${v.text}`).join(' ') })),
      })),
    });
  }
}

function split(s: string, max: number): string[] {
  const parts: string[] = [];
  let rest = s;
  while (rest.length > max) {
    const w = rest.slice(0, max);
    let cut = Math.max(...'.;:?!'.split('').map(c => w.lastIndexOf(c)));
    if (cut < max / 4) cut = w.lastIndexOf(',');
    if (cut < max / 4) cut = w.lastIndexOf(' ');
    if (cut <= 0) cut = max - 1;
    parts.push(rest.slice(0, cut + 1).trim());
    rest = rest.slice(cut + 1);
  }
  if (rest.trim()) parts.push(rest.trim());
  return parts;
}
