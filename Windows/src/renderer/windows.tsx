// The windows for setting up screens and outputs, and looks and layers.
import { useState } from 'react';
import * as M from '../core/model.ts';
import type { AppState, DisplayRef, Region, Surface } from '../core/api.ts';
import { call } from './bridge.ts';
import { nextName } from '../core/names.ts';
import { Check, Dialog, editShow, Field, MenuButton, Name, Num, Pick, ThemePicker } from './kit.tsx';

const RATES = [23.976, 24, 25, 29.97, 30, 50, 59.94, 60];
const SIZES = ['1920 x 1080', '1280 x 720', '3840 x 2160', '2304 x 960', '1152 x 960', '1080 x 1920'];

export function Screens({ s, onClose, looks }: { s: AppState; onClose: () => void; looks: () => void }) {
  const show = s.show, surfaces = s.surfaces, setAll = (l: Surface[]) => void call('setSurfaces', l), one = (id: string, x: Partial<Surface>) => setAll(surfaces.map(y => (y.id === id ? { ...y, ...x } : y)));
  const screens = (l: M.ScreenConfig[]) => editShow({ screens: l }), screen = (id: string, x: Partial<M.ScreenConfig>) => screens(show.screens.map(y => (y.id === id ? { ...y, ...x } : y)));
  const fresh = (name: string, width = 1920, height = 1080): M.ScreenConfig => ({ id: M.uuid(), name, role: 'audience', output: { none: {} }, width, height, enabled: true });
  const add = (kind: Surface['kind']) => { const c = show.screens.find(x => !surfaces.some(o => o.regions.some(r => r.screenID === x.id))) ?? show.screens[0]; setAll([...surfaces, { id: M.uuid(), name: nextName({ display: 'New Display', ndi: 'New NDI', window: 'New Test Window' }[kind], surfaces.map(o => o.name)), kind, on: true, width: c.width, height: c.height, fps: 60, keying: 'none', regions: [{ screenID: c.id, x: 0, y: 0, w: c.width, h: c.height }] }]); };
  const ref = (v: string): DisplayRef | undefined => { const d = s.displays.find(x => String(x.id) === v); return d && { id: d.id, name: d.name, width: d.width, height: d.height }; };
  const rate = (o: Surface) => (o.kind === 'display' ? s.displays.find(d => d.id === o.display?.id)?.hz : o.fps) || 60;
  const resize = (o: Surface, w: number, h: number): Partial<Surface> => ({ width: w, height: h, regions: o.regions.map(r => ({ ...r, x: Math.round((r.x * w) / o.width), y: Math.round((r.y * h) / o.height), w: Math.round((r.w * w) / o.width), h: Math.round((r.h * h) / o.height) })) });
  const displays = (value: DisplayRef | undefined, set: (d: DisplayRef) => void, label: string) => <Pick label={label} value={value ? String(value.id) : ''} set={v => { const d = ref(v); if (d) set(d); }} options={[{ id: '', title: 'Choose a display' }, ...s.displays.map(d => ({ id: String(d.id), title: `${d.name}, ${d.width} × ${d.height}, ${d.hz} Hz${d.operator ? ' (this window is here)' : ''}` })), ...(value && !s.displays.some(d => d.id === value.id) ? [{ id: String(value.id), title: `${value.name} (not connected)` }] : [])]} />;
  /** Cuts an output into equal parts, keeping the screens that are on it and already fit. */
  const split = (o: Surface, across: number, down: number) => {
    const w = Math.floor(o.width / across), h = Math.floor(o.height / down), side = across === 3 ? ['Left', 'Center', 'Right'] : ['Left', 'Right'], fits = (c?: M.ScreenConfig) => !!c && c.width === w && c.height === h;
    const used = new Set(surfaces.filter(x => x.id !== o.id).flatMap(x => x.regions.map(r => r.screenID))), made: M.ScreenConfig[] = [], taken = new Set<string>();
    const regions = Array.from({ length: across * down }, (_, i): Region => {
      const own = show.screens.find(c => c.id === o.regions[i]?.screenID), free = show.screens.find(c => c.role === 'audience' && !used.has(c.id) && !taken.has(c.id) && fits(c));
      let c = fits(own) && !taken.has(own!.id) ? own! : free;
      if (!c) made.push((c = fresh((down > 1 ? (i < across ? 'Top ' : 'Bottom ') + side[i % across].toLowerCase() : side[i]), w, h)));
      taken.add(c.id);
      return { screenID: c.id, x: (i % across) * w, y: Math.floor(i / across) * h, w, h };
    });
    if (made.length) screens([...show.screens, ...made]);
    one(o.id, { regions });
  };
  return <Dialog title="Screens" size="wide" loose onClose={onClose} footer={<><Check label="All outputs on" on={s.outputsOn} set={v => void call('setOutputsOn', v)} /><span className="grow" /><button onClick={looks}>Looks and layers…</button><button className="primary" onClick={onClose}>Done</button></>}>
    <h3>Screens</h3><p className="muted">A screen is something people look at. It has its own picture, whichever cable or feed it goes out on.</p>
    <table><thead><tr><th>Name</th><th>Shows</th><th>Width</th><th>Height</th><th>Main</th><th /></tr></thead><tbody>{show.screens.map(c => <tr key={c.id}><td><Name label="Screen name" value={c.name} set={name => screen(c.id, { name })} /></td>
      <td><Pick label="Shows" value={c.role} set={role => screen(c.id, { role })} options={[{ id: 'audience', title: 'Slides and media' }, { id: 'stage', title: 'Stage display' }]} /></td>
      <td><Num label="Width" value={c.width} min={16} max={16384} set={width => screen(c.id, { width: Math.round(width) })} /></td><td><Num label="Height" value={c.height} min={16} max={16384} set={height => screen(c.id, { height: Math.round(height) })} /></td>
      <td>{c.role === 'audience' && <input type="radio" name="main-screen" aria-label={`${c.name} is the main screen`} checked={M.mainScreen(show).id === c.id} onChange={() => editShow({ mainScreenID: c.id })} />}</td>
      <td><button className="danger" disabled={show.screens.length < 2} onClick={() => { if (confirm(`Delete the screen "${c.name}"?`)) { screens(show.screens.filter(x => x.id !== c.id)); setAll(surfaces.map(o => ({ ...o, regions: o.regions.filter(r => r.screenID !== c.id) }))); } }}>Delete</button></td></tr>)}</tbody></table>
    <button onClick={() => screens([...show.screens, fresh(`Screen ${show.screens.length + 1}`)])}>Add a screen</button>
    <h3>Outputs on this computer</h3><p className="muted">An output is a cable or feed. It can carry one screen, or several cut out of one picture.</p>
    {surfaces.map(o => { const st = s.surfaceStates.find(x => x.id === o.id), region = (i: number, x: Partial<Region>) => one(o.id, { regions: o.regions.map((r, k) => (k === i ? { ...r, ...x } : r)) }); return <section key={o.id} className="output">
      <div className="row"><input type="checkbox" aria-label="On" checked={o.on} onChange={e => one(o.id, { on: e.target.checked })} /><Name className="grow" label={o.kind === 'ndi' ? 'NDI name' : 'Output name'} value={o.name} set={name => one(o.id, { name })} /><span className={st?.open ? 'good' : 'muted'}>{st?.open ? 'Sending' : 'Off'}</span><button className="danger" onClick={() => setAll(surfaces.filter(x => x.id !== o.id))}>Delete</button></div>
      <div className="row"><Field label="Kind"><Pick label="Kind" value={o.kind} set={kind => one(o.id, { kind, keying: kind === 'ndi' ? (o.keying === 'none' ? 'none' : 'alpha') : o.keying === 'none' ? 'none' : 'keyfill' })} options={[{ id: 'display', title: 'Display (HDMI and so on)' }, { id: 'ndi', title: 'NDI' }, { id: 'window', title: 'Test window' }]} /></Field>
        <Field label="Keying"><Pick label="Keying" value={o.keying} set={keying => one(o.id, { keying })} options={[{ id: 'none', title: 'None' }, ...(o.kind === 'ndi' ? [{ id: 'alpha' as const, title: 'Transparent background' }] : [{ id: 'keyfill' as const, title: 'Key and fill, two outputs' }])]} /></Field>
        {o.kind === 'display' ? <Field label={o.keying === 'keyfill' ? 'Fill goes to' : 'Goes to'}>{displays(o.display, d => one(o.id, { display: d, ...resize(o, d.width, d.height) }), 'Goes to')}</Field> : <>
          <Field label="Size"><span className="row"><Num label="Output width" value={o.width} min={16} max={16384} set={w => one(o.id, resize(o, Math.round(w), o.height))} />×<Num label="Output height" value={o.height} min={16} max={16384} set={h => one(o.id, resize(o, o.width, Math.round(h)))} /><Pick label="Common sizes" value="" set={v => { const [w, h] = v.split(' x ').map(Number); if (w) one(o.id, resize(o, w, h)); }} options={[{ id: '', title: '…' }, ...SIZES.map(id => ({ id, title: id }))]} /></span></Field>
          {o.kind === 'ndi' && <Field label="Frames a second"><Pick label="Frames a second" value={String(o.fps)} set={v => one(o.id, { fps: Number(v) })} options={RATES.map(r => ({ id: String(r), title: String(r) }))} /></Field>}</>}
        <Field label="Delay (frames)"><Num label="Delay in frames" value={Math.round(((o.delay ?? 0) * rate(o)) / 1000)} max={300} set={n => one(o.id, { delay: (Math.round(n) * 1000) / rate(o) })} /></Field>
        {o.keying === 'keyfill' && <Field label="Fill colors"><Pick label="Fill colors" value={o.straight ? 'straight' : 'pre'} set={v => one(o.id, { straight: v === 'straight' })} options={[{ id: 'pre', title: 'Premultiplied' }, { id: 'straight', title: 'Straight' }]} /></Field>}
        {o.kind === 'display' && o.keying === 'keyfill' && <Field label="Key goes to">{displays(o.keyDisplay, keyDisplay => one(o.id, { keyDisplay }), 'Key goes to')}</Field>}</div>
      {o.kind === 'display' && <p className="muted">A display runs at the size and refresh rate Windows gives it. <button className="link" onClick={() => void call('displaySettings')}>Change them in Windows</button></p>}
      <div className="row top-row"><div className="map" style={{ aspectRatio: `${o.width} / ${o.height}` }}>{o.regions.map((r, i) => <span key={i} style={{ left: `${(r.x / o.width) * 100}%`, top: `${(r.y / o.height) * 100}%`, width: `${(r.w / o.width) * 100}%`, height: `${(r.h / o.height) * 100}%` }}>{show.screens.find(c => c.id === r.screenID)?.name}</span>)}</div>
        <div className="grow">{o.regions.map((r, i) => { const c = show.screens.find(y => y.id === r.screenID); return <div key={i} className="row region"><Pick label="Screen" value={r.screenID} set={screenID => region(i, { screenID })} options={show.screens.map(y => ({ id: y.id, title: y.name }))} />
          {o.regions.length > 1 && <>{(['x', 'y', 'w', 'h'] as const).map((k, n) => <label key={k}>{['Left', 'Top', 'Width', 'Height'][n]}<Num label={['Left', 'Top', 'Width', 'Height'][n]} value={r[k]} min={n < 2 ? 0 : 16} max={16384} set={v => region(i, { [k]: Math.round(v) })} /></label>)}<button className="quiet" aria-label="Take out" onClick={() => one(o.id, { regions: o.regions.filter((_, k) => k !== i) })}>✕</button></>}
          {c && Math.abs(c.width / c.height - r.w / r.h) > 0.02 && <button className="link" title="So previews and the slide editor match" onClick={() => screen(c.id, { width: r.w, height: r.h })}>Make {c.name} {r.w} × {r.h}</button>}</div>; })}
          <div className="row"><MenuButton label="Split it ▾" items={() => [{ title: 'Left and right (2 × 1)', run: () => split(o, 2, 1) }, { title: 'Three across (3 × 1)', run: () => split(o, 3, 1) }, { title: 'Quarters (2 × 2)', run: () => split(o, 2, 2) }, { title: 'One screen', off: o.regions.length < 2, run: () => one(o.id, { regions: [{ ...o.regions[0], x: 0, y: 0, w: o.width, h: o.height }] }) }]} /><button onClick={() => { const c = show.screens.find(y => !o.regions.some(r => r.screenID === y.id)) ?? show.screens[0]; one(o.id, { regions: [...o.regions, { screenID: c.id, x: 0, y: 0, w: Math.min(c.width, o.width), h: Math.min(c.height, o.height) }] }); }}>Add a screen to it</button></div></div></div>
      {st?.notes.map(n => <p key={n} className="error">{n}</p>)}</section>; })}
    <div className="row"><button onClick={() => add('display')}>Add a display</button><button onClick={() => add('ndi')}>Add NDI</button><button onClick={() => add('window')}>Add a test window</button></div>
    {s.ndi && <p className="error">{s.ndi}</p>}
  </Dialog>;
}

