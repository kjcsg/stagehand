// A box of words with one live value in it, drawn as a block: typed around, moved past and deleted like a letter.
import { useEffect, useRef, type KeyboardEvent } from 'react';

const GAP = '\u200b';
/** Without a gap on each side there is nowhere to put the cursor beside a block at the edge of a line. */
function fill(box: HTMLElement, value: string, token: string, name: string) {
  box.replaceChildren(...value.split(token).flatMap((t, i) => {
    if (!i) return [document.createTextNode(t + GAP)];
    const b = document.createElement('span'); b.className = 'token'; b.contentEditable = 'false'; b.dataset.token = ''; b.textContent = name;
    return [b, document.createTextNode(GAP + t)];
  }));
  // The last line break of a box like this is only drawn when another follows it.
  if (value.endsWith('\n')) box.append('\n');
}
function read(box: HTMLElement, token: string) {
  const walk = (n: Node): string => (n instanceof Text ? n.data : n instanceof HTMLElement ? (n.dataset.token !== undefined ? token : n.tagName === 'BR' ? '\n' : (n.tagName === 'DIV' && n.previousSibling ? '\n' : '') + [...n.childNodes].map(walk).join('')) : '');
  return [...box.childNodes].map(walk).join('').replaceAll(GAP, '').replace(/\n$/, '');
}
export function TokenBox({ value, set, token, name, label }: { value: string; set: (v: string) => void; token: string; name: string; label: string }) {
  const ref = useRef<HTMLDivElement>(null), said = useRef<string>(undefined), drawn = useRef(name);
  useEffect(() => { if (said.current === value && drawn.current === name) return; said.current = value; drawn.current = name; fill(ref.current!, value, token, name); }, [value, name]);
  const tell = () => { const v = read(ref.current!, token); if (v !== said.current) { said.current = v; set(v); } };
  // The gaps can't be seen, so a key goes past one and on to what it was meant for.
  const past = (e: KeyboardEvent) => {
    const back = e.key === 'Backspace' || e.key === 'ArrowLeft', cut = e.key === 'Backspace' || e.key === 'Delete', s = getSelection(), n = s?.focusNode;
    if (!(cut || back || e.key === 'ArrowRight') || !s?.isCollapsed || !(n instanceof Text) || e.ctrlKey || e.metaKey || e.altKey) return;
    let at = s.focusOffset; while (n.data[back ? at - 1 : at] === GAP) at += back ? -1 : 1;
    if (at !== s.focusOffset && !e.shiftKey) s.collapse(n, at);
    const next = back ? n.previousSibling : n.nextSibling;
    if (cut && at === (back ? 0 : n.data.length) && next instanceof HTMLElement && next.dataset.token !== undefined) { e.preventDefault(); next.remove(); tell(); }
  };
  return <><div ref={ref} className="token-box" role="textbox" aria-multiline aria-label={label} contentEditable suppressContentEditableWarning spellCheck={false} onInput={tell} onDrop={e => e.preventDefault()}
    onKeyDown={e => { past(e); if (e.key === 'Enter') { e.preventDefault(); document.execCommand('insertText', false, '\n'); } }}
    onPaste={e => { e.preventDefault(); document.execCommand('insertText', false, e.clipboardData.getData('text/plain')); }} />
    {!value.includes(token) && <button onClick={() => set(value + (value && !value.endsWith('\n') ? '\n' : '') + token)}>Put “{name}” back</button>}</>;
}
