// The Bibles this computer has or can ask for: the King James built in, free ones downloaded from bible.helloao.org,
// and passages of licensed ones from the ESV and API.Bible services, with the church's own key for each.
import { app, net } from 'electron';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { BibleInfo, OnlineBible, ShopBible } from '../core/api.ts';
import { apiBible, Bible, BOOK_IDS, bracketed, helloAO, type Passage, type Span, type Verse } from '../core/bible.ts';
import type * as M from '../core/model.ts';
import { ask, real } from './net.ts';
import { secret } from './secrets.ts';
import { writeWhole } from './store.ts';

const FREE = 'https://bible.helloao.org/api', API = 'https://rest.api.bible/v1';
const SAFE_ID = /^[\w.-]+$/;
const dir = () => path.join(app.getPath('userData'), 'Bibles');
const session = randomUUID();

export class Bibles {
  private open = new Map<string, Bible>();
  private asked = new Map<string, { verses: Verse[]; notice: string }>();
  private deps: { chosen: () => OnlineBible[]; device: () => string };
  constructor(deps: Bibles['deps']) { this.deps = deps; }

  private get kjv() { return this.read('KJV', path.join(__dirname, 'KJV.json')); }
  private read(id: string, file: string) {
    let b = this.open.get(id);
    if (!b) { b = new Bible(JSON.parse(fs.readFileSync(file, 'utf8'))); this.open.set(id, b); }
    return b;
  }

  list(): BibleInfo[] {
    let had: BibleInfo[] = [];
    try { had = (JSON.parse(fs.readFileSync(path.join(dir(), 'list.json'), 'utf8')) as BibleInfo[]).filter(b => fs.existsSync(path.join(dir(), `${b.id}.json`))); } catch { /* none downloaded */ }
    return [{ id: 'KJV', abbreviation: 'KJV', name: 'King James Version', from: 'built in' }, ...had,
      ...(secret('esv') ? [{ id: 'esv:', abbreviation: 'ESV', name: 'English Standard Version', from: 'online' as const }] : []),
      ...(secret('apibible') ? this.deps.chosen().map(b => ({ id: `api:${b.id}`, abbreviation: b.abbreviation, name: b.name, from: 'online' as const })) : [])];
  }

  /** Every translation that can be downloaded free. */
  async shop(): Promise<ShopBible[]> {
    const r = await ask('The Bible library', `${FREE}/available_translations.json`, {}, 30_000);
    return (r.translations ?? []).filter((t: any) => SAFE_ID.test(t.id)).map((t: any) => ({ id: t.id, abbreviation: t.shortName || t.id, name: t.englishName || t.name, language: t.languageEnglishName || t.languageName || t.language || '', license: t.license?.publicDomain ? 'Public domain' : t.licenseUrl || '' }));
  }
  async download(b: ShopBible) {
    if (!SAFE_ID.test(b.id)) throw new Error('Not allowed');
    const data = helloAO(await ask('The Bible library', `${FREE}/${b.id}/complete.json`, {}, 180_000));
    fs.mkdirSync(dir(), { recursive: true });
    writeWhole(path.join(dir(), `${b.id}.json`), JSON.stringify({ ...data, abbreviation: b.abbreviation, name: b.name }));
    const list = this.list().filter(x => x.from === 'downloaded' && x.id !== b.id);
    writeWhole(path.join(dir(), 'list.json'), JSON.stringify([...list, { id: b.id, abbreviation: b.abbreviation, name: b.name, from: 'downloaded' }]));
    this.open.delete(b.id);
  }
  remove(id: string) { if (!SAFE_ID.test(id) || id === 'KJV') return; fs.rmSync(path.join(dir(), `${id}.json`), { force: true }); this.open.delete(id); }

  /** What the church's API.Bible key can use. */
  async online(): Promise<OnlineBible[]> {
    const r = await ask('API.Bible', `${API}/bibles?language=eng`, { 'api-key': this.key('apibible') });
    const all: OnlineBible[] = (r.data ?? []).map((b: any) => ({ id: b.id, abbreviation: b.abbreviationLocal || b.abbreviation || '', name: b.nameLocal || b.name || '' }));
    return all.filter((b, i) => all.findIndex(x => x.id === b.id) === i).sort((a, b) => a.name.localeCompare(b.name));
  }
  private key(k: 'esv' | 'apibible') {
    const v = secret(k);
    if (!v) throw new Error(`Add your ${k === 'esv' ? 'ESV' : 'API.Bible'} key in Settings, Bibles first.`);
    return v;
  }