export function Looks({ s, onClose }: { s: AppState; onClose: () => void }) {
  const show = s.show, [lookID, setLook] = useState(show.lookID ?? show.looks[0].id), look = show.looks.find(l => l.id === lookID) ?? show.looks[0], layers = M.layersOf(show), top = [...layers].reverse(), main = M.mainLayer(show), mainMedia = M.mainMediaLayer(show);
  const setLooks = (l: M.Look[]) => editShow({ looks: l }), inLook = (id: string, x: Partial<M.ScreenLook>) => setLooks(show.looks.map(l => (l.id === look.id ? M.withLookFor(l, id, { ...M.lookFor(l, id), ...x }) : l)));
  const setLayers = (l: M.LayerDef[]) => editShow({ layers: l }), move = (id: string, by: number) => { const l = [...layers], i = l.findIndex(x => x.id === id); [l[i], l[i + by]] = [l[i + by], l[i]]; setLayers(l); };
  const audience = show.screens.filter(c => c.role === 'audience'), stages = show.screens.filter(c => c.role === 'stage');
  const perScreen = () => {
    // Each new layer shows on its own screen alone, in every look, so media can be sent to one screen by name.
    const made = audience.filter(c => !layers.some(l => l.name === c.name)).map(c => ({ c, l: { id: M.uuid(), name: c.name } }));
    if (made.length) editShow({ layers: [...layers.slice(0, 1), ...made.map(m => m.l), ...layers.slice(1)], looks: show.looks.map(l => made.reduce((a, m) => { const w = M.lookFor(a, m.c.id); return M.withLookFor(a, m.c.id, { ...w, layers: [...w.layers, m.l.id] }); }, l)) });
  };
  const themeOf = (c: M.ScreenConfig) => { const x = M.lookFor(look, c.id); return <div className="field" key={c.id}><span>{c.name}</span>{x.lowerThirdID ? <button onClick={() => inLook(c.id, { lowerThirdID: undefined })}>Lower third bar: {show.lowerThirds.find(l => l.id === x.lowerThirdID)?.name} ✕</button> : <ThemePicker show={show} value={x.themeID} none="Each song's own" set={themeID => inLook(c.id, { themeID })} />}
    {!x.lowerThirdID && show.lowerThirds.length > 0 && <Pick label={`${c.name}: lower third bar`} value="" set={v => { if (v) inLook(c.id, { lowerThirdID: v, themeID: undefined }); }} options={[{ id: '', title: 'or a lower third bar…' }, ...show.lowerThirds.map(l => ({ id: l.id, title: l.name }))]} />}</div>; };
  return <Dialog title="Looks and layers" size="wide" loose onClose={onClose} footer={<><span className="grow muted">A look decides which layers each screen shows.</span><button className="primary" onClick={onClose}>Done</button></>}>
    <div className="row end"><Field label="Look"><Pick label="Look" value={look.id} set={setLook} options={show.looks.map(l => ({ id: l.id, title: l.name + (l.id === show.lookID ? ' (live)' : '') }))} /></Field><Field label="Its name"><Name label="Look name" value={look.name} set={name => setLooks(show.looks.map(l => (l.id === look.id ? { ...l, name } : l)))} /></Field>
      <button onClick={() => { const n = { ...structuredClone(look), id: M.uuid(), name: look.name + ' copy' }; setLooks([...show.looks, n]); setLook(n.id); }}>Duplicate</button><button className="danger" disabled={show.looks.length < 2 || look.id === show.lookID} title={look.id === show.lookID ? 'Switch to another look first' : undefined} onClick={() => { setLooks(show.looks.filter(l => l.id !== look.id)); setLook(show.lookID!); }}>Delete</button></div>
    <h3>Layers, front to back</h3>
    <div className="scroll-x"><table><thead><tr><th>Layer</th>{audience.map(c => <th key={c.id}>{c.name}</th>)}<th title="Its words stay when the next slide has none for it">Keeps words</th><th /></tr></thead><tbody>{top.map((l, i) => <tr key={l.id}><td><Name label="Layer name" value={l.name} set={name => setLayers(layers.map(x => (x.id === l.id ? { ...x, name } : x)))} /></td>
      {audience.map(c => { const x = M.lookFor(look, c.id); return <td key={c.id}><input type="checkbox" aria-label={`${l.name} on ${c.name}`} checked={x.layers.includes(l.id)} onChange={e => inLook(c.id, { layers: e.target.checked ? [...x.layers, l.id] : x.layers.filter(y => y !== l.id) })} /></td>; })}
      <td><input type="checkbox" aria-label={`${l.name} keeps its words`} disabled={l.id === main} checked={!!l.keeps} onChange={e => setLayers(layers.map(x => (x.id === l.id ? { ...x, keeps: e.target.checked } : x)))} /></td>
      <td className="nowrap"><button className="quiet" aria-label="Forward" disabled={!i} onClick={() => move(l.id, 1)}>↑</button><button className="quiet" aria-label="Back" disabled={i === top.length - 1} onClick={() => move(l.id, -1)}>↓</button><button className="quiet danger" aria-label={`Delete ${l.name}`} disabled={l.id === main || l.id === mainMedia} title={l.id === main || l.id === mainMedia ? 'This is a main layer' : undefined} onClick={() => { if (confirm(`Delete the layer "${l.name}"? What slides have on it stops showing.`)) setLayers(layers.filter(x => x.id !== l.id)); }}>✕</button></td></tr>)}</tbody></table></div>
    <div className="row"><button onClick={() => setLayers([...layers, { id: M.uuid(), name: `Layer ${layers.length + 1}` }])}>Add a layer</button><button onClick={perScreen}>Add a layer for each screen</button>{M.LAYERS.filter(l => !layers.some(x => x.id === l.id)).map(l => <button key={l.id} onClick={() => setLayers([...layers, { id: l.id, name: l.title }])}>Bring back {l.title}</button>)}</div>
    <div className="row gap"><Field label="Words go to, unless a slide says otherwise"><Pick label="Main layer for words" value={main} set={mainLayerID => editShow({ mainLayerID })} options={top.map(l => ({ id: l.id, title: l.name }))} /></Field><Field label="Media goes to, unless a slide says otherwise"><Pick label="Main layer for media" value={mainMedia} set={mainMediaLayerID => editShow({ mainMediaLayerID })} options={top.map(l => ({ id: l.id, title: l.name }))} /></Field></div>
    <h3>Theme on each screen, in this look</h3><div className="columns">{audience.map(themeOf)}{stages.map(c => { const x = M.lookFor(look, c.id); return <Field key={c.id} label={`${c.name}: layout`}><Pick label={`${c.name}: layout`} value={x.stageLayoutID ?? ''} set={v => inLook(c.id, { stageLayoutID: v || undefined })} options={[{ id: '', title: "The screen's own" }, ...show.stageLayouts.map(t => ({ id: t.id, title: t.name }))]} /></Field>; })}</div>
  </Dialog>;
}
