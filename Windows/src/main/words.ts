// The words of documents someone attaches: plain text, Markdown, rich text and Word.
import fs from 'node:fs';
import path from 'node:path';
import { readRTF } from '../core/rtf.ts';
import { openZip } from './zip.ts';

export const WORD_FILES = ['txt', 'md', 'rtf', 'docx', 'csv', 'cho', 'pro', 'chordpro'];
const ENTITY: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const plain = (s: string) => s.replace(/&(?:#x([\da-f]+)|#(\d+)|(\w+));/gi, (all, h, d, n) => (h ? String.fromCodePoint(parseInt(h, 16)) : d ? String.fromCodePoint(Number(d)) : ENTITY[n] ?? all));
export function docxWords(xml: string): string {
  let out = '';
  for (const m of xml.matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>|<w:(tab|br|cr)(?:\s[^>]*)?\/>|<\/w:p>/g)) out += m[1] !== undefined ? plain(m[1]) : m[2] ? (m[2] === 'tab' ? '\t' : '\n') : '\n';
  return out.replace(/\n{3,}/g, '\n\n').trim();
}
export function wordsOf(file: string): { name: string; text: string } {
  const name = path.basename(file), kind = path.extname(file).slice(1).toLowerCase();
  if (!WORD_FILES.includes(kind)) throw new Error(`${name} can't be read here. Text, Markdown, rich text and Word files can.`);
  if (fs.statSync(file).size > 30_000_000) throw new Error(`${name} is too big.`);
  let text: string;
  if (kind === 'docx') {
    let z: ReturnType<typeof openZip>; try { z = openZip(file); } catch { throw new Error(`${name} is damaged, or isn't a Word file.`); }
    try { const e = z.entries.find(x => x.name === 'word/document.xml'); if (!e || e.size > 60_000_000) throw new Error(`${name} isn't a Word file.`); text = docxWords(e.read().toString('utf8')); } finally { z.close(); }
  } else { const b = fs.readFileSync(file); text = b.subarray(0, 5).toString('latin1') === '{\\rtf' ? readRTF(b).text : b[0] === 0xff && b[1] === 0xfe ? b.subarray(2).toString('utf16le') : b.toString('utf8').replace(/^\ufeff/, ''); }
  if (!text.trim()) throw new Error(`${name} has no words in it.`);
  return { name, text };
}
