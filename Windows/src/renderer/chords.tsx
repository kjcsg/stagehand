// Chords over a song's words: click a letter to put a chord on it, or a chord to change it.
import { useState } from 'react';
import * as M from '../core/model.ts';
import { chartKey, chordPlaces, KEYS, markChords, transpose } from '../core/chords.ts';
import { call } from './bridge.ts';
import { Field, Pick } from './kit.tsx';

/** The chords that belong to a key come first when choosing one. */
function inKey(key?: string): string[] {
  const major = ['C', 'Dm', 'Em', 'F', 'G', 'Am', 'G/B', 'C/E', 'F/A', 'Csus4', 'Gsus4', 'F2'];
  return key ? major.map(c => transpose(c, key.endsWith('m') ? 'Am' : 'C', key)) : ['C', 'D', 'E', 'F', 'G', 'A', 'B', 'Am', 'Bm', 'Dm', 'Em', 'F#m'];
}

/** A line in words, each with the space after it, so a long line goes on to the next row between words. */
function pieces(line: string) { let at = 0; return (line + ' ').match(/\S*\s+/g)!.map(text => { const w = { text, at }; at += text.length; return w; }); }

export function ChordLines({ slide, set, songKey }: { slide: M.Slide; set: (chords: string | undefined) => void; songKey?: string }) {
  const words = M.plainText(slide), { text, places } = slide.chords ? chordPlaces(slide.chords) : { text: words, places: [] }, [at, setAt] = useState<number>(), [typed, setTyped] = useState('');
  if (!words.trim()) return <p className="muted">This slide has no words to put chords on.</p>;
  const open = (i: number) => { setAt(i); setTyped(places.find(p => p.at === i)?.chord ?? ''); };
  const put = (chord: string) => { if (at === undefined) return; set(markChords(text, [...places.filter(p => p.at !== at), { at, chord }])); setAt(undefined); };
  let from = 0;
  return <div className="chord-lines">{text.split('\n').map((line, n) => { const start = from; from += line.length + 1; return <div key={n} className="chord-line">{pieces(line).map((w, k) => <span key={k} className="chord-word">{[...w.text].map((c, j) => { const i = w.at + j, here = start + Math.min(i, line.length), p = i <= line.length ? places.find(q => q.at === here) : undefined; return <span key={i} role="button" className={at === here ? 'on' : ''} onClick={() => open(here)}>{p && <b>{p.chord}</b>}{c === ' ' ? '\u00a0' : c}</span>; })}</span>)}</div>; })}
    {at !== undefined && <div className="chord-box" onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); setAt(undefined); } }}><div className="row"><input autoFocus aria-label="Chord" placeholder="Chord" value={typed} onChange={e => setTyped(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') put(typed); }} /><button className="primary" onClick={() => put(typed)}>Set</button>{places.some(p => p.at === at) && <button className="danger" onClick={() => put('')}>Remove</button>}</div>
      <div className="chips">{inKey(songKey).map(c => <button key={c} onClick={() => put(c)}>{c}</button>)}</div></div>}</div>;
}

/** Every slide of a song with its chords. */
export function ChordsTab({ p }: { p: M.Presentation }) {
  const key = chartKey(p), set = (id: string, chords?: string) => void call('update', { ...p, groups: p.groups.map(g => ({ ...g, slides: g.slides.map(s => (s.id === id ? { ...s, chords } : s)) })) });
  const keys = KEYS.map(k => ({ id: k + (key?.endsWith('m') ? 'm' : ''), title: k + (key?.endsWith('m') ? 'm' : '') }));
  return <div className="flow"><div className="row end"><Field label="Written in"><Pick label="Written in" value={p.key ?? ''} set={v => void call('update', { ...p, key: v || undefined })} options={[{ id: '', title: key ? `Worked out: ${key}` : 'Not known yet' }, ...keys]} /></Field>
    <Field label="Band plays it in"><Pick label="Band plays it in" value={p.playKey ?? ''} set={v => void call('update', { ...p, playKey: v || undefined })} options={[{ id: '', title: 'As written' }, ...keys]} /></Field><p className="muted grow">Click a letter to put a chord there. The stage display shows them, moved to the key the band plays in.</p></div>
    {p.groups.map(g => <section key={g.id} className="flow-group" style={{ borderColor: M.css(g.color) }}><h3>{g.name}</h3>{g.slides.map(s => <ChordLines key={s.id} slide={s} songKey={key} set={c => set(s.id, c)} />)}</section>)}</div>;
}
