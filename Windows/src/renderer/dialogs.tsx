import { useEffect, useMemo, useState } from 'react';
import * as M from '../core/model.ts';
import { applyLyrics, lyricsText, parseLyrics, reworded } from '../core/lyrics.ts';
import { KEYS, chartKey } from '../core/chords.ts';
import { themeFor } from '../core/view.ts';
import type { AppState, Output } from '../core/api.ts';
import { call } from './bridge.ts';
import { Canvas, Slide } from './slide.tsx';
import { Check, ColorBox, Dialog, Field, Num, Pick } from './kit.tsx';

const message = (e: unknown) => String((e as Error).message ?? e).replace(/^Error invoking remote method '\w+': (Error: )?/, '');

export function NewSong({ onClose, onMade }: { onClose: () => void; onMade: (id: string) => void }) {
  const [name, setName] = useState(''), [kind, setKind] = useState<M.PresentationKind>('song'), [text, setText] = useState(''), [per, setPer] = useState(0);
  const groups = useMemo(() => parseLyrics(text, per), [text, per]), slides = groups.reduce((n, g) => n + g.slides.length, 0);
  const make = async () => {
    const p = M.presentation({ name: name.trim() || 'Untitled', kind, groups: groups.length ? groups : [M.group({ name: kind === 'song' ? 'Verse 1' : 'Slides', slides: [M.textSlide('')] })] });
    await call('update', p);
    onMade(p.id);
  };
  return <Dialog title="New presentation" wide onClose={onClose} footer={<><span className="grow muted">{slides ? `${slides} slide${slides === 1 ? '' : 's'} in ${groups.map(g => g.name).join(', ')}` : ''}</span><button onClick={onClose}>Cancel</button><button className="primary" onClick={make}>Create</button></>}>
    <div className="row"><Field label="Name"><input autoFocus value={name} onChange={e => setName(e.target.value)} /></Field>
      <Field label="Type"><Pick label="Type" value={kind} set={setKind} options={M.KINDS} /></Field>
      <Field label="Lines on a slide"><Pick label="Lines on a slide" value={String(per)} set={v => setPer(Number(v))} options={[{ id: '0', title: 'As pasted' }, ...[1, 2, 3, 4].map(n => ({ id: String(n), title: String(n) }))]} /></Field></div>
    <Field label="Words" hint="Start each section with its name, like Verse 1 or [Chorus]. A blank line starts a new slide."><textarea rows={16} value={text} onChange={e => setText(e.target.value)} /></Field>
  </Dialog>;
}

export function EditWords({ p, onClose }: { p: M.Presentation; onClose: () => void }) {
  const [text, setText] = useState(() => lyricsText(p)), was = useMemo(() => lyricsText(p), []);
  const next = useMemo(() => applyLyrics(p, text), [p, text]), count = next.groups.reduce((n, g) => n + g.slides.length, 0);
  return <Dialog title={`Words of ${p.name}`} wide onClose={() => { if (text === was || confirm('Leave without keeping your changes?')) onClose(); }}
    footer={<><span className="grow muted">{count} slides</span><button onClick={onClose}>Cancel</button><button className="primary" disabled={!count} onClick={async () => { await call('update', next); onClose(); }}>Save</button></>}>
    <Field label="Words" hint="A name in brackets starts a section. A blank line starts a new slide. Slides you don't change keep their media and notes."><textarea autoFocus rows={24} value={text} onChange={e => setText(e.target.value)} /></Field>
  </Dialog>;
}

