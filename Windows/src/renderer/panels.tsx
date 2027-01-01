// The right side of the operator window: what is live, what clears it, and the tools for the service.
import { PluginPanels } from './plugins.tsx';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as M from '../core/model.ts';
import { az, byName, ordered } from '../core/sort.ts';
import { PlayMark } from './plays.tsx';
import { useFind } from './find.tsx';
import { useSort } from './sort.tsx';
import { formatTime, messageFields, renderMessage, timerColor, timerValue } from '../core/live.ts';
import { layoutView, screenView, themeFills } from '../core/view.ts';
import { nextName } from '../core/names.ts';
import type { AppState, Surface } from '../core/api.ts';
import { mixOf, type Mix } from '../core/mix.ts';
import { leave, route } from './mix.ts';
import { bridge, call } from './bridge.ts';
import { describe, MacroEditor } from './actions.tsx';
import { MediaInspector } from './inspector.tsx';
import { useOther } from './pickmedia.tsx';
import { Media } from './slide.tsx';
import { Designer } from './object.tsx';
import { music, Playing } from './playing.tsx';
import { Screen } from './screen.tsx';
import { isMultiview } from './stage.tsx';
import { useNow } from './words.tsx';
import { Ask, Check, ClockTime, ColorBox, editShow, Field, Length, type MenuItem, message, Num, perform, Pick, Popover, Tabs } from './kit.tsx';

