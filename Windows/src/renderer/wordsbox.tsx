// The words of one box, with buttons that give the ones picked in it a look of their own.
import { useRef, useState } from 'react';
import { CTRL, command } from '../core/platform.ts';
import * as M from '../core/model.ts';
import { dress, lookAt, pieces, respan, undress, type Look } from '../core/spans.ts';
import { ColorBox, Field, Pick } from './kit.tsx';

const SIZES = [0.5, 0.6, 0.75, 0.9, 1.1, 1.25, 1.5, 2, 3];
export function WordsBox({ el, rows, set, color }: { el: M.SlideElement; rows: number; /** The words as they are now, and the looks laid over them. */ set: (text: string, spans?: M.TextSpan[]) => void; /** What the words have without a look of their own. */ color: M.RGBA }) {
  const ref = useRef<HTMLTextAreaElement>(null), [at, setAt] = useState<[number, number]>([0, 0]), from = Math.min(at[0], el.text.length), to = Math.min(at[1], el.text.length), some = to > from;
  const now: Look = lookAt(el.text, el.spans, from, to), special = pieces(el.text, el.spans).some(s => Object.keys(s).length > 1);
  const mark = () => { const t = ref.current; if (t && document.activeElement === t) setAt([t.selectionStart, t.selectionEnd]); };
  const back = () => requestAnimationFrame(() => { const t = ref.current; if (t && document.activeElement !== t) { t.focus(); t.setSelectionRange(from, to); } });
  const put = (x: Partial<Look>) => { if (some) set(el.text, dress(el.text, el.spans, from, to, x)); };
  const flip = (k: 'bold' | 'italic' | 'underline' | 'strike') => { put({ [k]: now[k] ? undefined : true }); back(); }, hold = (e: React.MouseEvent) => e.preventDefault();
  const button = (k: 'bold' | 'italic' | 'underline' | 'strike', title: string, letter: React.ReactNode) => <button type="button" aria-label={title} title={title} aria-pressed={some && !!now[k]} disabled={!some} onMouseDown={hold} onClick={() => flip(k)}>{letter}</button>;
  return <><Field label="Words"><textarea ref={ref} rows={rows} value={el.text} onSelect={mark} onKeyUp={mark} onMouseUp={mark} onFocus={mark}
    onChange={e => { set(e.target.value, respan(el.text, el.spans, e.target.value)); setAt([e.target.selectionStart, e.target.selectionEnd]); }}
    onKeyDown={e => { const k = ({ b: 'bold', i: 'italic', u: 'underline' } as const)[e.key.toLowerCase() as 'b']; if (k && command(e) && !e.shiftKey && !e.altKey) { e.preventDefault(); e.stopPropagation(); flip(k); } }} /></Field>
    <div className="dress" role="group" aria-label="Look of the picked words">
      {button('bold', `Bold (${CTRL}+B)`, <b>B</b>)}{button('italic', `Italic (${CTRL}+I)`, <i>I</i>)}{button('underline', `Underline (${CTRL}+U)`, <u>U</u>)}{button('strike', 'Strikethrough', <s>S</s>)}
      <fieldset disabled={!some}><label title="Color of the picked words"><small>Color</small><ColorBox label="Color of the picked words" value={now.color ?? color} set={c => put({ color: c })} /></label><label title="Color behind the picked words"><small>Behind</small><ColorBox label="Color behind the picked words" value={now.highlight ?? M.CLEAR} set={c => put({ highlight: c.a ? c : undefined })} /></label></fieldset>
      <Pick label="Size of the picked words" disabled={!some} value={now.raise ?? (now.scale ? String(now.scale) : '')} set={v => { put(v === 'up' || v === 'down' ? { raise: v, scale: undefined } : { raise: undefined, scale: v ? Number(v) : undefined }); }} options={[{ id: '', title: 'Same size' }, ...[...new Set([...SIZES, ...(now.scale ? [now.scale] : [])])].sort((a, b) => a - b).map(n => ({ id: String(n), title: `${Math.round(n * 100)}%` })), { id: 'up', title: 'Raised, like a verse number' }, { id: 'down', title: 'Lowered' }]} />
      <button type="button" className="quiet" disabled={!special} title={some ? 'Take away the look of the picked words' : 'Take away every look'} onMouseDown={hold} onClick={() => { set(el.text, undress(el.text, el.spans, some ? from : 0, some ? to : el.text.length)); back(); }}>Clear</button></div>
    {!some && <small className="muted">Pick some of the words to change only them.</small>}</>;
}