export function Details({ s, p, onClose }: { s: AppState; p: M.Presentation; onClose: () => void }) {
  const [d, set] = useState(p), key = chartKey(p), arr = d.arrangements.find(a => a.id === d.arrangementID);
  const edit = (x: Partial<M.Presentation>) => set({ ...d, ...x }), ccli = (x: Partial<M.CCLIInfo>) => edit({ ccli: { ...d.ccli, ...x } });
  const order = (groupIDs: string[]) => edit({ arrangements: d.arrangements.map(a => (a.id === arr!.id ? { ...a, groupIDs } : a)) });
  return <Dialog title="Song details" wide onClose={onClose} footer={<><span className="grow" /><button onClick={onClose}>Cancel</button><button className="primary" onClick={async () => { await call('update', { ...d, name: d.name.trim() || p.name }); onClose(); }}>Save</button></>}>
    <div className="row"><Field label="Name"><input value={d.name} onChange={e => edit({ name: e.target.value })} /></Field>
      <Field label="Type"><Pick label="Type" value={d.kind} set={kind => edit({ kind })} options={M.KINDS} /></Field>
      <Field label="Theme"><Pick label="Theme" value={d.themeID ?? ''} set={v => edit({ themeID: v || undefined })} options={[{ id: '', title: 'As its type' }, ...s.show.themes.map(t => ({ id: t.id, title: t.name }))]} /></Field></div>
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

/** One slide: its words, notes, media and what it does by itself. */
export function EditSlide({ s, p, slideID, onClose }: { s: AppState; p: M.Presentation; slideID: string; onClose: () => void }) {
  const found = p.groups.flatMap(g => g.slides).find(x => x.id === slideID), [d, set] = useState(found);
  if (!d) return null;
  const edit = (x: Partial<M.Slide>) => set({ ...d, ...x }), texts = d.elements.filter(e => e.kind === 'text');
  const save = async () => { await call('update', { ...p, groups: p.groups.map(g => ({ ...g, slides: g.slides.map(x => (x.id === d.id ? d : x)) })) }); onClose(); };
  return <Dialog title="Edit slide" wide onClose={onClose} footer={<><span className="grow" /><button onClick={onClose}>Cancel</button><button className="primary" onClick={save}>Save</button></>}>
    <div className="split"><div>
      {texts.length < 2 ? <Field label="Words"><textarea autoFocus rows={7} value={M.plainText(d)} onChange={e => set(reworded(d, e.target.value))} /></Field>
        : texts.map((t, i) => <Field key={t.id} label={`Text box ${i + 1}`}><textarea rows={3} value={t.text} onChange={e => edit({ chords: undefined, elements: d.elements.map(x => (x.id === t.id ? { ...x, text: e.target.value, spans: undefined } : x)) })} /></Field>)}
      <Field label="Notes for the stage"><textarea rows={3} value={d.notes} onChange={e => edit({ notes: e.target.value })} /></Field>
    </div><div>
      <div className="thumb still"><Canvas background="#000"><Slide slide={d} theme={themeFor(s.show, p)} slideMedia /></Canvas></div>
      <Field label="Label"><input value={d.label} onChange={e => edit({ label: e.target.value })} /></Field>
      <Field label="Background that starts with it"><Pick label="Background" value={d.media ? (s.show.media.find(m => M.showsSame(m, d.media))?.id ?? 'own') : ''} set={v => { if (v !== 'own') { const m = s.show.media.find(x => x.id === v); edit({ media: m && { ...m, id: M.uuid() } }); } }}
        options={[{ id: '', title: 'None (keeps what is playing)' }, ...(d.media && !s.show.media.some(m => M.showsSame(m, d.media)) ? [{ id: 'own', title: M.mediaName(d.media) }] : []), ...s.show.media.filter(m => m.kind !== 'audio').map(m => ({ id: m.id, title: M.mediaName(m) }))]} /></Field>
      <Check label="Move on by itself" on={d.autoAdvance !== undefined} set={v => edit({ autoAdvance: v ? 8 : undefined })} />
      {d.autoAdvance !== undefined && <Field label="After this many seconds"><Num value={d.autoAdvance} min={0.5} step={0.5} set={autoAdvance => edit({ autoAdvance })} /></Field>}
      <Check label="Skip this slide" on={!d.enabled} set={v => edit({ enabled: !v })} />
    </div></div>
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
  return <Dialog title="Add scripture" wide onClose={onClose} footer={<><span className="grow muted">King James Version</span><button onClick={onClose}>Cancel</button><button className="primary" disabled={!made} onClick={add}>Add slides</button></>}>
    <Field label="Reference" hint="Several work too, with semicolons: Psalm 23; John 10:11-15"><input autoFocus value={ref} placeholder="John 3:16-18" onChange={e => setRef(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') void add(); }} /></Field>
    <Check label="Show verse numbers" on={numbers} set={setNumbers} />
    {error && <p className="error" role="alert">{error}</p>}
    {made && <div className="grid small">{made.groups.flatMap(g => g.slides).slice(0, 12).map(x => <div key={x.id} className="thumb still"><Canvas background="#000"><Slide slide={x} theme={themeFor(s.show, made)} /></Canvas></div>)}</div>}
  </Dialog>;
}

const FONTS = ['Figtree', 'Arial', 'Bahnschrift', 'Calibri', 'Cambria', 'Candara', 'Century Gothic', 'Constantia', 'Franklin Gothic Medium', 'Gadugi', 'Garamond', 'Georgia', 'Impact', 'Segoe UI', 'Tahoma', 'Times New Roman', 'Trebuchet MS', 'Verdana'];
export function Themes({ s, onClose }: { s: AppState; onClose: () => void }) {
  const [list, setList] = useState(s.show.themes), [id, setID] = useState(list[0].id), [types, setTypes] = useState(s.show.typeThemes ?? {}), t = list.find(x => x.id === id) ?? list[0];
  const [fonts, setFonts] = useState(FONTS);
  useEffect(() => { (window as any).queryLocalFonts?.().then((f: { family: string }[]) => { if (f.length) setFonts([...new Set(['Figtree', ...f.map(x => x.family)])]); }).catch(() => {}); }, []);
  const edit = (x: Partial<M.Theme>) => setList(list.map(y => (y.id === t.id ? { ...y, ...x } : y))), text = (x: Partial<M.TextStyle>) => edit({ text: { ...t.text, ...x } }), box = (x: Partial<M.Box>) => edit({ textBox: { ...t.textBox, ...x } });
  const sample = M.element({ text: 'Amazing grace how sweet the sound\nThat saved a wretch like me' });
  return <Dialog title="Themes" wide onClose={onClose} footer={<>
    <button onClick={() => { const n = { ...structuredClone(t), id: M.uuid(), name: t.name + ' copy' }; setList([...list, n]); setID(n.id); }}>Duplicate</button>
    <button className="danger" disabled={list.length < 2} onClick={() => { const l = list.filter(x => x.id !== t.id); setList(l); setID(l[0].id); }}>Delete</button>
    <span className="grow" /><button onClick={onClose}>Cancel</button><button className="primary" onClick={async () => { await call('editShow', { themes: list, typeThemes: types }); onClose(); }}>Save</button></>}>
    <div className="split"><div>
      <Field label="Theme"><Pick label="Theme" value={t.id} set={setID} options={list.map(x => ({ id: x.id, title: x.name }))} /></Field>
      <div className="thumb still"><Canvas background="repeating-conic-gradient(#181818 0 25%, #262626 0 50%) 0 0 / 16px 16px"><Slide slide={M.slide({ id: 'sample', elements: [sample] })} theme={t} /></Canvas></div>
      <h3>Used for</h3>{M.KINDS.map(k => <Field key={k.id} label={k.plural}><Pick label={k.plural} value={types[k.id] ?? list[0].id} set={v => setTypes({ ...types, [k.id]: v })} options={list.map(x => ({ id: x.id, title: x.name }))} /></Field>)}
    </div><div>
      <Field label="Name"><input value={t.name} onChange={e => edit({ name: e.target.value })} /></Field>
      <div className="row"><Field label="Font"><Pick label="Font" value={t.text.font} set={font => text({ font })} options={[...new Set([t.text.font, ...fonts])].map(f => ({ id: f, title: f }))} /></Field>
        <Field label="Size"><Num value={t.text.size} min={8} max={400} set={size => text({ size })} /></Field>
        <Field label="Weight"><Pick label="Weight" value={String(t.text.weight)} set={v => text({ weight: Number(v) })} options={[300, 400, 500, 600, 700, 800, 900].map((w, i) => ({ id: String(w), title: ['Light', 'Regular', 'Medium', 'Semibold', 'Bold', 'Extra bold', 'Black'][i] }))} /></Field></div>
      <div className="row"><Field label="Color"><ColorBox label="Text color" value={t.text.color} set={color => text({ color })} /></Field>
        <Field label="Across"><Pick label="Across" value={t.text.hAlign} set={hAlign => text({ hAlign })} options={[{ id: 'leading', title: 'Left' }, { id: 'center', title: 'Center' }, { id: 'trailing', title: 'Right' }]} /></Field>
        <Field label="Up and down"><Pick label="Up and down" value={t.text.vAlign} set={vAlign => text({ vAlign })} options={[{ id: 'top', title: 'Top' }, { id: 'middle', title: 'Middle' }, { id: 'bottom', title: 'Bottom' }]} /></Field></div>
      <div className="row"><Field label="Space between lines"><Num value={t.text.lineSpacing} min={-40} max={200} set={lineSpacing => text({ lineSpacing })} /></Field><Field label="Outline"><Num value={t.text.outline} max={30} set={outline => text({ outline })} /></Field><Field label="Outline color"><ColorBox label="Outline color" alpha={false} value={t.text.outlineColor} set={outlineColor => text({ outlineColor })} /></Field></div>
      <div className="row"><Check label="All caps" on={t.text.uppercase} set={uppercase => text({ uppercase })} /><Check label="Shadow" on={t.text.shadow} set={shadow => text({ shadow })} /><Check label="Shrink long words to fit" on={t.text.shrinkToFit} set={shrinkToFit => text({ shrinkToFit })} /></div>
      <h3>Where the words go</h3>
      <div className="row"><Field label="Left"><Num value={t.textBox.x} max={1900} set={x => box({ x })} /></Field><Field label="Top"><Num value={t.textBox.y} max={1060} set={y => box({ y })} /></Field><Field label="Width"><Num value={t.textBox.w} min={20} max={1920} set={w => box({ w })} /></Field><Field label="Height"><Num value={t.textBox.h} min={20} max={1080} set={h => box({ h })} /></Field></div>
      <h3>Background when no media is playing</h3>
      <div className="row"><Field label="Color"><ColorBox label="Background color" value={t.background} set={background => edit({ background })} /></Field>
        <Field label="Picture or video"><Pick label="Picture or video" value={t.media ? (s.show.media.find(m => m.path === t.media!.path)?.id ?? 'own') : ''} set={v => { if (v !== 'own') edit({ media: s.show.media.find(m => m.id === v) }); }}
          options={[{ id: '', title: 'None' }, ...(t.media && !s.show.media.some(m => m.path === t.media!.path) ? [{ id: 'own', title: M.mediaName(t.media) }] : []), ...s.show.media.filter(m => m.kind === 'image' || m.kind === 'video').map(m => ({ id: m.id, title: M.mediaName(m) }))]} /></Field></div>
    </div></div>
  </Dialog>;
}

const outputKey = (o: Output) => (o.kind === 'display' ? `d${o.id}` : o.kind);
export function Screens({ s, onClose }: { s: AppState; onClose: () => void }) {
  const show = s.show, [lookID, setLook] = useState(show.lookID ?? show.looks[0].id), look = show.looks.find(l => l.id === lookID) ?? show.looks[0];
  const screens = (f: (x: M.ScreenConfig[]) => M.ScreenConfig[]) => void call('editShow', { screens: f(show.screens) }), one = (id: string, x: Partial<M.ScreenConfig>) => screens(l => l.map(y => (y.id === id ? { ...y, ...x } : y)));
  const setLooks = (l: M.Look[]) => void call('editShow', { looks: l }), inLook = (id: string, x: Partial<M.ScreenLook>) => setLooks(show.looks.map(l => (l.id === look.id ? M.withLookFor(l, id, { ...M.lookFor(l, id), ...x }) : l)));
  return <Dialog title="Screens" wide onClose={onClose} footer={<><Check label="Outputs on" on={s.outputsOn} set={v => void call('setOutputsOn', v)} /><span className="grow" /><button className="primary" onClick={onClose}>Done</button></>}>
    <h3>Where each screen goes on this computer</h3>
    {s.outputs.map(o => { const c = show.screens.find(x => x.id === o.screenID); return c && <div key={c.id} className="row end screen-row">
      <Field label="Screen"><input key={c.name} defaultValue={c.name} onBlur={e => { if (e.target.value.trim() && e.target.value !== c.name) one(c.id, { name: e.target.value.trim() }); }} /></Field>
      <Field label="Shows"><Pick label="Shows" value={c.role} set={role => one(c.id, { role })} options={[{ id: 'audience', title: 'Slides and media' }, { id: 'stage', title: 'Stage display' }]} /></Field>
      <Field label="Goes to"><Pick label="Goes to" value={outputKey(o.output)} set={v => { const d = s.displays.find(x => `d${x.id}` === v); void call('setOutput', c.id, d ? { kind: 'display', id: d.id, name: d.name, width: d.width, height: d.height } : { kind: v as 'none' | 'window' }); }}
        options={[{ id: 'none', title: 'Nowhere' }, { id: 'window', title: 'A window, for testing' }, ...s.displays.map(d => ({ id: `d${d.id}`, title: `${d.name}, ${d.width} × ${d.height}${d.operator ? ' (this window is here)' : ''}` })), ...(o.output.kind === 'display' && !s.displays.some(d => o.output.kind === 'display' && d.id === o.output.id) ? [{ id: outputKey(o.output), title: `${o.output.name} (not connected)` }] : [])]} /></Field>
      <button className="danger" disabled={show.screens.length < 2} onClick={() => { if (confirm(`Delete the screen "${c.name}"?`)) screens(l => l.filter(x => x.id !== c.id)); }}>Delete</button>
      {o.note ? <span className="error">{o.note}</span> : o.open && <span className="good">On</span>}
    </div>; })}
    <button onClick={() => screens(l => [...l, { id: M.uuid(), name: `Screen ${l.length + 1}`, role: 'audience', output: { none: {} }, width: 1920, height: 1080, enabled: true }])}>Add a screen</button>
    <h3>Looks: what each screen shows</h3>
    <div className="row end"><Field label="Look"><Pick label="Look" value={look.id} set={setLook} options={show.looks.map(l => ({ id: l.id, title: l.name + (l.id === show.lookID ? ' (live)' : '') }))} /></Field>
      <Field label="Its name"><input key={look.id + look.name} defaultValue={look.name} onBlur={e => { if (e.target.value.trim() && e.target.value !== look.name) setLooks(show.looks.map(l => (l.id === look.id ? { ...l, name: e.target.value.trim() } : l))); }} /></Field>
      <button onClick={() => { const n = { ...structuredClone(look), id: M.uuid(), name: look.name + ' copy' }; setLooks([...show.looks, n]); setLook(n.id); }}>Duplicate</button>
      <button className="danger" disabled={show.looks.length < 2 || look.id === show.lookID} title={look.id === show.lookID ? 'Switch to another look first' : undefined} onClick={() => setLooks(show.looks.filter(l => l.id !== look.id))}>Delete</button></div>
    <table><thead><tr><th>Screen</th>{M.LAYERS.map(l => <th key={l.id}>{l.title}</th>)}<th>Theme or layout</th></tr></thead><tbody>{show.screens.map(c => { const x = M.lookFor(look, c.id); return <tr key={c.id}><td>{c.name}</td>
      {M.LAYERS.map(l => <td key={l.id}>{c.role === 'audience' && <input type="checkbox" aria-label={`${c.name}: ${l.title}`} checked={x.layers.includes(l.id)} onChange={e => inLook(c.id, { layers: M.ALL_LAYERS.filter(y => (y === l.id ? e.target.checked : x.layers.includes(y))) })} />}</td>)}
      <td>{c.role === 'audience' ? <Pick label={`${c.name}: theme`} value={x.lowerThirdID ? 'l' + x.lowerThirdID : (x.themeID ?? '')} set={v => inLook(c.id, v[0] === 'l' ? { lowerThirdID: v.slice(1), themeID: undefined } : { themeID: v || undefined, lowerThirdID: undefined })} options={[{ id: '', title: "Each song's own" }, ...show.themes.map(t => ({ id: t.id, title: t.name })), ...show.lowerThirds.map(t => ({ id: 'l' + t.id, title: `Lower third: ${t.name}` }))]} />
        : <Pick label={`${c.name}: layout`} value={x.stageLayoutID ?? ''} set={v => inLook(c.id, { stageLayoutID: v || undefined })} options={[{ id: '', title: "The screen's own" }, ...show.stageLayouts.map(t => ({ id: t.id, title: t.name }))]} />}</td></tr>; })}</tbody></table>
  </Dialog>;
}
