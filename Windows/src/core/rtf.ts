// The words and first look of an RTF block, which is how ProPresenter keeps slide text.
import { rgba, type RGBA, type HAlign, type TextSpan } from './model.ts';
import { tidy } from './spans.ts';

export interface RTFLook { font?: string; size?: number; bold: boolean; italic: boolean; color?: RGBA; align?: HAlign; under?: boolean; strike?: boolean; raise?: 'up' | 'down' }
export interface RTFText { text: string; raw: string; /** That of most of the words. */ look?: RTFLook; /** Words that look different from the rest. */ spans?: TextSpan[] }

// The bytes 0x80 to 0x9F of Windows-1252, which Latin-1 leaves out.
const CP1252 = '€\u0081‚ƒ„…†‡ˆ‰Š‹Œ\u008dŽ\u008f\u0090‘’“”•–—˜™š›œ\u009džŸ';
const HIDDEN = new Set(['stylesheet', 'info', 'expandedcolortbl', 'pict', 'listtable', 'listoverridetable', 'generator', 'header', 'footer']);

interface State { skip: boolean; table?: 'font' | 'color'; uc: number; look: RTFLook; raised: boolean; fontId?: number }

export function readRTF(data: Uint8Array): RTFText {
  let s = '';
  for (let i = 0; i < data.length; i += 8192) s += String.fromCharCode(...data.subarray(i, i + 8192));
  const runs: { text: string; look: RTFLook }[] = [];
  let out = '', number = '', eat = 0;
  const fonts = new Map<number, string>(), colors: (RGBA | undefined)[] = [];
  let rgb: number[] = [], fontName = '', fontNumber = 0;
  let st: State = { skip: false, uc: 1, look: { bold: false, italic: false }, raised: false };
  const stack: State[] = [];

  const put = (t: string) => {
    if (st.skip) return;
    if (st.table === 'font') { fontName += t; if (t.includes(';')) { fonts.set(fontNumber, fontName.replace(/;.*/, '').trim()); fontName = ''; } return; }
    if (st.table === 'color') { if (t.includes(';')) { colors.push(rgb.length ? rgba((rgb[0] ?? 0) / 255, (rgb[1] ?? 0) / 255, (rgb[2] ?? 0) / 255) : undefined); rgb = []; } return; }
    // A raised verse number would run into its verse once it is no longer raised.
    if (number && !st.raised) { if (/^\S/.test(t)) { out += ' '; runs.push({ text: ' ', look: { ...st.look, font: fonts.get(st.fontId ?? 0) } }); } number = ''; }
    if (st.raised && /^[\d:\-]+$/.test(t)) number += t; else if (st.raised) number = '';
    out += t;
    runs.push({ text: t, look: { ...st.look, font: fonts.get(st.fontId ?? 0) } });
  };

  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (c === '{') { stack.push(st); st = { ...st, look: { ...st.look } }; i++; continue; }
    if (c === '}') { st = stack.pop() ?? st; i++; if (!stack.length) break; continue; }
    if (c !== '\\') { if (c !== '\n' && c !== '\r' && c !== '\0') { if (eat) eat--; else put(c); } i++; continue; }
    const n = s[i + 1];
    if (n === undefined) break;
    if (n === "'") {
      const v = parseInt(s.substr(i + 2, 2), 16);
      i += 4;
      if (eat) eat--; else if (!Number.isNaN(v)) put(v >= 0x80 && v <= 0x9f ? CP1252[v - 0x80] : String.fromCharCode(v));
      continue;
    }
    if (!/[a-zA-Z]/.test(n)) {
      i += 2;
      if (n === '\n' || n === '\r') put('\n'); else if (n === '~') put(' '); else if (n === '_') put('-'); else if (n === '*') st.skip = true;
      else if (n === '\\' || n === '{' || n === '}') { if (eat) eat--; else put(n); }
      continue;
    }
    const m = /^([a-zA-Z]+)(-?\d+)? ?/.exec(s.substr(i + 1, 64))!;
    i += 1 + m[0].length;
    const word = m[1], v = m[2] === undefined ? undefined : parseInt(m[2], 10), on = v !== 0;
    if (HIDDEN.has(word)) { st.skip = true; continue; }
    switch (word) {
      case 'fonttbl': st.table = 'font'; break;
      case 'colortbl': st.table = 'color'; break;
      case 'par': case 'line': put('\n'); break;
      case 'tab': put('\t'); break;
      case 'emdash': put('—'); break;
      case 'endash': put('–'); break;
      case 'lquote': put('‘'); break;
      case 'rquote': put('’'); break;
      case 'ldblquote': put('“'); break;
      case 'rdblquote': put('”'); break;
      case 'bullet': put('•'); break;
      case 'uc': st.uc = v ?? 1; break;
      case 'u': if (v !== undefined) { put(String.fromCharCode(v < 0 ? v + 65536 : v)); eat = st.uc; } break;
      case 'f': if (st.table === 'font') fontNumber = v ?? 0; else st.fontId = v; break;
      case 'red': rgb[0] = v ?? 0; break;
      case 'green': rgb[1] = v ?? 0; break;
      case 'blue': rgb[2] = v ?? 0; break;
      case 'fs': st.look.size = (v ?? 24) / 2; break;
      case 'b': st.look.bold = on; break;
      case 'i': st.look.italic = on; break;
      case 'cf': st.look.color = colors[v ?? 0]; break;
      case 'qc': st.look.align = 'center'; break;
      case 'qr': st.look.align = 'trailing'; break;
      case 'ql': case 'qj': st.look.align = 'leading'; break;
      case 'pard': st.look.align = undefined; break;
      case 'plain': st.look = { bold: false, italic: false, align: st.look.align }; st.raised = false; break;
      case 'super': st.raised = true; st.look.raise = 'up'; break;
      case 'up': st.raised = (v ?? 6) > 0; st.look.raise = st.raised ? 'up' : undefined; break;
      case 'sub': st.look.raise = 'down'; break;
      case 'dn': st.look.raise = (v ?? 6) > 0 ? 'down' : undefined; break;
      case 'nosupersub': st.raised = false; st.look.raise = undefined; break;
      case 'ul': st.look.under = on; break;
      case 'ulnone': st.look.under = false; break;
      case 'strike': st.look.strike = on; break;
    }
  }
  const text = cleanText(out), look = usual(runs);
  return { text, raw: out, look, spans: look && standing(runs, look, text) };
}
const same = (a: RTFLook, b: RTFLook) => JSON.stringify(a) === JSON.stringify(b);
/** The look most of the letters have, or the first of those that tie. */
function usual(runs: { text: string; look: RTFLook }[]): RTFLook | undefined {
  const all: { look: RTFLook; n: number }[] = [];
  for (const r of runs) { const n = r.text.trim().length; if (!n) continue; const a = all.find(x => same(x.look, r.look)); if (a) a.n += n; else all.push({ look: r.look, n }); }
  return all.reduce<(typeof all)[number] | undefined>((a, b) => (a && a.n >= b.n ? a : b), undefined)?.look;
}
const far = (a?: RGBA, b?: RGBA) => { const x = a ?? rgba(0, 0, 0), y = b ?? rgba(0, 0, 0); return Math.max(Math.abs(x.r - y.r), Math.abs(x.g - y.g), Math.abs(x.b - y.b)) > 0.08; };
/** What stands out from the usual look. Sizes a hair apart and another font are leftovers of pasting more often than they are meant. */
function standing(runs: { text: string; look: RTFLook }[], base: RTFLook, text: string): TextSpan[] | undefined {
  const heavy = (l: RTFLook) => l.bold || weightNamed(l.font ?? '') >= 700, k = (l: RTFLook) => (l.size && base.size ? l.size / base.size : 1);
  const spans = runs.map(({ text, look: l }): TextSpan => ({
    text, ...(heavy(l) !== heavy(base) ? { bold: heavy(l) } : {}), ...(l.italic !== base.italic ? { italic: l.italic } : {}), ...(!l.under !== !base.under ? { underline: !!l.under } : {}), ...(!l.strike !== !base.strike ? { strike: !!l.strike } : {}),
    ...(far(l.color, base.color) && l.color ? { color: l.color } : {}), ...(l.raise !== base.raise && l.raise ? { raise: l.raise } : {}), ...(!l.raise && Math.abs(k(l) - 1) >= 0.1 ? { scale: Math.round(k(l) * 100) / 100 } : {}),
  }));
  if (!spans.some(s => s.text.trim() && Object.keys(s).length > 1)) return undefined;
  // The words were cleaned of spaces and marks at the ends of lines. The looks are laid over what is left.
  const out: TextSpan[] = []; let at = 0;
  for (const { text: t, ...l } of spans) for (const c of t.replace(/\r\n?|\u2028|\u2029/g, '\n').replace(/\u00a0/g, ' ')) if (text.startsWith(c, at)) { out.push({ ...(c.trim() ? l : blank(l)), text: c }); at += c.length; } else if (c.trim() && !/[\ufffc\u200b-\u200d\ufeff]/.test(c)) return undefined;
  return at === text.length ? tidy(joined(out)) : undefined;
}
const blank = ({ bold: _, italic: __, color: ___, ...l }: Omit<TextSpan, 'text'>) => l;
/** A space between two words of one look has it too, so that they stay one piece. */
const joined = (l: TextSpan[]) => l.map((s, i) => { if (s.text.trim()) return s; const before = l.slice(0, i).findLast(x => x.text.trim()), after = l.slice(i + 1).find(x => x.text.trim()), look = ({ text: _, ...x }: TextSpan) => JSON.stringify(x); return before && after && look(before) === look(after) ? { ...before, text: s.text } : s; });

export const cleanText = (s: string) => s.replace(/\r\n?|\u2028|\u2029/g, '\n').replace(/\u00a0/g, ' ').replace(/[\ufffc\u200b-\u200d\ufeff]/g, '')
  .split('\n').map(l => l.trim()).join('\n').trim();

export function weightNamed(name: string): number {
  const n = name.toLowerCase().replace(/[\s-]/g, '');
  const table: [string, number][] = [['thin', 100], ['extralight', 200], ['ultralight', 200], ['light', 300], ['medium', 500], ['semibold', 600],
    ['demibold', 600], ['extrabold', 800], ['ultrabold', 800], ['heavy', 900], ['black', 900], ['bold', 700]];
  return table.find(([k]) => n.includes(k))?.[1] ?? 400;
}
