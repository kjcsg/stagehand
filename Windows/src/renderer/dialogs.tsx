import { CTRL } from '../core/platform.ts';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useUndo } from './undo.tsx';
import * as M from '../core/model.ts';
import { az } from '../core/sort.ts';
import { importText, isSheet } from '../core/import.ts';
import { lyricsText, parseLyrics } from '../core/lyrics.ts';
import { KEYS, chartKey } from '../core/chords.ts';
import { themeFor } from '../core/view.ts';
import type { AppState, BibleInfo, SongSite } from '../core/api.ts';
import { call } from './bridge.ts';
import { Canvas, Element, Media, Slide } from './slide.tsx';
import { Arrange } from './arrange.tsx';
import { adds, Board, Place, usePicks, type Held } from './board.tsx';
import { Ask, Check, ColorBox, Dialog, Field, MenuButton, message, Pick, ThemePicker, TransitionBox, themeFolders } from './kit.tsx';
import { MediaPicker, useLayerDrag } from './pickmedia.tsx';
import { changeElement, changeTheme, plainAt, spread, themeAt } from '../core/sizes.ts';
import { hasOwn, SizeBar, useSize } from './sizes.tsx';
import { drawnBox, heldBy, nameOf, newObjects, ObjectLook, OnLayer, useNudge, hasLetters, reordered, sharedOf, shareWith, Together, type Shared } from './object.tsx';
import { TextStyleBox } from './style.tsx';
import { Measure, useMeasured } from './words.tsx';

const SITES: [SongSite, string, string][] = [['songselect', 'SongSelect', "Needs your church's SongSelect account"], ['multitracks', 'MultiTracks', 'Its ProPresenter files need a MultiTracks subscription, and can be dropped in here'], ['hymnary', 'Hymnary.org', 'Hymns, free']];

export function NewSong({ folder, onClose, onMade }: { folder?: string; onClose: () => void; onMade: (id: string) => void }) {
  const [name, setName] = useState(''), [kind, setKind] = useState<M.PresentationKind>('song'), [text, setText] = useState(''), [per, setPer] = useState(0);
  // A song copied from SongSelect or a chord chart brings its title, author and number along.
  const sheet = useMemo(() => { if (!isSheet(text)) return undefined; try { return importText(text, ''); } catch { return undefined; } }, [text]), title = name.trim() || sheet?.name || '';
  const groups = useMemo(() => (!sheet ? parseLyrics(text, per) : per ? parseLyrics(lyricsText(sheet), per) : sheet.groups), [sheet, text, per]), slides = groups.reduce((n, g) => n + g.slides.length, 0);
  const make = async () => {
    const p = M.presentation({ ...(sheet ? { ccli: sheet.ccli, ...(sheet.key ? { key: sheet.key } : {}), ...(per ? {} : { arrangements: sheet.arrangements, arrangementID: sheet.arrangementID }) } : {}), name: title || 'Untitled', kind, ...(folder ? { folder } : {}), groups: groups.length ? groups : [M.group({ name: kind === 'song' ? 'Verse 1' : 'Slides', slides: [M.textSlide('')] })] });
    await call('update', p);
    onMade(p.id);
  };
  return <Dialog title="New presentation" size="wide" onClose={onClose} footer={<><span className="grow muted">{slides ? `${slides} slide${slides === 1 ? '' : 's'} in ${groups.map(g => g.name).join(', ')}` : ''}</span><button onClick={onClose}>Cancel</button><button className="primary" onClick={make}>Create</button></>}>
    <div className="row"><Field label="Name"><input autoFocus data-first value={name} placeholder={sheet?.name} onChange={e => setName(e.target.value)} /></Field>
      <Field label="Type"><Pick label="Type" value={kind} set={setKind} options={M.KINDS} /></Field>
      <Field label="Lines on a slide"><Pick label="Lines on a slide" value={String(per)} set={v => setPer(Number(v))} options={[{ id: '0', title: 'As pasted' }, ...[1, 2, 3, 4].map(n => ({ id: String(n), title: String(n) }))]} /></Field></div>
    {kind === 'song' && <div className="row find-song"><span className="muted">Find its words:</span>{SITES.map(([id, label, why]) => <button key={id} title={why} disabled={!title} onClick={() => void call('findSong', id, title)}>{label}</button>)}<span className="muted grow">{title ? 'Opens your web browser. Copy the words there and paste them below, or drop a file you downloaded onto the main window.' : 'Type a name first.'}</span></div>}
    {sheet && <p className="good">{[title, sheet.ccli.author, sheet.ccli.publisher && `© ${sheet.ccli.copyrightYear} ${sheet.ccli.publisher}`, sheet.ccli.songNumber && `CCLI ${sheet.ccli.songNumber}`].filter(Boolean).join(' · ')}</p>}
    <Field label="Words" hint="Start each group with its name, like Verse 1 or [Chorus]. A blank line starts a new slide."><textarea rows={16} value={text} onChange={e => setText(e.target.value)} /></Field>
  </Dialog>;
}

