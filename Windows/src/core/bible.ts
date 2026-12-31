// Scripture: the King James Version from the app's Resources, Bibles that were downloaded, and passages asked for
// online. Finds the references people type ("John 3:16", "1 Cor 13:4-7", "Psalm 23", "Luke 10:38-42; 11:1-4") and
// makes slides of them.
import * as M from './model.ts';

export interface BibleData { abbreviation: string; name?: string; books: { name: string; chapters: string[][] }[] }
export interface Verse { book: number; chapter: number; verse: number; text: string }
export interface Passage { reference: string; verses: Verse[] }
/** Some verses of one chapter; without `to` it runs to the chapter's end. */
export interface Span { book: number; chapter: number; from: number; to?: number }
/** The three letters Bible services know each book by, in the usual order. */
export const BOOK_IDS = 'GEN EXO LEV NUM DEU JOS JDG RUT 1SA 2SA 1KI 2KI 1CH 2CH EZR NEH EST JOB PSA PRO ECC SNG ISA JER LAM EZK DAN HOS JOL AMO OBA JON MIC NAM HAB ZEP HAG ZEC MAL MAT MRK LUK JHN ACT ROM 1CO 2CO GAL EPH PHP COL 1TH 2TH 1TI 2TI TIT PHM HEB JAS 1PE 2PE 1JN 2JN 3JN JUD REV'.split(' ');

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

  /** Which verses a typed reference asks for, by this Bible's chapters. */
  spans(text: string): Span[][] {
    const out: Span[][] = [];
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
      const list: Span[] = [];
      for (let c = chapter; c <= toChapter; c++) {
        const a = c === chapter ? from ?? 1 : 1, n = bk.chapters[c - 1].length;
        if (a < 1 || a > n) throw new Error(`${bk.name} ${c} has ${n} verses.`);
        list.push({ book, chapter: c, from: a, ...(c === toChapter && to !== undefined ? { to } : {}) });
      }
      out.push(list);
      last = v1 !== undefined || last !== undefined ? toChapter : undefined;
    }
    if (!out.length) throw new Error('Type a reference, like John 3:16.');
    return out;
  }

  passages(text: string): Passage[] {
    return this.spans(text).map(l => this.passage(l.flatMap(({ book, chapter, from, to }) => this.data.books[book].chapters[chapter - 1].slice(from - 1, to).map((t, i) => ({ book, chapter, verse: from + i, text: t })))));
  }
  /** A verse some translations leave out, or leave to a note, is left out here too. */
  passage(all: Verse[]): Passage {
    const verses = all.filter(v => v.text.trim());
    if (!verses.length) throw new Error(`The ${this.data.abbreviation} doesn't have that passage.`);
    return { reference: this.reference(verses), verses };
  }

  reference(vs: Verse[]): string {
    const a = vs[0], z = vs[vs.length - 1], bk = this.data.books[a.book], same = a.chapter === z.chapter, name = bk.name === 'Psalms' && same ? 'Psalm' : bk.name;
    if (!same) return `${name} ${a.chapter}:${a.verse}–${z.chapter}:${z.verse}`;
    if (a.verse === 1 && z.verse >= bk.chapters[a.chapter - 1].length && z.verse > 1) return `${name} ${a.chapter}`;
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

// MARK: What Bible services send

const tidy = (s: string) => s.replace(/\s+/g, ' ').replace(/\s+([,;:.?!’”])/g, '$1').trim();

/** A whole translation from bible.helloao.org. Its extra books (the Apocrypha) are left out. */
export function helloAO(raw: any): BibleData {
  const t = raw?.translation, all: any[] = raw?.books ?? [], english = /^en/.test(t?.language ?? 'en');
  const books = BOOK_IDS.map((id, i) => {
    const b = all.find(x => x.id === id), chapters: string[][] = [];
    for (const c of b?.chapters ?? []) {
      const ch = c.chapter ?? c, verses: string[] = [];
      for (const v of ch.content ?? []) if (v.type === 'verse' && v.number > 0) verses[v.number - 1] = tidy([verses[v.number - 1] ?? '', ...(v.content ?? []).map((x: any) => (typeof x === 'string' ? x : typeof x?.text === 'string' ? x.text : ''))].join(' '));
      if (ch.number > 0) chapters[ch.number - 1] = Array.from(verses, x => x ?? '');
    }
    return { name: english ? NAMES[i] : String(b?.commonName ?? b?.name ?? NAMES[i]), chapters: Array.from(chapters, x => x ?? []) };
  });
  if (!books.some(b => b.chapters.length)) throw new Error('That download had no verses in it.');
  return { abbreviation: String(t?.shortName || t?.id || 'Bible'), name: String(t?.englishName || t?.name || ''), books };
}
const NAMES = 'Genesis,Exodus,Leviticus,Numbers,Deuteronomy,Joshua,Judges,Ruth,1 Samuel,2 Samuel,1 Kings,2 Kings,1 Chronicles,2 Chronicles,Ezra,Nehemiah,Esther,Job,Psalms,Proverbs,Ecclesiastes,Song of Solomon,Isaiah,Jeremiah,Lamentations,Ezekiel,Daniel,Hosea,Joel,Amos,Obadiah,Jonah,Micah,Nahum,Habakkuk,Zephaniah,Haggai,Zechariah,Malachi,Matthew,Mark,Luke,John,Acts,Romans,1 Corinthians,2 Corinthians,Galatians,Ephesians,Philippians,Colossians,1 Thessalonians,2 Thessalonians,1 Timothy,2 Timothy,Titus,Philemon,Hebrews,James,1 Peter,2 Peter,1 John,2 John,3 John,Jude,Revelation'.split(',');

/** Words with their verse numbers in brackets, as the ESV service sends them: "[16] For God so loved…". */
export function bracketed(text: string, s: Span): Verse[] {
  const out: Verse[] = [], parts = text.split(/\[(?:(\d+):)?(\d+)\]/);
  // Anything ahead of the first number belongs to the first verse asked for.
  if (tidy(parts[0])) out.push({ book: s.book, chapter: s.chapter, verse: s.from, text: tidy(parts[0]) });
  for (let i = 1; i + 2 < parts.length + 1; i += 3) { const t = tidy(parts[i + 2] ?? ''); if (t) out.push({ book: s.book, chapter: parts[i] ? Number(parts[i]) : s.chapter, verse: Number(parts[i + 1]), text: t }); }
  return out;
}

/** API.Bible's pieces, each marked with its verse. The printed verse numbers are pieces too, and are left out. */
export function apiBible(content: unknown, s: Span): Verse[] {
  const words = new Map<number, string[]>(); let now = s.from;
  const walk = (x: any) => {
    if (Array.isArray(x)) return x.forEach(walk);
    if (!x || typeof x !== 'object') return;
    if (x.name === 'verse') { const n = parseInt(x.attrs?.number, 10); if (n) now = n; return; }
    if (x.type === 'text') {
      const n = parseInt(String(x.attrs?.verseId ?? '').split('-')[0].split('.')[2], 10);
      if (n) now = n;
      const l = words.get(now) ?? []; l.push(String(x.text ?? '')); words.set(now, l);
      return;
    }
    // A heading isn't part of the verse it sits above.
    if (x.name === 'para' && /^(s|ms|mr|r|d|sp)\d*$/.test(x.attrs?.style ?? '')) return;
    // Lines of poetry are pieces of their own, with nothing between their words.
    if (x.items) { walk(x.items); if (x.name === 'para') words.get(now)?.push(' '); }
  };
  walk(content);
  return [...words].map(([verse, l]) => ({ book: s.book, chapter: s.chapter, verse, text: tidy(l.join('')) })).filter(v => v.text && v.verse >= s.from && (s.to === undefined || v.verse <= s.to));
}
