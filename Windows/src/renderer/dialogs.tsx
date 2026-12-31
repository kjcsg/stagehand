import { useEffect, useMemo, useState } from 'react';
import * as M from '../core/model.ts';
import { parseLyrics } from '../core/lyrics.ts';
import { KEYS, chartKey } from '../core/chords.ts';
import { themeFor } from '../core/view.ts';
import type { AppState } from '../core/api.ts';
import { call } from './bridge.ts';
import { Canvas, Slide } from './slide.tsx';
import { Ask, Check, CHECKER, ColorBox, Dialog, Field, MediaPicker, message, Num, Pick, ThemePicker, TransitionBox, themeFolders } from './kit.tsx';
import { TextStyleBox } from './style.tsx';

export function NewSong({ folder, onClose, onMade }: { folder?: string; onClose: () => void; onMade: (id: string) => void }) {
  const [name, setName] = useState(''), [kind, setKind] = useState<M.PresentationKind>('song'), [text, setText] = useState(''), [per, setPer] = useState(0);
  const groups = useMemo(() => parseLyrics(text, per), [text, per]), slides = groups.reduce((n, g) => n + g.slides.length, 0);
  const make = async () => {
    const p = M.presentation({ name: name.trim() || 'Untitled', kind, ...(folder ? { folder } : {}), groups: groups.length ? groups : [M.group({ name: kind === 'song' ? 'Verse 1' : 'Slides', slides: [M.textSlide('')] })] });
    await call('update', p);
    onMade(p.id);
  };
  return <Dialog title="New presentation" size="wide" onClose={onClose} footer={<><span className="grow muted">{slides ? `${slides} slide${slides === 1 ? '' : 's'} in ${groups.map(g => g.name).join(', ')}` : ''}</span><button onClick={onClose}>Cancel</button><button className="primary" onClick={make}>Create</button></>}>
    <div className="row"><Field label="Name"><input autoFocus value={name} onChange={e => setName(e.target.value)} /></Field>
      <Field label="Type"><Pick label="Type" value={kind} set={setKind} options={M.KINDS} /></Field>
      <Field label="Lines on a slide"><Pick label="Lines on a slide" value={String(per)} set={v => setPer(Number(v))} options={[{ id: '0', title: 'As pasted' }, ...[1, 2, 3, 4].map(n => ({ id: String(n), title: String(n) }))]} /></Field></div>
    <Field label="Words" hint="Start each section with its name, like Verse 1 or [Chorus]. A blank line starts a new slide."><textarea rows={16} value={text} onChange={e => setText(e.target.value)} /></Field>
  </Dialog>;
}