export function Details({ s, p, folders, onClose }: { s: AppState; p: M.Presentation; folders: string[]; onClose: () => void }) {
  const [d, set] = useState(p), key = chartKey(p), undoing = useUndo({ d }, x => set(x.d));
  const edit = (x: Partial<M.Presentation>) => set({ ...d, ...x }), ccli = (x: Partial<M.CCLIInfo>) => edit({ ccli: { ...d.ccli, ...x } });
  const save = async () => { if (d !== p) await call('update', { ...d, name: d.name.trim() || p.name }); onClose(); };
  return <Dialog title="Details" size="wide" onClose={save} footer={<>{undoing}<span className="grow" /><button onClick={() => { if (d === p || confirm('Throw away your changes?')) onClose(); }}>Cancel</button><button className="primary" onClick={save}>Save</button></>}>
    <div className="row"><Field label="Name"><input value={d.name} onChange={e => edit({ name: e.target.value })} /></Field>
      <Field label="Type"><Pick label="Type" value={d.kind} set={kind => edit({ kind })} options={M.KINDS} /></Field>
      <Field label="Folder"><Pick label="Folder" value={M.folderOf(d)} set={folder => edit({ folder })} options={az(folders).map(f => ({ id: f, title: f }))} /></Field>
      <div className="field"><span>Theme</span><ThemePicker show={s.show} value={d.themeID} set={themeID => edit({ themeID })} none="Follow the Theme for Its Type" slide={d.groups[0]?.slides[0]} /></div></div>
    <div className="row"><TransitionBox label="Words Transition" usual="Follow Global Word Transition" value={d.slideTransition} set={slideTransition => edit({ slideTransition })} /><TransitionBox label="Media Transition" usual="Follow Global Media Transition" value={d.mediaTransition} set={mediaTransition => edit({ mediaTransition })} /></div>
    <Check label="Loop back to the first slide at the end" on={d.loops} set={loops => edit({ loops })} />
    {key && <Field label="Band plays it in" hint={`The chart is in ${key}.`}><Pick label="Band plays it in" value={d.playKey ?? ''} set={v => edit({ playKey: v || undefined })} options={[{ id: '', title: `The chart's key (${key})` }, ...KEYS.map(k => ({ id: k + (key.endsWith('m') ? 'm' : ''), title: k + (key.endsWith('m') ? 'm' : '') }))]} /></Field>}
    <h3>Arrangement</h3><Arrange p={d} set={edit} />
    <h3>CCLI</h3>
    <div className="row"><Field label="Song number"><input value={d.ccli.songNumber} onChange={e => ccli({ songNumber: e.target.value })} /></Field><Field label="Author"><input value={d.ccli.author} onChange={e => ccli({ author: e.target.value })} /></Field>
      <Field label="Publisher"><input value={d.ccli.publisher} onChange={e => ccli({ publisher: e.target.value })} /></Field><Field label="Year"><input value={d.ccli.copyrightYear} onChange={e => ccli({ copyrightYear: e.target.value })} /></Field></div>
  </Dialog>;
}

