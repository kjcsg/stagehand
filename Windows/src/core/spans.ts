// Words in one box that don't all look the same: a word in bold, a name in color, a raised verse number.
import type { SlideElement, TextSpan } from './model.ts';

export type Look = Omit<TextSpan, 'text'>;
const look = ({ text: _, ...l }: TextSpan): Look => l;
const alike = (a: Look, b: Look) => JSON.stringify(Object.entries(a).sort()) === JSON.stringify(Object.entries(b).sort());

/** Pieces that look the same as one, without empty ones. Undefined when nothing stands out. */
export function tidy(l: TextSpan[]): TextSpan[] | undefined {
  const out: TextSpan[] = [];
  for (const s of l) {
    if (!s.text) continue;
    const t = Object.fromEntries(Object.entries(s).filter(([, v]) => v !== undefined)) as unknown as TextSpan, last = out.at(-1);
    if (last && alike(look(last), look(t))) out[out.length - 1] = { ...last, text: last.text + t.text }; else out.push(t);
  }
  return out.some(s => Object.keys(s).length > 1) ? out : undefined;
}
/** The pieces of a text. Ones made for other words don't count. */
export const pieces = (text: string, spans?: TextSpan[]): TextSpan[] => (spans?.length && spans.map(s => s.text).join('') === text ? spans : [{ text }]);
function cut(l: TextSpan[], from: number, to: number): TextSpan[] {
  let at = 0;
  return l.flatMap(s => { const a = Math.max(0, from - at), b = Math.min(s.text.length, to - at); at += s.text.length; return b > a ? [{ ...s, text: s.text.slice(a, b) }] : []; });
}

/** New words in place of old ones: what wasn't touched keeps its look, and what was typed takes the look of what it was typed after. */
export function respan(was: string, spans: TextSpan[] | undefined, now: string): TextSpan[] | undefined {
  const l = pieces(was, spans);
  if (l.length < 2 && Object.keys(l[0] ?? {}).length < 2) return undefined;
  const most = Math.min(was.length, now.length); let a = 0, b = 0;
  while (a < most && was[a] === now[a]) a++;
  while (b < most - a && was[was.length - 1 - b] === now[now.length - 1 - b]) b++;
  // Taking out "two " and taking out "wo t" can leave the same words. Whole words are what people take out.
  if (a + b === now.length) for (let k = a; k > 0 && was[k - 1] === was[k - 1 + was.length - now.length]; k--) if (!was[k - 2]?.trim()) { b += a - k + 1; a = k - 1; break; }
  const end = was.length - b, over = cut(l, a, end), before = cut(l, 0, a), after = cut(l, end, was.length), typed = now.slice(a, now.length - b);
  // Typed over some words, it looks as they did. Otherwise it goes on from the letter before it, unless a new line was begun there.
  const like = over[0] ?? (before.at(-1)?.text.endsWith('\n') ? after[0] : undefined) ?? before.at(-1) ?? after[0];
  return tidy([...before, ...(typed ? [{ ...(like ? look(like) : {}), text: typed }] : []), ...after]);
}

/** The look of part of the words changed. An undefined value takes that part of the look away. */
export const dress = (text: string, spans: TextSpan[] | undefined, from: number, to: number, x: Partial<Look>): TextSpan[] | undefined => {
  const l = pieces(text, spans);
  return tidy([...cut(l, 0, from), ...cut(l, from, to).map(s => ({ ...s, ...x })), ...cut(l, to, text.length)]);
};
/** Everything special about part of the words taken away. */
export const undress = (text: string, spans: TextSpan[] | undefined, from: number, to: number): TextSpan[] | undefined => {
  const l = pieces(text, spans);
  return tidy([...cut(l, 0, from), { text: text.slice(from, to) }, ...cut(l, to, text.length)]);
};
/** What all of these words have in common. */
export function lookAt(text: string, spans: TextSpan[] | undefined, from: number, to: number): Look {
  const l = cut(pieces(text, spans), from, Math.max(to, from + 1)).filter((s, _, all) => s.text.trim() || all.length === 1), [first, ...rest] = l;
  return first ? Object.fromEntries(Object.entries(look(first)).filter(([k, v]) => rest.every(r => JSON.stringify(r[k as keyof Look]) === JSON.stringify(v)))) : {};
}

/** A text box with other words. */
export const retext = (e: SlideElement, text: string): SlideElement => { const { spans: was, ...box } = e, spans = respan(e.text, was, text); return { ...box, text, ...(spans ? { spans } : {}) }; };
