// The words and first look of an RTF block, which is how ProPresenter keeps slide text.
import { rgba, type RGBA, type HAlign } from './model.ts';

export interface RTFLook { font?: string; size?: number; bold: boolean; italic: boolean; color?: RGBA; align?: HAlign }
export interface RTFText { text: string; raw: string; look?: RTFLook }

// The bytes 0x80 to 0x9F of Windows-1252, which Latin-1 leaves out.
const CP1252 = '€\u0081‚ƒ„…†‡ˆ‰Š‹Œ\u008dŽ\u008f\u0090‘’“”•–—˜™š›œ\u009džŸ';
const HIDDEN = new Set(['stylesheet', 'info', 'expandedcolortbl', 'pict', 'listtable', 'listoverridetable', 'generator', 'header', 'footer']);

interface State { skip: boolean; table?: 'font' | 'color'; uc: number; look: RTFLook; raised: boolean; fontId?: number }

export function readRTF(data: Uint8Array): RTFText {
  let s = '';
  for (let i = 0; i < data.length; i += 8192) s += String.fromCharCode(...data.subarray(i, i + 8192));
  let out = '', look: RTFLook | undefined, number = '', eat = 0;
  const fonts = new Map<number, string>(), colors: (RGBA | undefined)[] = [];
  let rgb: number[] = [], fontName = '', fontNumber = 0;
  let st: State = { skip: false, uc: 1, look: { bold: false, italic: false }, raised: false };
  const stack: State[] = [];

  const put = (t: string) => {
    if (st.skip) return;
    if (st.table === 'font') { fontName += t; if (t.includes(';')) { fonts.set(fontNumber, fontName.replace(/;.*/, '').trim()); fontName = ''; } return; }
    if (st.table === 'color') { if (t.includes(';')) { colors.push(rgb.length ? rgba((rgb[0] ?? 0) / 255, (rgb[1] ?? 0) / 255, (rgb[2] ?? 0) / 255) : undefined); rgb = []; } return; }
    // A raised verse number would run into its verse once it is no longer raised.
    if (number && !st.raised) { if (/^\S/.test(t)) out += ' '; number = ''; }
    if (st.raised && /^[\d:\-]+$/.test(t)) number += t; else if (st.raised) number = '';
    out += t;
    if (!look && t.trim()) look = { ...st.look, font: fonts.get(st.fontId ?? 0) };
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
      case 'super': st.raised = true; break;
      case 'up': st.raised = (v ?? 6) > 0; break;
      case 'nosupersub': st.raised = false; break;
    }
  }
  return { text: cleanText(out), raw: out, look };
}

export const cleanText = (s: string) => s.replace(/\r\n?|\u2028|\u2029/g, '\n').replace(/\u00a0/g, ' ').replace(/[\ufffc\u200b-\u200d\ufeff]/g, '')
  .split('\n').map(l => l.trim()).join('\n').trim();

export function weightNamed(name: string): number {
  const n = name.toLowerCase().replace(/[\s-]/g, '');
  const table: [string, number][] = [['thin', 100], ['extralight', 200], ['ultralight', 200], ['light', 300], ['medium', 500], ['semibold', 600],
    ['demibold', 600], ['extrabold', 800], ['ultrabold', 800], ['heavy', 900], ['black', 900], ['bold', 700]];
  return table.find(([k]) => n.includes(k))?.[1] ?? 400;
}