export function Scripture({ s, more, onClose, onMade }: { s: AppState; more: () => void; onClose: () => void; onMade: (id: string) => void }) {
  const [ref, setRef] = useState(''), [numbers, setNumbers] = useState(false), [made, setMade] = useState<M.Presentation>(), [error, setError] = useState(''), [list, setList] = useState<BibleInfo[]>([]), [busy, setBusy] = useState(false);
  const bible = list.find(b => b.id === s.prefs.bible) ?? list[0];
  // Settings can add one while this is open.
  useEffect(() => { const f = () => void call('bibles').then(setList); f(); addEventListener('focusin', f); return () => removeEventListener('focusin', f); }, []);
  useEffect(() => {
    if (!ref.trim() || !bible) { setMade(undefined); setError(''); setBusy(false); return; }
    let live = true; setBusy(true);
    // A service is asked once the typing stops, not at every letter.
    const t = setTimeout(() => call('scripture', bible.id, ref, numbers).then(p => { if (live) { setMade(p); setError(''); } }, e => { if (live) { setMade(undefined); setError(message(e)); } }).finally(() => { if (live) setBusy(false); }), bible.from === 'online' ? 900 : 250);
    return () => { live = false; clearTimeout(t); };
  }, [ref, numbers, bible?.id]);
  const add = async () => { if (made && !busy) { await call('update', made); onMade(made.id); } };
  return <Dialog title="Add scripture" size="wide" loose onClose={onClose} footer={<><span className="grow muted">{busy && bible?.from === 'online' ? `Asking for the ${bible.abbreviation}…` : bible?.name}</span><button onClick={onClose}>Cancel</button><button className="primary" disabled={!made || busy} onClick={add}>Add slides</button></>}>
    <div className="row top-row"><Field label="Reference" hint="Several work too, with semicolons: Psalm 23; John 10:11-15"><input autoFocus data-first value={ref} placeholder="John 3:16-18" onChange={e => setRef(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') void add(); }} /></Field>
      <Field label="Bible"><Pick label="Bible" value={bible?.id ?? ''} set={id => (id === '+' ? more() : void call('setPrefs', { bible: id }))} options={[...az(list).map(b => ({ id: b.id, title: `${b.abbreviation}  ${b.name}` })), { id: '+', title: 'Get more Bibles…' }]} /></Field></div>
    <Check label="Show verse numbers" on={numbers} set={setNumbers} />
    {error && <p className="error" role="alert">{error}</p>}
    {made && <div className="grid small">{made.groups.flatMap(g => g.slides).slice(0, 12).map(x => <div key={x.id} className="thumb still"><Canvas small background="#000"><Slide slide={x} theme={themeFor(s.show, made)} /></Canvas></div>)}</div>}
  </Dialog>;
}

export function Themes({ s, onClose }: { s: AppState; onClose: () => void }) {
  const [list, setList] = useState(s.show.themes), [id, setID] = useState(list[0].id), [types, setTypes] = useState(s.show.typeThemes ?? {}), [folders, setFolders] = useState(s.show.themeFolders ?? []), [asking, setAsking] = useState<true | string>(), { picks, pick, setPick, setPicks } = usePicks('words'), [hidden, setHidden] = useState<string[]>([]), size = useSize(s.show), base = list.find(x => x.id === id) ?? list[0], t = size.key ? themeAt(base, size.key) : base;
  const [measured, measure] = useMeasured();
  const draft = { ...s.show, themes: list, themeFolders: folders }, names = themeFolders(draft).filter(Boolean), main = M.mainLayer(s.show), mainMedia = M.mainMediaLayer(s.show), layers = [...M.layersOf(s.show)].reverse();
  const swap = (f: (y: M.Theme) => M.Theme) => setList(l => l.map(y => (y.id === t.id ? f(y) : y))), edit = (x: Partial<M.Theme>) => swap(y => ({ ...y, ...x })), words = (x: Parameters<typeof changeTheme>[2]) => swap(y => changeTheme(y, size.key, x));
  const layerMedia = (id: string) => (id === mainMedia ? t.media : t.layerMedia?.[id]), dragging = useLayerDrag(layerMedia, x => {
    const { [mainMedia]: back, ...rest } = x, all = Object.fromEntries(Object.entries({ ...t.layerMedia, ...rest }).filter(([, m]) => m)) as Record<string, M.MediaRef>;
    edit({ layerMedia: all, ...(mainMedia in x ? { media: back } : {}) }); if (mainMedia in x) setPick(back ? 'media' : 'words');
  });
  const refile = (f: string, to?: string) => { setFolders([...new Set(folders.flatMap(y => (y !== f ? [y] : to ? [to] : [])))]); setList(l => l.map(y => (y.folder === f ? { ...y, folder: to } : y))); };
  // A plain one, in the folder that is open, with its name ready to be typed over.
  const nameBox = useRef<HTMLInputElement>(null), [made, setMade] = useState(''), fresh = () => { let name = 'New theme'; for (let i = 2; list.some(x => x.name === name); i++) name = `New theme ${i}`; const n = M.theme({ name, folder: t.folder }); setList([...list, n]); setID(n.id); setPick('words'); setMade(n.id); };
  useEffect(() => { if (made) { nameBox.current?.focus(); nameBox.current?.select(); } }, [made]);
  const sample = M.element({ id: 'words', text: 'Amazing grace how sweet the sound\nThat saved a wretch like me' }), things = t.elements ?? [], el = things.find(e => e.id === pick), thing = (id: string, x: Partial<M.SlideElement>) => swap(y => ({ ...y, elements: y.elements?.map(e => (e.id === id ? changeElement(e, size.key, x) : e)) }));
  // The background picture is moved by its own settings, so its box comes from them.
  const a = t.media?.adjust ?? {}, z = a.zoom ?? 1, held = t.media && { x: 960 + (a.offsetX ?? 0) - 960 * z, y: 540 + (a.offsetY ?? 0) - 540 * z, w: 1920 * z, h: 1080 * z };
  const move = (id: string, b: M.Box) => (id === 'words' ? words({ textBox: b }) : id === 'media' ? edit({ media: { ...t.media!, adjust: { ...a, zoom: Math.max(0.05, b.w / 1920), offsetX: Math.round(b.x + b.w / 2 - 960), offsetY: Math.round(b.y + b.h / 2 - 540) } } }) : thing(id, { box: b }));
  const wordsBox = drawnBox({ ...sample, box: t.textBox, style: t.text }, undefined, measured);
  const undoing = useUndo({ list, types, folders }, x => { setList(x.list); setTypes(x.types); setFolders(x.folders); });
  const dirty = list !== s.show.themes || types !== (s.show.typeThemes ?? types) || folders !== (s.show.themeFolders ?? folders), save = async () => { if (dirty) await call('editShow', { themes: list, typeThemes: types, themeFolders: folders }); onClose(); };
  const add = (x: Partial<M.SlideElement>, layerID = el?.layerID) => { const e = M.element({ ...(x.kind === 'shape' || x.kind === 'media' || x.style ? x : { ...x, style: structuredClone(t.text) }), layerID: layerID === main ? undefined : layerID }); swap(y => ({ ...y, elements: [...(y.elements ?? []), e] })); setPick(e.id); };
  const drop = () => { swap(y => ({ ...y, elements: y.elements?.filter(e => !picks.includes(e.id)) })); setPick('words'); };
  const reorder = (front: boolean) => swap(y => ({ ...y, elements: reordered(y.elements ?? [], picks, front) }));
  const twin = () => { const l = (base.elements ?? []).filter(e => picks.includes(e.id)).map(e => ({ ...structuredClone(e), id: M.uuid(), box: { ...e.box, x: e.box.x + 40, y: e.box.y + 40 } })); if (!l.length) return; swap(y => ({ ...y, elements: [...(y.elements ?? []), ...l] })); setPicks(l.map(e => e.id)); };
  const several = things.filter(e => picks.includes(e.id)), many = several.length + (picks.includes('words') ? 1 : 0) > 1, lead = several.findLast(hasLetters) ?? several.at(-1);
  const share = (x: Shared) => { if (picks.includes('words') && x.style) words({ text: x.style }); for (const e of several) thing(e.id, shareWith(e, x, t.text)); };
  const look = size.screen && M.lookFor(s.show.looks.find(l => l.id === s.show.lookID) ?? s.show.looks[0], size.screen.id), drawn = (id: string) => !hidden.includes(id) && (!look || look.layers.includes(id));
  // Bottom first, as the outputs draw them. The theme's own background shows where nothing under the words has media.
  const drawing = [...layers].reverse().filter(l => drawn(l.id)).map(l => ({ id: l.id, media: t.layerMedia?.[l.id], theme: M.themeOn(t, l.id, main, size.screen?.id) })), under = drawing.slice(0, drawing.findIndex(l => l.id === main) + 1), behind = drawn(mainMedia) && !under.some(l => l.media);
  const boxes: Held[] = drawing.flatMap(l => [...(l.id === main && held && behind ? [{ id: 'media', box: held, keep: true, alone: true }] : []), ...(l.theme.elements ?? []).map(e => heldBy(e, undefined, measured)), ...(l.id === main ? [{ id: 'words', box: wordsBox, turn: t.textTurn ?? 0 }] : [])]);
  useNudge({ items: boxes, picks, setPicks, move, remove: several.length ? drop : undefined, twin });
  return <Dialog title="Themes" size="full" onClose={save} footer={<>
    <button onClick={fresh}>New theme</button><button onClick={() => { const n = { ...structuredClone(base), id: M.uuid(), name: t.name + ' copy' }; setList([...list, n]); setID(n.id); }}>Duplicate</button>
    <button className="danger" disabled={list.length < 2} onClick={() => { if (!confirm(`Delete the theme "${t.name}"?`)) return; const l = list.filter(x => x.id !== t.id); setList(l); setID(l[0].id); }}>Delete</button>
    {undoing}<span className="grow muted">Drag things to move them, pull a corner to resize, {CTRL}+click picks several.</span><button onClick={() => { if (!dirty || confirm('Throw away your changes?')) onClose(); }}>Cancel</button><button className="primary" onClick={save}>Save</button></>}>
    <div className="defaults"><div><h3>Default themes</h3><small className="muted">For anything with no theme of its own</small></div>{M.KINDS.map(k => <div key={k.id} className="field"><span>{k.plural} use</span><ThemePicker show={draft} value={types[k.id] ?? list[0].id} set={v => { if (v) setTypes({ ...types, [k.id]: v }); }} /></div>)}</div>
    <div className="editor three"><div className="layers">
      <div className="field"><span>Theme to edit</span><ThemePicker show={draft} value={t.id} rename={setAsking} set={v => { if (v) { setID(v); setPick('words'); } }} /></div>
      <Field label="Name"><input ref={nameBox} value={t.name} onChange={e => edit({ name: e.target.value })} /></Field><div className="field"><span>Folder</span><div className="row"><Pick label="Folder" value={t.folder ?? ''} set={v => (v === '+' ? setAsking(true) : edit({ folder: v || undefined }))} options={[{ id: '', title: 'No folder' }, ...az(names).map(f => ({ id: f, title: f })), { id: '+', title: 'New folder…' }]} />{t.folder && <MenuButton className="quiet" label="⋯" title="Rename or remove this folder" items={() => [{ title: `Rename “${t.folder}”…`, run: () => setAsking(t.folder) }, { title: 'Remove the folder, keep its themes', danger: true, run: () => refile(t.folder!) }]} />}</div></div>
      <div className="row"><h3 className="grow">Layers, front to back</h3><MenuButton label="Add ▾" title={`Add to ${layers.find(l => l.id === (el?.layerID ?? main))?.name}. Each layer has its own + too.`} items={() => newObjects(add, s.show)} /></div>
      {layers.map(l => <div key={l.id} {...dragging.onto(l.id)} className={`layer ${drawn(l.id) ? '' : 'faint'}`}><div className="row"><button className="quiet" title={hidden.includes(l.id) ? 'Show while editing' : 'Hide while editing'} onClick={() => setHidden(h => (h.includes(l.id) ? h.filter(y => y !== l.id) : [...h, l.id]))}>{hidden.includes(l.id) ? '○' : '●'}</button><b className="grow">{l.name}</b>{l.id === main && <small>main</small>}<MenuButton className="quiet" label="+" title={`Add to ${l.name}`} items={() => newObjects(x => add(x, l.id), s.show)} /></div>
        {l.id === main && <button className="layer-item" aria-pressed={picks.includes('words')} onClick={v => setPick('words', adds(v))}>Words of the slide</button>}{[...things].reverse().filter(e => (e.layerID ?? main) === l.id).map(e => <button key={e.id} className="layer-item" aria-pressed={picks.includes(e.id)} onClick={v => setPick(e.id, adds(v))}>{nameOf(e, s.show)}{e.screenIDs?.length ? ' ◧' : ''}</button>)}
        {l.id === mainMedia ? <>{t.media && <button className="layer-item" aria-pressed={pick === 'media'} onClick={() => setPick('media')}>Place of the background picture</button>}<div className="field"><span>Background, when no media is playing</span><MediaPicker lift={dragging.lift(l.id)} show={s.show} value={t.media} none="No picture or video" title={`Background of “${t.name}”`} settings={`The background of “${t.name}”`} set={media => { edit({ media }); setPick(media ? 'media' : 'words'); }} /></div><Field label="Background color"><ColorBox label="Background color" value={t.background} set={background => edit({ background })} /></Field></>
          : <MediaPicker lift={dragging.lift(l.id)} show={s.show} value={t.layerMedia?.[l.id]} none="No media" title={`Media for ${l.name}, with “${t.name}”`} settings={`On ${l.name}, with “${t.name}”`} set={m => { const { [l.id]: _, ...rest } = t.layerMedia ?? {}; edit({ layerMedia: m ? { ...rest, [l.id]: m } : rest }); }} />}</div>)}
    </div>
    <div className="stage-side"><SizeBar size={size} show={s.show} role="audience" own={hasOwn(size.key, [base, ...(base.elements ?? [])])} spread={() => swap(y => ({ ...changeTheme(y, size.key, { textBox: spread(y.textBox, size.aspect) }), ...(y.elements ? { elements: y.elements.map(e => changeElement(e, size.key, { box: spread(e.box, size.aspect) })) } : {}) }))} plain={() => swap(y => ({ ...plainAt(y, size.key!), ...(y.elements ? { elements: y.elements.map(e => plainAt(e, size.key!)) } : {}) }))} /><Measure value={measure}><Board aspect={size.aspect} turn={(id, d) => (id === 'words' ? words({ textTurn: d }) : thing(id, { rotation: d }))} picks={picks} setPick={setPick} setPicks={setPicks} move={move} items={boxes}
      under={drawing.map(l => <div key={l.id} className="fill">{l.media && <Media m={l.media} live={false} />}<div className="fill"><Canvas top>{l.id === main ? <Slide slide={M.slide({ id: 'sample', elements: [sample] })} theme={l.theme} themeBackground={behind} /> : <div className="canvas">{l.theme.elements?.map(e => <Element key={e.id} e={e} theme={t} themeBox={false} live={false} />)}</div>}</Canvas></div></div>)} /></Measure></div>
    <div className="props">{many && lead ? <Together held={boxes.filter(h => picks.includes(h.id))} move={move} area={size.area} off={size.off} show={s.show} style={hasLetters(lead) ? M.styleOf(lead, t.text) : picks.includes('words') ? t.text : undefined} look={sharedOf(lead)} set={share} order={reorder} twin={twin} drop={drop} /> : el ? <><Field label="Name"><input value={el.name} placeholder={nameOf(el, s.show)} onChange={e => thing(el.id, { name: e.target.value })} /></Field><OnLayer el={el} set={x => thing(el.id, x)} show={s.show} main={main} /><ObjectLook el={el} show={s.show} drawn={measured[el.id]?.k} set={x => thing(el.id, x)} /><h3>Place</h3><Place b={drawnBox(el, undefined, measured)} set={b => move(el.id, b)} turn={el.rotation} setTurn={rotation => thing(el.id, { rotation })} off={size.off} /><div className="row"><button onClick={() => reorder(true)}>To front</button><button onClick={() => reorder(false)}>To back</button><button onClick={twin}>Duplicate</button><button className="danger" onClick={drop}>Delete</button></div></>
      : pick === 'media' && held ? <><h3>Background picture</h3><Place b={held} set={b => move('media', b)} /><button onClick={() => edit({ media: { ...t.media!, adjust: { ...a, zoom: undefined, offsetX: undefined, offsetY: undefined } } })}>Fill the screen again</button></>
      : <><h3>Words of the slide</h3><TextStyleBox t={t.text} show={s.show} drawn={measured.words?.k} set={x => words({ text: x })} /><h3>Place</h3><Place b={wordsBox} set={textBox => words({ textBox })} turn={t.textTurn} setTurn={textTurn => words({ textTurn })} off={size.off} /></>}</div>
    </div>
    {typeof asking === 'string' && <Ask title="Rename folder" start={asking} onClose={() => setAsking(undefined)} ok={v => refile(asking, v)} />}{asking === true && <Ask title="New theme folder" onClose={() => setAsking(undefined)} ok={v => { setFolders([...new Set([...folders, v])]); edit({ folder: v }); }} />}
  </Dialog>;
}