export function Details({ s, p, folders, onClose }: { s: AppState; p: M.Presentation; folders: string[]; onClose: () => void }) {
  const [d, set] = useState(p), key = chartKey(p), arr = d.arrangements.find(a => a.id === d.arrangementID);
  const edit = (x: Partial<M.Presentation>) => set({ ...d, ...x }), ccli = (x: Partial<M.CCLIInfo>) => edit({ ccli: { ...d.ccli, ...x } });
  const order = (groupIDs: string[]) => edit({ arrangements: d.arrangements.map(a => (a.id === arr!.id ? { ...a, groupIDs } : a)) });
  return <Dialog title="Details" size="wide" onClose={onClose} footer={<><span className="grow" /><button onClick={onClose}>Cancel</button><button className="primary" onClick={async () => { await call('update', { ...d, name: d.name.trim() || p.name }); onClose(); }}>Save</button></>}>
    <div className="row"><Field label="Name"><input value={d.name} onChange={e => edit({ name: e.target.value })} /></Field>
      <Field label="Type"><Pick label="Type" value={d.kind} set={kind => edit({ kind })} options={M.KINDS} /></Field>
      <Field label="Folder"><Pick label="Folder" value={M.folderOf(d)} set={folder => edit({ folder })} options={folders.map(f => ({ id: f, title: f }))} /></Field>
      <div className="field"><span>Theme</span><ThemePicker show={s.show} value={d.themeID} set={themeID => edit({ themeID })} none="The usual for its type" slide={d.groups[0]?.slides[0]} /></div></div>
    <div className="row"><TransitionBox label="Words change with" usual="The usual" value={d.slideTransition} set={slideTransition => edit({ slideTransition })} /><TransitionBox label="Media changes with" usual="The usual" value={d.mediaTransition} set={mediaTransition => edit({ mediaTransition })} /></div>
    <Check label="Loop back to the first slide at the end" on={d.loops} set={loops => edit({ loops })} />
    {key && <Field label="Band plays it in" hint={`The chart is in ${key}.`}><Pick label="Band plays it in" value={d.playKey ?? ''} set={v => edit({ playKey: v || undefined })} options={[{ id: '', title: `The chart's key (${key})` }, ...KEYS.map(k => ({ id: k + (key.endsWith('m') ? 'm' : ''), title: k + (key.endsWith('m') ? 'm' : '') }))]} /></Field>}
    <h3>Arrangement</h3>
    <div className="row end"><Field label="Use"><Pick label="Arrangement" value={d.arrangementID ?? ''} set={v => edit({ arrangementID: v || undefined })} options={[{ id: '', title: 'Sections as written' }, ...d.arrangements.map(a => ({ id: a.id, title: a.name }))]} /></Field>
      <button onClick={() => { const a = { id: M.uuid(), name: `Arrangement ${d.arrangements.length + 1}`, groupIDs: d.groups.map(g => g.id) }; edit({ arrangements: [...d.arrangements, a], arrangementID: a.id }); }}>New</button>
      {arr && <><Field label="Its name"><input value={arr.name} onChange={e => edit({ arrangements: d.arrangements.map(a => (a.id === arr.id ? { ...a, name: e.target.value } : a)) })} /></Field>
        <button className="danger" onClick={() => edit({ arrangements: d.arrangements.filter(a => a.id !== arr.id), arrangementID: undefined })}>Delete</button></>}</div>
    {arr && <><div className="chips">{arr.groupIDs.map((id, i) => { const g = d.groups.find(x => x.id === id); return g && <span key={i} className="chip" style={{ borderColor: M.css(g.color) }}>
      <button aria-label={`Move ${g.name} earlier`} disabled={!i} onClick={() => { const o = [...arr.groupIDs]; [o[i - 1], o[i]] = [o[i], o[i - 1]]; order(o); }}>‹</button>{g.name}
      <button aria-label={`Move ${g.name} later`} disabled={i === arr.groupIDs.length - 1} onClick={() => { const o = [...arr.groupIDs]; [o[i + 1], o[i]] = [o[i], o[i + 1]]; order(o); }}>›</button>
      <button aria-label={`Take out ${g.name}`} onClick={() => order(arr.groupIDs.filter((_, k) => k !== i))}>✕</button></span>; })}</div>
      <div className="chips">{d.groups.map(g => <button key={g.id} onClick={() => order([...arr.groupIDs, g.id])}>+ {g.name}</button>)}</div></>}
    <h3>CCLI</h3>
    <div className="row"><Field label="Song number"><input value={d.ccli.songNumber} onChange={e => ccli({ songNumber: e.target.value })} /></Field><Field label="Author"><input value={d.ccli.author} onChange={e => ccli({ author: e.target.value })} /></Field>
      <Field label="Publisher"><input value={d.ccli.publisher} onChange={e => ccli({ publisher: e.target.value })} /></Field><Field label="Year"><input value={d.ccli.copyrightYear} onChange={e => ccli({ copyrightYear: e.target.value })} /></Field></div>
  </Dialog>;
}

