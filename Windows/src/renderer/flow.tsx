// The Words tab: a whole song as text, one box for each slide, with the slides beside it as they'll look.
import { command, CTRL } from '../core/platform.ts';
import { useEffect, useRef, useState } from 'react';
import * as M from '../core/model.ts';
import { moveChords } from '../core/chords.ts';
import { reworded } from '../core/lyrics.ts';
import { themeFor } from '../core/view.ts';
import { call } from './bridge.ts';
import { ColorBox, MenuButton, Name } from './kit.tsx';
import { Canvas, Slide } from './slide.tsx';

/** The words of a slide's first text box, which is the song or the heading. */
const words1 = (s: M.Slide) => s.elements.find(M.isWords)?.text ?? '';
/** New words for one text box, with the chords moved along. The slide's other boxes stay as they are. */
export const withWords = (s: M.Slide, text: string, id = s.elements.find(M.isWords)?.id): M.Slide => {
  if (!id) return reworded(s, text);
  const n = { ...s, elements: s.elements.map(e => { if (e.id !== id) return e; const { spans: _, ...box } = e; return { ...box, text }; }) };
  return s.chords ? { ...n, chords: moveChords(s.chords, M.plainText(n)) } : n;
};

export function WordsTab({ p, show, edit }: { p: M.Presentation; show: M.ShowConfig; edit: (slideID: string) => void }) {
  const [focus, setFocus] = useState<{ id: string; at: number }>(), save = (q: M.Presentation) => call('update', q), groups = (f: (g: M.SlideGroup) => M.SlideGroup | undefined) => save({ ...p, groups: p.groups.flatMap(g => f(g) ?? []) });
  const slides = (gid: string, f: (l: M.Slide[]) => M.Slide[]) => groups(g => (g.id === gid ? { ...g, slides: f(g.slides) } : g));
  const split = (gid: string, s: M.Slide, a: string, b: string) => { const n = { ...withWords({ ...structuredClone(s), media: undefined, layerMedia: undefined, audio: undefined, actions: [], notes: '', label: '' }, b.replace(/^\n+/, '')), id: M.uuid() }; void slides(gid, l => l.flatMap(x => (x.id === s.id ? [withWords(s, a.replace(/\n+$/, '')), n] : [x]))).then(() => setFocus({ id: n.id, at: 0 })); };
  const join = (g: M.SlideGroup, i: number, text: string) => { const a = g.slides[i - 1], before = words1(a), more = g.slides[i].elements.filter(M.isWords).slice(1); void slides(g.id, l => l.flatMap((x, k) => (k === i ? [] : k === i - 1 ? [withWords({ ...a, elements: [...a.elements, ...more] }, [before, text].filter(Boolean).join('\n'))] : [x]))).then(() => setFocus({ id: a.id, at: before.length })); };
  const move = (i: number, by: number) => { const l = [...p.groups]; [l[i], l[i + by]] = [l[i + by], l[i]]; void save({ ...p, groups: l }); };
  const ids = p.groups.flatMap(g => g.slides.map(s => s.id));
  return <div className="flow" data-testid="words"><p className="muted">Changes save as you type. {CTRL}+Enter splits a slide where the cursor is. Backspace at the start joins it to the one before.</p>
    {p.groups.map((g, gi) => <section key={g.id} className="flow-group" style={{ borderColor: M.css(g.color) }}>
      <div className="row"><ColorBox label="Group color" alpha={false} value={g.color} set={color => void groups(x => (x.id === g.id ? { ...x, color } : x))} /><Name className="plain section-name" label="Group name" value={g.name} set={name => void groups(x => (x.id === g.id ? { ...x, name } : x))} />
        <span className="grow" /><button className="quiet" aria-label="Group earlier" disabled={!gi} onClick={() => move(gi, -1)}>↑</button><button className="quiet" aria-label="Group later" disabled={gi === p.groups.length - 1} onClick={() => move(gi, 1)}>↓</button>
        <MenuButton className="quiet" label="⋯" items={() => [{ title: 'Add a slide at the end', run: () => void slides(g.id, l => [...l, M.textSlide('')]) }, { title: 'Delete this group', danger: true, run: () => { if (confirm(`Delete "${g.name}" and its slides?`)) void save({ ...p, groups: p.groups.filter(x => x !== g), arrangements: p.arrangements.map(a => ({ ...a, groupIDs: a.groupIDs.filter(id => id !== g.id) })) }); } }]} /></div>
      {g.slides.map((s, i) => <Row key={s.id} s={s} n={ids.indexOf(s.id) + 1} theme={themeFor(show, p, s)} focus={focus?.id === s.id ? focus.at : undefined} focused={() => setFocus(undefined)} edit={() => edit(s.id)}
        save={(t, box) => slides(g.id, l => l.map(x => (x.id === s.id ? withWords(s, t, box) : x)))} split={(a, b) => split(g.id, s, a, b)} join={i ? t => join(g, i, t) : undefined}
        remove={() => void slides(g.id, l => l.filter(x => x.id !== s.id))} step={by => { const id = ids[ids.indexOf(s.id) + by]; if (id) setFocus({ id, at: by < 0 ? 1e6 : 0 }); }} />)}</section>)}
    <div className="chips">{['Verse', 'Pre-Chorus', 'Chorus', 'Bridge', 'Tag', 'Group'].map(k => <button key={k} onClick={() => { const n = p.groups.filter(g => g.name.startsWith(k)).length + 1; void save({ ...p, groups: [...p.groups, M.group({ name: k === 'Verse' ? `Verse ${n}` : k, slides: [M.textSlide('')] })] }); }}>+ {k}</button>)}</div></div>;
}