/** What the preview can show: any output, or a layout that watches several. */
export function Monitor({ s, shows, setShows, edit }: { s: AppState; shows?: string; setShows: (id: string) => void; edit: (layout: string) => void }) {
  const views = s.show.stageLayouts.filter(isMultiview), l = views.find(x => x.id === shows), c = s.show.screens.find(x => x.id === shows) ?? (M.mainScreen(s.show) as M.ScreenConfig | undefined), size = l || !c ? l?.shape ?? { w: 1920, h: 1080 } : { w: c.width, h: c.height };
  const v = useMemo(() => (l ? layoutView(s, s.live, l) : c && screenView(s, s.live, c.id)), [s.show, s.presentations, s.live, c?.id, l]);
  const make = () => { const n = M.multiview(s.show); n.name = nextName('Multiview', s.show.stageLayouts.map(x => x.name)); void call('editShow', { stageLayouts: [...s.show.stageLayouts, n] }).then(() => { setShows(n.id); edit(n.id); }); };
  return <section className="monitor"><div className="row preview-pick"><select aria-label="Preview shows" value={l?.id ?? c?.id ?? ''} onChange={e => (e.target.value === '+' ? make() : setShows(e.target.value))}>
      <optgroup label="Outputs">{az(s.show.screens).map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</optgroup><optgroup label="Multiviews">{az(views).map(x => <option key={x.id} value={x.id}>{x.name}</option>)}<option value="+">New multiview…</option></optgroup></select>{l && <button onClick={() => edit(l.id)}>Edit…</button>}</div>
    <div className="monitor-picture" data-testid="monitor" title={l?.name ?? c?.name} style={{ aspectRatio: `${size.w} / ${size.h}`, width: `min(100%, var(--picture, 100vh) * ${size.w / size.h})` }}>{v && <Screen key={v.screenID} v={v} sound={s.audible ? undefined : { volume: s.prefs.videoVolume, device: s.prefs.soundDevice, mix: mixOf(s.prefs, s.surfaces, s.outputsOn, 'video') }} />}</div><Playing s={s} /></section>;
}

/** What a stage display shows for now. Nothing is saved: the next look or stage layout, from a macro or a slide, takes over. */
function StageNow({ s, screen }: { s: AppState; screen: M.ScreenConfig }) {
  const look = s.show.looks.find(l => l.id === s.show.lookID) ?? s.show.looks[0], own = look && M.lookFor(look, screen.id).stageLayoutID, all = s.show.stageLayouts, usual = all.find(l => l.id === own) ?? all.find(l => l.id === screen.stageLayoutID) ?? all[0], now = s.live.stageLayouts[screen.id];
  const list = (f?: string) => az(all.filter(l => (l.folder || undefined) === f)).map(l => <option key={l.id} value={l.id}>{l.name}</option>);
  return <div className="row stage-now"><span className="muted">Layout now</span><select className="grow" aria-label={`${screen.name}: layout now`} title="Changes it live, until a macro, a slide or a look changes it. Nothing is saved." value={all.some(l => l.id === now) ? now : ''} onChange={e => perform({ setStageLayout: { screen: screen.id, layout: e.target.value } })}>
    <option value="">As usual: {usual?.name}</option>{list()}{[...new Set(all.map(l => l.folder).filter((f): f is string => !!f))].sort(byName).map(f => <optgroup key={f} label={f}>{list(f)}</optgroup>)}</select></div>;
}

/** Each output on or off, and the way to set them up. */
export function OutputsMenu({ s, outputs, looks, stage }: { s: AppState; outputs: () => void; looks: () => void; stage: () => void }) {
  const open = (o: Surface) => s.surfaceStates.some(x => x.id === o.id && x.open), sent = (o: Surface, id: string) => open(o) && !s.screensOff.includes(id), live = s.surfaces.filter(o => o.regions.some(r => sent(o, r.screenID))).length;
  const trouble = [...new Set(s.surfaceStates.flatMap(x => x.notes))];
  const line = (o: Surface, id: string, name: string, part: boolean) => { const c = s.show.screens.find(x => x.id === id); return <div key={id} className={part ? 'part' : ''}><div className="row"><label className="switch"><input type="checkbox" checked={o.on && !s.screensOff.includes(id)} disabled={!o.on} onChange={e => void call('setScreenOn', id, e.target.checked)} /><i /><span>{name}</span></label><span className="grow" />{!o.on && <small className="muted">{o.kind === 'display' && !o.display ? 'no display chosen' : 'off in Outputs'}</small>}{sent(o, id) && <i className="dot on" />}</div>{c?.role === 'stage' && <StageNow s={s} screen={c} />}</div>; };
  return <Popover right className={live ? 'on-air' : ''} label={live ? `Outputs: ${live} on ▾` : 'Outputs ▾'}>{close => <div className="screens-menu">
    {s.surfaces.map(o => (o.regions.length === 1 ? line(o, o.regions[0].screenID, o.name, false) : <div key={o.id}><div className="row muted">{o.name}</div>{o.regions.map(r => line(o, r.screenID, r.name ?? '', true))}</div>))}
    {trouble.map(t => <p key={t} className="error">{t}</p>)}{s.advice.rate && <p className="muted">{s.advice.rate}</p>}
    <hr /><Check label="All outputs on" on={s.outputsOn} set={v => void call('setOutputsOn', v)} />
    <button className="row-button" onClick={() => { close(); outputs(); }}>Set up outputs…</button><button className="row-button" onClick={() => { close(); looks(); }}>Looks and layers…</button><button className="row-button" onClick={() => { close(); stage(); }}>Stage display layouts…</button></div>}</Popover>;
}

const KEYS: Record<string, string> = Object.fromEntries(M.LAYERS.map((x, i) => [x.id, `F${6 - i}`]));
export function Clears({ s }: { s: AppState }) {
  const l = s.live, main = M.mainLayer(s.show), mainMedia = M.mainMediaLayer(s.show);
  const themed = themeFills(s, l), lit = (id: string) => !!l.layers[id] || themed.includes(id) || (id === main && !!l.slide) || (id === mainMedia && !!l.media) || (id === 'announcements' && !!l.announcement) || (id === 'props' && l.props.length > 0) || (id === 'messages' && !!l.message);
  return <section className="clears"><button className="clear-all" onClick={() => perform({ clearAll: {} })}>Clear all <kbd>F1</kbd></button>
    {[...M.layersOf(s.show)].reverse().map(x => <button key={x.id} className={lit(x.id) ? 'lit' : ''} disabled={!lit(x.id)} onClick={() => perform({ clear: { _0: x.id } })}>{x.name} {KEYS[x.id] && <kbd>{KEYS[x.id]}</kbd>}</button>)}
    <button disabled={!s.show.logo} className={l.logo ? 'lit' : ''} title={s.show.logo ? undefined : 'Choose a logo in Settings, or right-click a picture in Media'} onClick={() => perform({ clearToLogo: {} })}>Logo</button></section>;
}
export function Looks({ s }: { s: AppState }) {
  const by = useSort('looks'), f = useFind('Find a look', { many: s.show.looks.length });
  return <section className="looks"><div className="row side-head"><h3 className="grow">Look</h3>{by.button}</div>{f.box}<div className="chips">{by.sort(s.show.looks.filter(l => f.has(l.name)), l => l.name).map(l => <button key={l.id} aria-pressed={l.id === s.show.lookID} onClick={() => perform({ setLook: { _0: l.id } })}>{l.name}</button>)}</div></section>;
}

const TABS = ['Media', 'Music', 'Macros', 'Timers', 'Messages', 'Overlays'] as const;
type PopMenu = (e: React.MouseEvent, items: MenuItem[]) => void;
export function Tools({ s, menu, toast, inputs }: { s: AppState; menu: PopMenu; toast: (t: string) => void; inputs: () => void }) {
  const [chosen, setTab] = useState<(typeof TABS)[number] | 'Plugins'>('Media'), some = s.plugins.some(p => p.panel.length || (p.on && p.state !== 'running')), tab = chosen === 'Plugins' && !some ? 'Media' : chosen;
  return <section className="tools"><Tabs value={tab} set={setTab} options={some ? [...TABS, 'Plugins' as const] : TABS} />
    <div className="tab-body">{tab === 'Plugins' ? <PluginPanels s={s} toast={toast} /> : tab === 'Media' ? <MediaBin s={s} menu={menu} toast={toast} inputs={inputs} /> : tab === 'Music' ? <MusicLists s={s} menu={menu} toast={toast} /> : tab === 'Macros' ? <Macros s={s} menu={menu} /> : tab === 'Timers' ? <Timers s={s} menu={menu} /> : tab === 'Messages' ? <Messages s={s} /> : <Overlays s={s} menu={menu} />}</div></section>;
}

function MediaBin({ s, menu, toast, inputs }: { s: AppState; menu: PopMenu; toast: (t: string) => void; inputs: () => void }) {
  const items = s.show.media, set = (media: M.MediaRef[]) => editShow({ media }), change = (m: M.MediaRef, x: Partial<M.MediaRef>) => set(items.map(y => (y.id === m.id ? { ...y, ...x } : y)));
  const by = useSort('media'), [folder, setFolder] = useState<string>(), [find, setFind] = useState(''), [ask, setAsk] = useState<{ title: string; start?: string; ok: (v: string) => void }>(), [open, setOpen] = useState<string>();
  const folders = [...new Set([...(s.show.mediaFolders ?? []), ...items.map(m => m.folder).filter((f): f is string => !!f)])].sort((a, b) => (by.order === 'za' ? byName(b, a) : byName(a, b))), here = folder !== undefined && folders.includes(folder) ? folder : undefined;
  const words = find.toLowerCase().split(/\s+/).filter(Boolean), shown = by.sort(items.filter(m => (words.length ? words.every(w => `${M.mediaName(m)} ${m.path.split(/[\\/]/).pop()} ${m.folder ?? ''}`.toLowerCase().includes(w)) : (m.folder ?? undefined) === here)), M.mediaName);
  const others = useOther(s.show, words.length > 0), extra = words.length ? by.sort(others.filter(m => words.every(w => `${M.mediaName(m)} ${m.path.split('/').pop()}`.toLowerCase().includes(w))), M.mediaName) : [];
  const make = (then?: (f: string) => void) => setAsk({ title: 'New folder', ok: f => { editShow({ mediaFolders: [...new Set([...folders, f])] }); then?.(f); } });
  const rename = (f: string) => setAsk({ title: 'Rename folder', start: f, ok: v => { editShow({ mediaFolders: folders.map(x => (x === f ? v : x)), media: items.map(m => (m.folder === f ? { ...m, folder: v } : m)) }); if (here === f) setFolder(v); } });
  const dropOn = (f?: string) => (e: React.DragEvent) => { const id = e.dataTransfer.getData('text/media'), m = items.find(x => x.id === id); if (m) { e.preventDefault(); e.stopPropagation(); change(m, { folder: f }); } };
  const over = (e: React.DragEvent) => { if (e.dataTransfer.types.includes('text/media')) e.preventDefault(); }, inspected = items.find(m => m.id === open);
  return <><div className="row bar"><button onClick={() => void call('addMedia').then(l => { if (here && l.length) editShow({ media: [...items, ...l.filter(m => !items.some(x => x.path === m.path))].map(m => (l.some(x => x.path === m.path) ? { ...m, folder: here } : m)) }); }, e => toast(message(e)))}>Add…</button><button onClick={inputs} title="Cameras, capture cards and NDI">Camera…</button><button onClick={() => make()}>New folder</button><input className="grow" type="search" placeholder="Find" aria-label="Find media" value={find} onChange={e => setFind(e.target.value)} />{by.button}</div>
    {here !== undefined && !words.length && <button className="quiet" onDragOver={over} onDrop={dropOn(undefined)} onClick={() => setFolder(undefined)}>‹ All media</button>}{here !== undefined && !words.length && <b> {here}</b>}
    {!items.length && <p className="muted">Drop pictures, video or music here. They're copied into the library, so they're there on every computer that opens it.</p>}
    <div className="media-grid">{here === undefined && !words.length && folders.map(f => { const l = items.filter(m => m.folder === f); return <button key={f} className="media-item folder" onClick={() => setFolder(f)} onDragOver={over} onDrop={dropOn(f)} onContextMenu={e => menu(e, [{ title: 'Rename…', run: () => rename(f) }, { title: 'Remove the folder, keep its media', danger: true, run: () => editShow({ mediaFolders: folders.filter(x => x !== f), media: items.map(m => (m.folder === f ? { ...m, folder: undefined } : m)) }) }])}><span className="media-thumb stack">{l.filter(m => m.kind !== 'audio').slice(0, 4).map(m => <span key={m.id}><Media m={m} small live={false} /></span>)}</span><span className="media-name">▸ {f} ({l.length})</span></button>; })}
      {shown.map(m => { const on = M.showsSame(m, m.kind === 'audio' ? s.live.audio : s.live.media); return <button key={m.id} draggable onDragStart={e => e.dataTransfer.setData('text/media', m.id)} className={`media-item ${on ? 'live' : ''}`} onClick={() => perform({ playMedia: { _0: m } })} title={m.path} onContextMenu={e => menu(e, [
        { title: 'Media settings…', run: () => setOpen(m.id) }, { title: 'Rename…', run: () => setAsk({ title: 'Rename', start: M.mediaName(m), ok: name => change(m, { name }) }) },
        { title: 'Move to', items: [{ title: 'No folder', on: !m.folder, run: () => change(m, { folder: undefined }) }, ...az(folders).map(f => ({ title: f, on: m.folder === f, run: () => change(m, { folder: f }) })), { title: 'New folder…', run: () => setAsk({ title: 'New folder', ok: f => editShow({ mediaFolders: [...new Set([...folders, f])], media: items.map(y => (y.id === m.id ? { ...y, folder: f } : y)) }) }) }] },
        ...(m.kind === 'image' ? [{ title: 'Use as the logo', run: () => editShow({ logo: m }) }] : []), { title: 'Take out of the list', danger: true, run: () => set(items.filter(x => x.id !== m.id)) }])}>
        <span className="media-thumb">{m.kind === 'audio' ? <span className="note">♪</span> : <Media m={m} small live={false} />}<PlayMark l={[m]} /></span><span className="media-name">{M.mediaName(m)}</span></button>; })}</div>
    {extra.length > 0 && <><h3>In the library, not in this list</h3><div className="media-grid">{extra.slice(0, 60).map(m => <button key={m.path} className={`media-item ${M.showsSame(m, s.live.media) ? 'live' : ''}`} title={m.path} onClick={() => perform({ playMedia: { _0: m } })} onContextMenu={e => menu(e, [{ title: 'Add to this list', run: () => set([...items, m]) }])}><span className="media-thumb"><Media m={m} small live={false} /></span><span className="media-name">{M.mediaName(m)}</span></button>)}</div></>}
    {words.length > 0 && !shown.length && !extra.length && <p className="muted">Nothing found.</p>}
    {ask && <Ask {...ask} onClose={() => setAsk(undefined)} />}{inspected && <MediaInspector m={inspected} show={s.show} where="Everywhere it's played from the media list" set={m => set(items.map(y => (y.id === m.id ? m : y)))} onClose={() => setOpen(undefined)} />}</>;
}

/** Lists of music for before and after the service. */
function MusicLists({ s, menu, toast }: { s: AppState; menu: PopMenu; toast: (t: string) => void }) {
  const by = useSort('music lists'), lists = M.audioLists(s.show), f = useFind('Find music', { many: lists.length + lists.reduce((n, x) => n + x.tracks.length, 0) }), set = (audioPlaylists: M.AudioPlaylist[]) => editShow({ audioPlaylists }), [open, setOpen] = useState<string>(), l = lists.find(x => x.id === open), [ask, setAsk] = useState<{ title: string; start?: string; ok: (v: string) => void }>(), now = s.live.music;
  const edit = (x: Partial<M.AudioPlaylist>) => set(lists.map(y => (y.id === l!.id ? { ...y, ...x } : y))), track = (m: M.MediaRef): M.MediaRef => ({ ...m, id: M.uuid(), loop: false });
  const add = () => void call('addMedia').then(r => { const a = r.filter(m => m.kind === 'audio'); if (a.length) edit({ tracks: [...l!.tracks, ...a.map(track)] }); else if (r.length) toast("Those aren't sound files. Pictures and video are under Media."); }, e => toast(message(e)));
  const library = s.show.media.filter(m => m.kind === 'audio');
  const move = (from: string, to: string) => { const t = [...l!.tracks], i = t.findIndex(x => x.id === from), k = t.findIndex(x => x.id === to); if (i < 0 || k < 0) return; const [m] = t.splice(i, 1); t.splice(k, 0, m); edit({ tracks: t }); };
  return <>{l ? <><div className="row bar"><button className="quiet" onClick={() => setOpen(undefined)}>‹ All lists</button><b className="grow">{l.name}</b><button className="primary" disabled={!l.tracks.length} onClick={() => perform({ playAudioPlaylist: { _0: l.id } })}>Play</button></div>
      <div className="row"><Check label="Shuffle" on={l.shuffle} set={shuffle => edit({ shuffle })} /><Check label="Start again at the end" on={l.loop} set={loop => edit({ loop })} /><span className="grow" />{l.tracks.length > 1 && <button className="quiet" title="Puts the tracks in another order, which is the order they play in" onClick={e => menu(e, [{ title: 'Put in order of name, A to Z', run: () => edit({ tracks: ordered(l.tracks, 'az', M.mediaName) }) }, { title: 'Put in order of name, Z to A', run: () => edit({ tracks: ordered(l.tracks, 'za', M.mediaName) }) }, { title: 'Turn the order around', run: () => edit({ tracks: [...l.tracks].reverse() }) }])}>⇅</button>}</div>
      <div className="tracks">{l.tracks.map(t => { const on = now?.list === l.id && now.order[now.at] === t.id; return <button key={t.id} className={`row-button ${on ? 'live' : ''}`} draggable onDragStart={e => e.dataTransfer.setData('text/track', t.id)} onDragOver={e => { if (e.dataTransfer.types.includes('text/track')) e.preventDefault(); }} onDrop={e => { e.preventDefault(); move(e.dataTransfer.getData('text/track'), t.id); }}
        title="Plays from here on" onClick={() => perform({ playAudioPlaylist: { _0: l.id, from: t.id } })} onContextMenu={e => menu(e, [{ title: 'Rename…', run: () => setAsk({ title: 'Rename', start: M.mediaName(t), ok: name => edit({ tracks: l.tracks.map(x => (x.id === t.id ? { ...x, name } : x)) }) }) }, { title: 'Take off this list', danger: true, run: () => edit({ tracks: l.tracks.filter(x => x.id !== t.id) }) }])}>{on ? '♪ ' : ''}{M.mediaName(t)}</button>; })}{!l.tracks.length && <p className="muted">Nothing on it yet.</p>}</div>
      <div className="row"><button onClick={add}>Add files…</button>{library.length > 0 && <button onClick={e => menu(e, ordered(library, 'az', M.mediaName).map(m => ({ title: M.mediaName(m), run: () => edit({ tracks: [...l.tracks, track(m)] }) })))}>Add from Media ▾</button>}</div></>
    : <>{!lists.length && <p className="muted">A list of music plays one track after another, like before a service.</p>}{lists.length > 1 && <div className="row">{f.box ?? <span className="grow" />}{by.button}</div>}{by.sort(lists.filter(x => f.has(x.name) || x.tracks.some(t => f.has(M.mediaName(t)))), x => x.name).map(x => <div key={x.id} className="row track-list" onContextMenu={e => menu(e, [{ title: 'Rename…', run: () => setAsk({ title: 'Rename', start: x.name, ok: name => set(lists.map(y => (y.id === x.id ? { ...y, name } : y))) }) }, { title: 'Delete', danger: true, run: () => set(lists.filter(y => y.id !== x.id)) }])}><button className="row-button grow" onClick={() => setOpen(x.id)}>{now?.list === x.id ? '♪ ' : ''}{x.name} <small className="muted">{x.tracks.length}</small></button><button disabled={!x.tracks.length} onClick={() => perform({ playAudioPlaylist: { _0: x.id } })}>Play</button></div>)}
      <button onClick={() => { const n: M.AudioPlaylist = { id: M.uuid(), name: nextName('New list', lists.map(x => x.name)), tracks: [], shuffle: false, loop: false, crossfade: 0 }; set([...lists, n]); setOpen(n.id); }}>New list</button></>}
    {now && <div className="row"><button onClick={() => perform({ nextTrack: {} })}>Next track</button><button onClick={() => perform({ stopAudio: {} })}>Stop music</button></div>}{ask && <Ask {...ask} onClose={() => setAsk(undefined)} />}</>;
}

function Macros({ s, menu }: { s: AppState; menu: PopMenu }) {
  const by = useSort('macros'), [open, setOpen] = useState<string>(), l = s.show.macros, f = useFind('Find a macro', { many: l.length });
  return <>{!l.length && <p className="muted">No macros yet. A macro does several things with one click.</p>}{l.length > 1 && <div className="row">{f.box ?? <span className="grow" />}{by.button}</div>}<div className="macro-grid">{by.sort(l.filter(m => f.has(m.name)), m => m.name).map(m => <button key={m.id} draggable onDragStart={e => e.dataTransfer.setData('text/macro', m.id)} aria-pressed={s.live.momentID === m.id} title={m.actions.map(a => describe(a, s.show)).join('\n')} style={{ borderLeftColor: M.css(m.color) }} onClick={() => perform({ macro: { _0: m.id } })}
    onContextMenu={e => menu(e, [{ title: 'Edit…', run: () => setOpen(m.id) }, { title: 'Duplicate', run: () => editShow({ macros: [...l, { ...structuredClone(m), id: M.uuid(), name: m.name + ' copy' }] }) }, { title: 'Delete', danger: true, run: () => editShow({ macros: l.filter(x => x.id !== m.id) }) }])}>{m.name}</button>)}</div>
    <button style={{ marginTop: 8 }} onClick={() => { const m: M.Macro = { id: M.uuid(), name: 'New macro', color: M.hex('#8FD0C0')!, actions: [], moment: false }; editShow({ macros: [...l, m] }); setOpen(m.id); }}>New macro</button>{l.length > 0 && <p className="muted hint">Click to run one, drag it onto a slide, or right-click to edit it.</p>}{open && <MacroEditor show={s.show} id={open} onClose={() => setOpen(undefined)} />}</>;
}

const ORANGE = M.hex('#FF9F0A')!, RED = M.hex('#FF453A')!;
function Timers({ s, menu }: { s: AppState; menu: PopMenu }) {
  const by = useSort('timers'), f = useFind('Find a timer', { many: s.show.timers.length }), now = useNow(true), set = (timers: M.TimerDef[]) => void call('editShow', { timers });
  const change = (t: M.TimerDef, x: Partial<M.TimerDef>) => set(s.show.timers.map(y => (y.id === t.id ? { ...y, ...x } : y)));
  const [open, setOpen] = useState<string>();
  const more = (t: M.TimerDef) => { const up = t.kind === 'elapsed', l = t.colors ?? [], put = (colors: M.TimerDef['colors']) => change(t, { colors: colors?.length ? colors : undefined }), one = (id: string, x: Partial<(typeof l)[number]>) => put(l.map(c => (c.id === id ? { ...c, ...x } : c)));
    return <div className="timer-more">{!up && <Check label="Keep counting past zero" on={t.allowsOverrun} set={allowsOverrun => change(t, { allowsOverrun })} />}
      {l.map(c => <div key={c.id} className="row"><span className="muted">At</span><Length label="Changes color at" below={!up} value={c.at} set={at => one(c.id, { at })} /><span className="muted">{up ? 'counted' : c.at < 0 ? 'past the end' : 'left'}, turn</span><ColorBox label="Turns this color" alpha={false} value={c.color} set={color => one(c.id, { color })} /><span className="grow" /><button className="quiet" aria-label="Remove this color change" onClick={() => put(l.filter(x => x !== c))}>✕</button></div>)}
      <button onClick={() => put([...l, up ? { id: M.uuid(), at: 300, color: ORANGE } : l.some(c => c.at === 120) ? { id: M.uuid(), at: l.some(c => c.at === 0) ? 60 : 0, color: RED } : { id: M.uuid(), at: 120, color: ORANGE }])}>Add a color change</button></div>; };
  return <>{s.show.timers.length > 1 && <div className="row">{f.box ?? <span className="grow" />}{by.button}</div>}{by.sort(s.show.timers.filter(t => f.has(t.name)), t => t.name).map(t => { const run = s.live.timers[t.id], v = timerValue(t, run, now, s.show.serviceTimes), at = new Date(t.target), turned = timerColor(t, v); return <div key={t.id} className="timer" onContextMenu={e => menu(e, [{ title: 'Delete timer', danger: true, run: () => set(s.show.timers.filter(x => x.id !== t.id)) }])}>
    <div className="row"><input className="grow plain" aria-label="Timer name" key={t.name} defaultValue={t.name} onBlur={e => { if (e.target.value.trim() && e.target.value !== t.name) change(t, { name: e.target.value.trim() }); }} /><strong className={v < 0 ? 'over' : ''} style={turned && { color: M.css(turned) }}>{formatTime(v)}</strong></div>
    <div className="row"><Pick label="Kind" value={t.kind} set={kind => change(t, { kind })} options={[{ id: 'countdown', title: 'Count down' }, { id: 'countdownToTime', title: 'To a time' }, { id: 'elapsed', title: 'Count up' }, ...(s.show.serviceTimes.length ? [{ id: 'toNextService' as const, title: 'To next service' }] : [])]} />
      {t.kind === 'countdown' && <><Num label="Minutes" value={t.duration / 60} step={1} max={600} set={m => change(t, { duration: Math.round(m * 60) })} /><span className="muted">min</span></>}
      {t.kind === 'countdownToTime' && <ClockTime label="Time" hour={at.getHours()} minute={at.getMinutes()} set={(h, m) => { const d = new Date(); d.setHours(h, m, 0, 0); change(t, { target: M.isoDate(d) }); }} />}
      <span className="grow" /><button onClick={() => perform({ [run?.running ? 'stopTimer' : 'startTimer']: { _0: t.id } })}>{run?.running ? 'Stop' : 'Start'}</button><button onClick={() => perform({ resetTimer: { _0: t.id } })}>Reset</button></div>
    <button className="quiet timer-options" title="Colors and what happens at zero" aria-expanded={open === t.id} onClick={() => setOpen(open === t.id ? undefined : t.id)}>{open === t.id ? '▾' : '▸'} Options</button>{open === t.id && more(t)}</div>; })}
    <button onClick={() => set([...s.show.timers, { id: M.uuid(), name: 'New timer', kind: 'countdown', duration: 300, target: M.isoDate(), allowsOverrun: true, cues: [] }])}>Add a timer</button></>;
}

function Messages({ s }: { s: AppState }) {
  const by = useSort('messages', { usual: 'az' }), [id, setID] = useState(s.show.messages[0]?.id ?? ''), def = s.show.messages.find(m => m.id === id) ?? s.show.messages[0], [values, setValues] = useState<Record<string, string>>({}), [stage, setStage] = useState('');
  const [editing, setEditing] = useState<M.MessageDef>(), fields = def ? messageFields(def.template) : [], full = Object.fromEntries(fields.map(f => [f.name, values[f.name] ?? f.start]));
  const save = (m: M.MessageDef, e: M.SlideElement, name: string) => { const n = { ...m, name, template: e.text, style: e.style ?? m.style, box: e.box, fill: e.fill ?? M.CLEAR, rotation: e.rotation || undefined, bySize: e.bySize }; editShow({ messages: s.show.messages.some(x => x.id === m.id) ? s.show.messages.map(x => (x.id === m.id ? n : x)) : [...s.show.messages, n] }); setID(m.id); };
  return <>{def && <><div className="row end"><Field label="On the outputs"><Pick label="Message" value={def.id} set={v => { setID(v); setValues({}); }} options={by.sort(s.show.messages, m => m.name).map(m => ({ id: m.id, title: m.name }))} /></Field>{by.button}</div>
    {fields.map(f => <Field key={def.id + f.name} label={f.name}><input value={full[f.name]} onChange={e => setValues({ ...values, [f.name]: e.target.value })} /></Field>)}
    <p className="muted">{renderMessage(def.template, full)}</p>
    <div className="row"><button className="primary" onClick={() => perform({ showMessage: { _0: def.id, _1: full } })}>Show</button><button disabled={!s.live.message} onClick={() => perform({ hideMessage: {} })}>Hide</button><span className="grow" /><button onClick={() => setEditing(def)}>Edit…</button></div></>}
    <button onClick={() => setEditing({ id: M.uuid(), name: 'New message', template: '{Message}', style: M.textStyle({ size: 56 }), box: { x: 160, y: 900, w: 1600, h: 120 }, fill: M.rgba(0, 0, 0, 0.75) })}>New message</button>
    {editing && <Designer one title="Message" name={editing.name} show={s.show} items={[M.element({ id: editing.id, text: editing.template, box: editing.box, style: editing.style, fill: editing.fill, rotation: editing.rotation, bySize: editing.bySize })]} words={{ note: 'A word in braces, like {Name}, is a box you fill in before showing it. {Name=Sam} starts filled in. {time} and {timer:Countdown} fill themselves in.', drawn: t => t }} onSave={([e], name) => save(editing, e, name)} onDelete={s.show.messages.some(x => x.id === editing.id) ? () => editShow({ messages: s.show.messages.filter(x => x.id !== editing.id) }) : undefined} onClose={() => setEditing(undefined)} />}
    <hr /><Field label="To the stage only"><textarea rows={2} value={stage} onChange={e => setStage(e.target.value)} /></Field>
    <div className="row"><button disabled={!stage.trim()} onClick={() => perform({ stageMessage: { _0: stage.trim() } })}>Send to stage</button><button disabled={!s.live.stageMessage} onClick={() => perform({ hideStageMessage: {} })}>Hide</button></div></>;
}

function Overlays({ s, menu }: { s: AppState; menu: PopMenu }) {
  const by = useSort('overlays'), l = s.show.props, f = useFind('Find an overlay', { many: l.length }), [editing, setEditing] = useState<M.Prop>(), set = (props: M.Prop[]) => editShow({ props });
  return <>{!l.length && <p className="muted">No overlays yet. An overlay sits on top of everything else, like a logo bug or a banner.</p>}{l.length > 1 && <div className="row">{f.box ?? <span className="grow" />}{by.button}</div>}<div className="macro-grid">{by.sort(l.filter(p => f.has(p.name)), p => p.name).map(p => <button key={p.id} draggable onDragStart={e => e.dataTransfer.setData('text/overlay', p.id)} aria-pressed={s.live.props.includes(p.id)} onClick={() => perform({ toggleProp: { _0: p.id } })} onContextMenu={e => menu(e, [{ title: 'Edit…', run: () => setEditing(p) }, { title: 'Duplicate', run: () => set([...l, { ...structuredClone(p), id: M.uuid(), name: p.name + ' copy' }]) }, { title: 'Delete', danger: true, run: () => set(l.filter(x => x.id !== p.id)) }])}>{p.name}</button>)}</div>
    <button style={{ marginTop: 8 }} onClick={() => setEditing({ id: M.uuid(), name: 'New overlay', elements: [] })}>New overlay</button>{l.length > 0 && <p className="muted hint">Click to show or hide one, drag it onto a slide, or right-click to edit it.</p>}
    {editing && <Designer title="Overlay" name={editing.name} show={s.show} items={editing.elements} onSave={(elements, name) => set(l.some(x => x.id === editing.id) ? l.map(x => (x.id === editing.id ? { ...x, elements, name } : x)) : [...l, { ...editing, elements, name }])} onDelete={l.some(x => x.id === editing.id) ? () => set(l.filter(x => x.id !== editing.id)) : undefined} onClose={() => setEditing(undefined)} />}</>;
}

/** The click of the timing picture, on every other whole second, as the picture flashes. */
export function Clicks({ device }: { device?: string }) {
  useEffect(() => {
    const a = new AudioContext(); let done = 0;
    void (a as any).setSinkId?.(device ?? '').catch(() => {});
    const t = setInterval(() => {
      // Set ahead of time on the sound card's own clock, so a busy window doesn't move it.
      const next = Math.ceil(Date.now() / 2000) * 2000, wait = (next - Date.now()) / 1000;
      if (next === done || wait > 0.5) return;
      done = next;
      const o = a.createOscillator(), g = a.createGain(), at = a.currentTime + wait; o.frequency.value = 1000; g.gain.value = 0.4; o.connect(g).connect(a.destination); o.start(at); o.stop(at + 0.05);
    }, 100);
    return () => { clearInterval(t); void a.close(); };
  }, [device]);
  return null;
}

/** Plays music, which has no picture on any screen. It fades out rather than stopping dead. */
export function Music({ m, paused, level, device, mix }: { m?: M.MediaRef; paused: boolean; level: number; device?: string; mix?: Mix }) {
  const box = useRef<HTMLDivElement>(null), now = useRef<HTMLAudioElement>(null), key = m && m.id + m.path;
  useEffect(() => {
    if (!m) return;
    const a = Object.assign(new Audio(), { crossOrigin: 'anonymous', src: `media://file/${encodeURIComponent(m.path)}` }), full = Math.min(1, (m.adjust?.volume ?? 1) * level);
    a.loop = m.loop; a.volume = full; now.current = music.el = a; box.current!.append(a);
    a.onended = () => bridge.ended('audio', m.id);
    a.onerror = () => bridge.ended('audio', m.id);
    const tell = () => { if (now.current === a) void call('musicClock', { at: a.currentTime, long: Number.isFinite(a.duration) ? a.duration : 0, playing: !a.paused }); };
    for (const e of ['loadedmetadata', 'playing', 'pause', 'seeked']) a.addEventListener(e, tell);
    void a.play().catch(() => {});
    return () => {
      now.current = null; if (music.el === a) music.el = undefined; a.onended = a.onerror = null;
      const t = setInterval(() => { a.volume = Math.max(0, a.volume - full / 20); if (a.volume <= 0 || a.paused) { clearInterval(t); a.pause(); leave(a); a.remove(); } }, 60);
    };
  }, [key]);
  useEffect(() => { const a = now.current; if (a) { if (paused) a.pause(); else void a.play().catch(() => {}); } }, [paused]);
  useEffect(() => { const a = now.current; if (!a) return; a.volume = Math.min(1, (m?.adjust?.volume ?? 1) * level); route(a, { volume: 1, device, mix }); }, [key, level, device, JSON.stringify(mix)]);
  return <div ref={box} hidden />;
}