export function Scripture({ s, onClose, onMade }: { s: AppState; onClose: () => void; onMade: (id: string) => void }) {
  const [ref, setRef] = useState(''), [numbers, setNumbers] = useState(false), [made, setMade] = useState<M.Presentation>(), [error, setError] = useState('');
  useEffect(() => {
    if (!ref.trim()) { setMade(undefined); setError(''); return; }
    let live = true;
    const t = setTimeout(() => call('scripture', ref, numbers).then(p => { if (live) { setMade(p); setError(''); } }, e => { if (live) { setMade(undefined); setError(message(e)); } }), 250);
    return () => { live = false; clearTimeout(t); };
  }, [ref, numbers]);
  const add = async () => { if (made) { await call('update', made); onMade(made.id); } };
  return <Dialog title="Add scripture" size="wide" onClose={onClose} footer={<><span className="grow muted">King James Version</span><button onClick={onClose}>Cancel</button><button className="primary" disabled={!made} onClick={add}>Add slides</button></>}>
    <Field label="Reference" hint="Several work too, with semicolons: Psalm 23; John 10:11-15"><input autoFocus value={ref} placeholder="John 3:16-18" onChange={e => setRef(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') void add(); }} /></Field>
    <Check label="Show verse numbers" on={numbers} set={setNumbers} />
    {error && <p className="error" role="alert">{error}</p>}
    {made && <div className="grid small">{made.groups.flatMap(g => g.slides).slice(0, 12).map(x => <div key={x.id} className="thumb still"><Canvas background="#000"><Slide slide={x} theme={themeFor(s.show, made)} /></Canvas></div>)}</div>}
  </Dialog>;
}


export function Themes({ s, onClose }: { s: AppState; onClose: () => void }) {
  const [list, setList] = useState(s.show.themes), [id, setID] = useState(list[0].id), [types, setTypes] = useState(s.show.typeThemes ?? {}), [folders, setFolders] = useState(s.show.themeFolders ?? []), [asking, setAsking] = useState(false), t = list.find(x => x.id === id) ?? list[0];
  const draft = { ...s.show, themes: list, themeFolders: folders }, names = themeFolders(draft).filter(Boolean), main = M.mainMediaLayer(s.show);
  const edit = (x: Partial<M.Theme>) => setList(list.map(y => (y.id === t.id ? { ...y, ...x } : y))), box = (x: Partial<M.Box>) => edit({ textBox: { ...t.textBox, ...x } });
  const sample = M.element({ text: 'Amazing grace how sweet the sound\nThat saved a wretch like me' });
  return <Dialog title="Themes" size="wide" onClose={onClose} footer={<>
    <button onClick={() => { const n = { ...structuredClone(t), id: M.uuid(), name: t.name + ' copy' }; setList([...list, n]); setID(n.id); }}>Duplicate</button>
    <button className="danger" disabled={list.length < 2} onClick={() => { const l = list.filter(x => x.id !== t.id); setList(l); setID(l[0].id); }}>Delete</button>
    <span className="grow" /><button onClick={onClose}>Cancel</button><button className="primary" onClick={async () => { await call('editShow', { themes: list, typeThemes: types, themeFolders: folders }); onClose(); }}>Save</button></>}>
    <div className="split"><div>
      <div className="field"><span>Theme</span><ThemePicker show={draft} value={t.id} set={v => { if (v) setID(v); }} /></div>
      <div className="thumb still"><Canvas background={CHECKER}><Slide slide={M.slide({ id: 'sample', elements: [sample] })} theme={t} /></Canvas></div>
      <div className="row"><Field label="Name"><input value={t.name} onChange={e => edit({ name: e.target.value })} /></Field><Field label="Folder"><Pick label="Folder" value={t.folder ?? ''} set={v => (v === '+' ? setAsking(true) : edit({ folder: v || undefined }))} options={[{ id: '', title: 'No folder' }, ...names.map(f => ({ id: f, title: f })), { id: '+', title: 'New folder…' }]} /></Field></div>
      <h3>Background, when nothing else is playing</h3>
      <div className="row"><Field label="Color"><ColorBox label="Background color" value={t.background} set={background => edit({ background })} /></Field><Field label="Picture or video"><MediaPicker show={s.show} value={t.media} set={media => edit({ media })} /></Field></div>
      <h3>Media on other layers</h3>{[...M.layersOf(s.show)].reverse().filter(l => l.id !== main).map(l => <Field key={l.id} label={l.name}><MediaPicker show={s.show} value={t.layerMedia?.[l.id]} set={m => { const { [l.id]: _, ...rest } = t.layerMedia ?? {}; edit({ layerMedia: m ? { ...rest, [l.id]: m } : rest }); }} /></Field>)}
      <h3>The usual theme for</h3><div className="columns">{M.KINDS.map(k => <div key={k.id} className="field"><span>{k.plural}</span><ThemePicker show={draft} value={types[k.id] ?? list[0].id} set={v => { if (v) setTypes({ ...types, [k.id]: v }); }} /></div>)}</div>
    </div><div>
      <TextStyleBox t={t.text} set={x => edit({ text: { ...t.text, ...x } })} />
      <h3>Where the words go</h3>
      <div className="row four"><Field label="Left"><Num value={t.textBox.x} min={-4000} max={4000} set={x => box({ x })} /></Field><Field label="Top"><Num value={t.textBox.y} min={-4000} max={4000} set={y => box({ y })} /></Field><Field label="Width"><Num value={t.textBox.w} min={20} max={8000} set={w => box({ w })} /></Field><Field label="Height"><Num value={t.textBox.h} min={20} max={8000} set={h => box({ h })} /></Field></div>
    </div></div>
    {asking && <Ask title="New theme folder" onClose={() => setAsking(false)} ok={v => { setFolders([...new Set([...folders, v])]); edit({ folder: v }); }} />}
  </Dialog>;
}