function Row({ s, n, theme, save, split, join, remove, step, focus, focused, edit }: { s: M.Slide; n: number; theme: M.Theme; save: (t: string, box?: string) => Promise<unknown>; split: (a: string, b: string) => void; join?: (t: string) => void; remove: () => void; step: (by: number) => void; focus?: number; focused: () => void; edit: () => void }) {
  const words = words1(s), [t, setT] = useState(words), ref = useRef<HTMLTextAreaElement>(null), timer = useRef<ReturnType<typeof setTimeout>>(undefined), latest = useRef({ t, save, words });
  latest.current = { t, save, words };
  const now = () => { clearTimeout(timer.current); if (latest.current.t !== latest.current.words) void latest.current.save(latest.current.t); };
  useEffect(() => { if (document.activeElement !== ref.current) setT(words); }, [words]);
  // What was typed just before the tab was left is still saved.
  useEffect(() => () => now(), []);
  useEffect(() => { if (focus === undefined) return; ref.current!.focus(); ref.current!.setSelectionRange(focus, focus); focused(); }, [focus]);
  return <div className="flow-row"><div><textarea ref={ref} aria-label={`Slide ${n}`} rows={Math.max(2, t.split('\n').length)} value={t} onChange={e => { setT(e.target.value); clearTimeout(timer.current); timer.current = setTimeout(now, 500); }} onBlur={now}
    onKeyDown={e => {
      const a = e.currentTarget, at = a.selectionStart, none = at === a.selectionEnd;
      if (e.key === 'Enter' && (command(e) || e.ctrlKey)) { e.preventDefault(); clearTimeout(timer.current); latest.current.words = t; setT(t.slice(0, at)); split(t.slice(0, at), t.slice(at)); }
      if (e.key === 'Backspace' && none && !at && join) { e.preventDefault(); clearTimeout(timer.current); latest.current.words = t; join(t); }
      if (e.key === 'ArrowUp' && none && !t.slice(0, at).includes('\n')) { e.preventDefault(); step(-1); }
      if (e.key === 'ArrowDown' && none && !t.slice(at).includes('\n')) { e.preventDefault(); step(1); }
    }} />{s.elements.filter(M.isWords).slice(1).map(e => <More key={e.id} text={e.text} save={t => save(t, e.id)} />)}</div><button className="slide" title="Open in the slide editor" onClick={edit}><span className="thumb"><Canvas small><Slide slide={t === words ? s : withWords(s, t)} theme={theme} slideMedia /></Canvas></span></button>
    <div className="flow-side"><b>{n}</b><button className="quiet" aria-label={`Delete slide ${n}`} onClick={remove}>✕</button></div></div>;
}

/** The slide's other text boxes. */
function More({ text, save }: { text: string; save: (t: string) => void }) {
  const [t, set] = useState(text); useEffect(() => set(text), [text]);
  return <textarea className="more" aria-label="Another text box" rows={1} value={t} onChange={e => set(e.target.value)} onBlur={() => { if (t !== text) save(t); }} />;
}