  async scripture(id: string, text: string, numbers: boolean): Promise<M.Presentation> {
    const info = this.list().find(b => b.id === id);
    if (!info) throw new Error("That Bible isn't on this computer any more. Choose another.");
    if (info.from !== 'online') { const b = id === 'KJV' ? this.kjv : this.read(id, path.join(dir(), `${id}.json`)); return b.presentation(b.passages(text), 220, numbers); }
    // The words come from the service; the King James says how many chapters and verses there are to ask for.
    const b = new Bible({ ...this.kjv.data, abbreviation: info.abbreviation }), ps: Passage[] = []; let notice = '';
    const lists = b.spans(text), n = lists.flat().reduce((t, s) => t + (s.to ?? this.kjv.data.books[s.book].chapters[s.chapter - 1].length) - s.from + 1, 0);
    if (n > 200) throw new Error(`That is ${n} verses. The ${info.abbreviation} can be asked for 200 at a time.`);
    for (const l of lists) { const got = await Promise.all(l.map(s => this.fetch(id, s))); ps.push(b.passage(got.flatMap(g => g.verses))); notice ||= got[0].notice; }
    const p = b.presentation(ps, 220, numbers), first = p.groups[0]?.slides[0];
    // The publisher's notice goes with the words.
    if (first && notice) first.notes += `\n\n${notice}`;
    return p;
  }

  private async fetch(id: string, s: Span) {
    const key = `${id}|${s.book}|${s.chapter}|${s.from}|${s.to ?? ''}`, had = this.asked.get(key);
    if (had) return had;
    const got = id === 'esv:' ? await this.esv(s) : await this.api(id.slice(4), s);
    this.asked.set(key, got);
    // Only the last few are kept, and none after the app closes, as the publishers ask.
    if (this.asked.size > 40) this.asked.delete(this.asked.keys().next().value!);
    return got;
  }
  private async esv(s: Span) {
    const end = s.to ?? 0, name = this.kjv.data.books[s.book].name, one = this.kjv.data.books[s.book].chapters.length === 1, whole = s.from === 1 && !end;
    const q = whole ? `${name}${one ? '' : ` ${s.chapter}`}` : `${name} ${s.chapter}:${s.from}-${end || this.kjv.data.books[s.book].chapters[s.chapter - 1].length}`;
    const r = await ask('The ESV service', `https://api.esv.org/v3/passage/text/?${new URLSearchParams({ q, 'include-passage-references': 'false', 'include-footnotes': 'false', 'include-headings': 'false', 'include-short-copyright': 'false', 'include-selahs': 'false', 'indent-poetry': 'false', 'indent-paragraphs': '0' })}`, { authorization: `Token ${this.key('esv')}` });
    return { verses: bracketed((r.passages ?? []).join(' '), s), notice: 'Scripture quotations are from the ESV® Bible (The Holy Bible, English Standard Version®), © 2001 by Crossway, a publishing ministry of Good News Publishers. Used by permission. All rights reserved. www.esv.org' };
  }
  private async api(bible: string, s: Span) {
    const at = `${BOOK_IDS[s.book]}.${s.chapter}`, whole = s.from === 1 && !s.to, end = s.to ?? this.kjv.data.books[s.book].chapters[s.chapter - 1].length;
    const r = await ask('API.Bible', `${API}/bibles/${encodeURIComponent(bible)}/${whole ? `chapters/${at}` : `passages/${at}.${s.from}-${at}.${end}`}?content-type=json&include-notes=false&include-titles=false&include-chapter-numbers=false&include-verse-numbers=true&include-verse-spans=false`, { 'api-key': this.key('apibible') });
    // The service asks to be told, without names, that its words were shown.
    if (r.meta?.fumsToken) void net.fetch(real(`https://fums.api.bible/f3?${new URLSearchParams({ t: r.meta.fumsToken, dId: this.deps.device(), sId: session })}`)).catch(() => {});
    return { verses: apiBible(typeof r.data?.content === 'string' ? JSON.parse(r.data.content) : r.data?.content, s), notice: String(r.data?.copyright ?? '').trim() };
  }
}
