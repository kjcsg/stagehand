// The stage display editor: what the band and speakers see. Layouts that show other outputs are the multiviews.
import { ALT, CTRL } from '../core/platform.ts';
import { useMemo, useState, type ReactNode } from 'react';
import { useUndo } from './undo.tsx';
import * as M from '../core/model.ts';
import { az, byName } from '../core/sort.ts';
import type { AppState } from '../core/api.ts';
import { changeElement, changeItem, layoutAt, plainAt, reach, spread } from '../core/sizes.ts';
import { useSort } from './sort.tsx';
import { hasOwn, SizeBar, useSize } from './sizes.tsx';
import { stageView, type StageView } from '../core/view.ts';
import { fitted } from '../core/arrange.ts';
import { adds, Board, Place, usePicks, type Held } from './board.tsx';
import { call } from './bridge.ts';
import { Ask, Check, ColorBox, Dialog, Field, Menu, MenuButton, Num, Pick, Slider, type MenuItem } from './kit.tsx';
import { drawnBox, heldBy, nameOf, newObjects, ObjectLook, useNudge, hasLetters, reordered, sharedOf, shareWith, Together, type Shared } from './object.tsx';
import { PLAIN, StageItem } from './screen.tsx';
import { Element, SharedVideo } from './slide.tsx';
import { KINDS, PICTURES, SAMPLE, ThingOptions, titleOf, WORDS } from './things.tsx';
import { TextStyleBox } from './style.tsx';
import { Measure, useMeasured, useNow } from './words.tsx';

export const isMultiview = (l: M.StageLayout) => l.items.some(i => i.kind === 'screen');

function Drawing({ s, v }: { s: AppState; v: StageView }) {
  const now = useNow(true, 500), clock = useMemo(() => ({ timers: s.show.timers.map(def => ({ def, run: s.live.timers[def.id] })), serviceTimes: s.show.serviceTimes }), [s.show, s.live]);
  return <SharedVideo value={true}>{v.layout.extras?.map(e => <Element key={e.id} e={e} theme={PLAIN} themeBox={false} live={false} clock={clock} />)}
    {v.layout.items.map(i => <div key={i.id} style={{ position: 'absolute', left: i.box.x, top: i.box.y, width: i.box.w, height: i.box.h, transform: i.rotation ? `rotate(${i.rotation}deg)` : undefined }}><StageItem i={i} s={v} clock={clock} now={now} sample={SAMPLE} /></div>)}</SharedVideo>;
}

export function StageEditor({ s, start, onClose }: { s: AppState; start?: string; onClose: () => void }) {
  const by = useSort('stage layouts'), show = s.show, [list, setList] = useState(show.stageLayouts), [folders, setFolders] = useState(show.stageFolders ?? []), [uses, setUses] = useState<Record<string, string>>({}), [id, setID] = useState(start && list.some(l => l.id === start) ? start : list[0]?.id), { picks, pick, setPick, setPicks } = usePicks(), [shut, setShut] = useState<string[]>([]);
  const [measured, measure] = useMeasured();
  const [ask, setAsk] = useState<{ title: string; start?: string; ok: (v: string) => void }>(), [menu, setMenu] = useState<{ at: { x: number; y: number }; items: MenuItem[] }>();
  const base = list.find(x => x.id === id) ?? list[0], made = base?.shape ?? { w: 1920, h: 1080 }, size = useSize(show, { width: made.w, height: made.h }), l = base && size.key ? layoutAt(base, size.key) : base, names = [...new Set([...folders, ...list.map(x => x.folder ?? '')])].filter(Boolean).sort(byName);
  const swap = (f: (y: M.StageLayout) => M.StageLayout) => setList(all => all.map(y => (y.id === l.id ? f(y) : y))), edit = (x: Partial<M.StageLayout>) => swap(y => ({ ...y, ...x })), change = (iid: string, x: Partial<M.StageItem>, style?: Partial<M.TextStyle>) => swap(y => ({ ...y, items: y.items.map(i => (i.id === iid ? changeItem(i, size.key, x, style) : i)) })), changeExtra = (eid: string, x: Partial<M.SlideElement>) => swap(y => ({ ...y, extras: y.extras?.map(e => (e.id === eid ? changeElement(e, size.key, x) : e)) }));
  // An output is held by its picture, not by the bigger box it may have been given.
  const output = (i?: M.StageItem) => (i?.kind === 'screen' ? show.screens.find(c => c.id === i.screenID) : undefined), boxOf = (i: M.StageItem) => M.outputBox(i.box, output(i)), move = (i: M.StageItem, box: M.Box) => change(i.id, { box: M.keepShape(boxOf(i), box, output(i)) });
  const item = l?.items.find(i => i.id === pick), extra = l?.extras?.find(e => e.id === pick), stages = show.screens.filter(c => c.role === 'stage'), used = (c: M.ScreenConfig) => uses[c.id] ?? c.stageLayoutID ?? show.stageLayouts[0]?.id;
  const remove = () => { swap(y => ({ ...y, items: y.items.filter(i => !picks.includes(i.id)), ...(y.extras ? { extras: y.extras.filter(e => !picks.includes(e.id)) } : {}) })); setPick(undefined); };
  const order = (front: boolean) => swap(y => ({ ...y, items: reordered(y.items, picks, front), ...(y.extras ? { extras: reordered(y.extras, picks, front) } : {}) }));
  const twins = () => { const again = <T extends { id: string; box: M.Box }>(all: T[] = []) => all.filter(i => picks.includes(i.id)).map(i => ({ ...structuredClone(i), id: M.uuid(), box: { ...i.box, x: i.box.x + 40, y: i.box.y + 40 } })), a = again(base.items), b = again(base.extras); swap(y => ({ ...y, items: [...y.items, ...a], ...(b.length ? { extras: [...(y.extras ?? []), ...b] } : {}) })); setPicks([...a, ...b].map(i => i.id)); };
  const place = (i: string, box: M.Box) => { const x = l.items.find(x => x.id === i); if (x) move(x, box); else changeExtra(i, { box }); };
  const boxes: Held[] = l ? [...(l.extras ?? []).map(e => heldBy(e, undefined, measured)), ...l.items.map(i => ({ id: i.id, box: boxOf(i), turn: i.rotation ?? 0, keep: !!output(i) }))] : [];
  useNudge({ items: boxes, picks, setPicks, move: place, remove, twin: twins });
  const undoing = useUndo({ list, folders, uses }, x => { setList(x.list); setFolders(x.folders); setUses(x.uses); });
  const dirty = list !== show.stageLayouts || folders !== (show.stageFolders ?? folders) || Object.keys(uses).length > 0;
  const save = async () => { if (dirty) await call('editShow', { stageLayouts: list, stageFolders: folders, ...(Object.keys(uses).length ? { screens: show.screens.map(c => (uses[c.id] ? { ...c, stageLayoutID: uses[c.id] } : c)) } : {}) }); onClose(); };
  const addLayout = (n: M.StageLayout) => { setList(all => [...all, n]); setID(n.id); setPick(undefined); }, copy = (x: M.StageLayout) => addLayout({ ...structuredClone(x), id: M.uuid(), name: x.name + ' copy' });
  const put = (kind: string, x: Partial<M.StageItem> = {}) => { const big = PICTURES.has(kind) || WORDS.has(kind), i = M.stageItem({ kind, box: big ? { x: 480, y: 270, w: 960, h: 540 } : { x: 660, y: 450, w: 600, h: 180 }, size: 90, ...x }); swap(y => ({ ...y, items: [...y.items, i] })); setPick(i.id); };
  const adding = (): MenuItem[] => [...Object.entries(KINDS).filter(([k]) => k !== 'timer' && k !== 'screen').map(([k, title]) => ({ title, run: () => put(k) })), { title: 'Timer', items: az(show.timers).map(t => ({ title: t.name, run: () => put('timer', { timerID: t.id }) })) }, { title: 'Another output', items: az(show.screens).map(c => ({ title: c.name, run: () => put('screen', { screenID: c.id }) })) }, ...newObjects(x => { const e = M.element(x.kind === 'shape' || x.kind === 'media' ? x : { ...x, style: M.textStyle({ shadow: false }) }); swap(y => ({ ...y, extras: [...(y.extras ?? []), e] })); setPick(e.id); })];
  // With nothing live, a song from the library stands in, so there are words to look at.
  const sample = useMemo(() => {
    const p = s.presentations.find(x => x.id === s.live.slide?.presentationID) ?? s.presentations.find(x => x.kind === 'song' && M.ordered(x).length > 1) ?? s.presentations[0];
    return { ...s.live, ...(s.live.slide || !p ? {} : { slide: { presentationID: p.id, index: 0 } }), stageMessage: s.live.stageMessage ?? 'A message to the stage' };
  }, [s.live, s.presentations]);
  if (!l) return null;
  const v = stageView(s, sample, l);
  // A layout made for another shape is first brought back to the canvas from the whole of its own screen.
  const refit = (b: M.Box) => { const r = reach(made.w / made.h); return spread({ x: ((b.x + r.x) * 1920) / r.w, y: ((b.y + r.y) * 1080) / r.h, w: (b.w * 1920) / r.w, h: (b.h * 1080) / r.h }, size.aspect); };
  const empty = (i: M.StageItem) => (i.kind === 'notes' ? !v.current?.slide.notes : i.kind === 'nextGroup' ? !v.next || v.next.group.id === v.current?.group.id : i.kind === 'timer' ? !show.timers.some(t => t.id === i.timerID) : i.kind === 'screen' ? !v.screens?.[i.screenID ?? ''] : !(i.kind in KINDS));
  const held: Held[] = boxes.map(h => { const i = l.items.find(i => i.id === h.id); return i && empty(i) ? { ...h, hint: titleOf(i, show) } : h; });
  // Several at once: the letters of the last one that has any stand for all.
  const some = l.items.filter(i => picks.includes(i.id)), extras = (l.extras ?? []).filter(e => picks.includes(e.id)), firstWords = some.findLast(i => !PICTURES.has(i.kind)), firstText = extras.findLast(hasLetters), i0 = firstWords ?? some.at(-1), e0 = firstText ?? extras.at(-1);
  const share = (x: Shared) => { for (const i of some) change(i.id, { ...('fill' in x ? { fill: x.fill?.a ? x.fill : undefined } : {}), ...(x.border ? { borderColor: x.border } : {}), ...(x.borderWidth !== undefined ? { borderWidth: x.borderWidth, borderColor: x.borderWidth ? i.borderColor ?? M.WHITE : undefined } : {}), ...(x.corners !== undefined ? { cornerRadius: x.corners } : {}) }, PICTURES.has(i.kind) ? undefined : x.style); for (const e of extras) changeExtra(e.id, shareWith(e, x, show.themes[0].text)); };
  const fit = () => { const n = fitted(l, show.screens, size.area); swap(y => ({ ...y, items: y.items.map(i => { const a = n.items.find(q => q.id === i.id)!, b = l.items.find(q => q.id === i.id)!; return a === b ? i : changeItem(i, size.key, { box: a.box, ...(b.rotation ? { rotation: 0 } : {}) }); }), ...(y.extras ? { extras: y.extras.map(e => { const a = n.extras!.find(q => q.id === e.id)!, b = l.extras!.find(q => q.id === e.id)!; return a === b ? e : changeElement(e, size.key, { box: a.box }); }) } : {}) })); };
  const folderMenu = (x: M.StageLayout): MenuItem[] => [{ title: 'Rename…', run: () => setAsk({ title: 'Rename layout', start: x.name, ok: name => setList(all => all.map(y => (y.id === x.id ? { ...y, name } : y))) }) }, { title: 'Duplicate', run: () => copy(x) },
    { title: 'Move to', items: [{ title: 'No folder', on: !x.folder, run: () => setList(all => all.map(y => (y.id === x.id ? { ...y, folder: undefined } : y))) }, ...names.map(f => ({ title: f, on: x.folder === f, run: () => setList(all => all.map(y => (y.id === x.id ? { ...y, folder: f } : y))) })), { title: 'New folder…', run: () => setAsk({ title: 'New folder', ok: f => { setFolders([...new Set([...folders, f])]); setList(all => all.map(y => (y.id === x.id ? { ...y, folder: f } : y))); } }) }] },
    { title: 'Delete', danger: true, off: list.length < 2, run: () => { if (!confirm(`Delete the layout "${x.name}"?`)) return; const rest = list.filter(y => y.id !== x.id); setList(rest); if (x.id === l.id) setID(rest[0].id); } }];
  const row = (x: M.StageLayout): ReactNode => <button key={x.id} className="layer-item" aria-pressed={x.id === l.id} onClick={() => { setID(x.id); setPick(undefined); }} onContextMenu={e => { e.preventDefault(); setMenu({ at: { x: e.clientX, y: e.clientY }, items: folderMenu(x) }); }}>{x.name}{stages.some(c => used(c) === x.id) && <small className="good"> in use</small>}</button>;
  return <Dialog title="Stage display layouts" size="full" onClose={save} footer={<>{undoing}<span className="grow muted">Drag to move, pull a corner to resize, {CTRL}+click picks several. Hold {ALT} to turn snapping off. Right-click a layout for more.</span><button onClick={() => { if (!dirty || confirm('Throw away your changes?')) onClose(); }}>Cancel</button><button className="primary" onClick={save}>Save</button></>}>
    <div className="editor stage-editor">
      <div className="layers"><div className="row"><h3 className="grow">Layouts</h3>{by.button}<MenuButton className="quiet" label="+" title="New layout or folder" items={() => [{ title: 'New layout', run: () => addLayout({ id: M.uuid(), name: 'New layout', background: M.BLACK, items: [], folder: l.folder }) }, { title: 'New multiview of every output', run: () => addLayout(M.multiview(show)) }, { title: 'Copy of this one', run: () => copy(base) }, { title: 'New folder…', run: () => setAsk({ title: 'New folder', ok: f => setFolders([...new Set([...folders, f])]) }) }]} /></div>
        {by.sort(list.filter(x => !x.folder), x => x.name).map(row)}
        {names.map(f => <div key={f}><button className="quiet folder-row" onClick={() => setShut(o => (o.includes(f) ? o.filter(y => y !== f) : [...o, f]))} onContextMenu={e => { e.preventDefault(); setMenu({ at: { x: e.clientX, y: e.clientY }, items: [{ title: 'Rename…', run: () => setAsk({ title: 'Rename folder', start: f, ok: n => { setFolders([...new Set(folders.map(y => (y === f ? n : y)))]); setList(all => all.map(y => (y.folder === f ? { ...y, folder: n } : y))); } }) }, { title: 'Remove the folder, keep its layouts', danger: true, run: () => { setFolders(folders.filter(y => y !== f)); setList(all => all.map(y => (y.folder === f ? { ...y, folder: undefined } : y))); } }] }); }}>{shut.includes(f) ? '▸' : '▾'} {f}</button>{!shut.includes(f) && <div className="in-folder">{by.sort(list.filter(x => x.folder === f), x => x.name).map(row)}</div>}</div>)}</div>
      <div className="layers"><div className="row"><h3 className="grow">On “{l.name}”</h3><MenuButton label="Add ▾" items={adding} /></div>
        {[...l.items].reverse().map(i => <button key={i.id} className="layer-item" aria-pressed={picks.includes(i.id)} onClick={v => setPick(i.id, adds(v))}>{titleOf(i, show)}</button>)}{[...(l.extras ?? [])].reverse().map(e => <button key={e.id} className="layer-item" aria-pressed={picks.includes(e.id)} onClick={v => setPick(e.id, adds(v))}>{nameOf(e)}</button>)}
        {!l.items.length && !l.extras?.length && <p className="muted">Nothing yet. Add words, a clock, a timer and more.</p>}
        <h3>Default layout for</h3>{stages.map(c => <Check key={c.id} label={c.name} on={used(c) === l.id} disabled={used(c) === l.id} set={() => setUses({ ...uses, [c.id]: l.id })} />)}{!stages.length && <p className="muted">No output shows a stage display yet. Choose “A stage display” for one in Outputs.</p>}</div>
      <div className="stage-side"><SizeBar size={size} show={show} usual={`Made for ${made.w} × ${made.h}`} own={hasOwn(size.key, [...base.items, ...(base.extras ?? [])])} spread={() => swap(y => ({ ...y, items: y.items.map(i => changeItem(i, size.key, { box: refit(i.box) })), ...(y.extras ? { extras: y.extras.map(e => changeElement(e, size.key, { box: refit(e.box) })) } : {}) }))} plain={() => swap(y => ({ ...y, items: y.items.map(i => plainAt(i, size.key!)), ...(y.extras ? { extras: y.extras.map(e => plainAt(e, size.key!)) } : {}) }))} /><Measure value={measure}><Board aspect={size.aspect} turn={(i, rotation) => (l.items.some(x => x.id === i) ? change(i, { rotation }) : changeExtra(i, { rotation }))} items={held} picks={picks} setPick={setPick} setPicks={setPicks} background={M.css(l.background)} move={place}><Drawing s={s} v={v} /></Board></Measure></div>
      <div className="props">{some.length + extras.length > 1 ? <Together held={held.filter(h => picks.includes(h.id))} move={place} area={size.area} off={size.off} show={show} stage={some.length > 0} style={firstWords ? M.stageStyle(firstWords) : firstText ? M.styleOf(firstText, show.themes[0].text) : undefined} look={i0 ? { fill: i0.fill, border: i0.borderColor, borderWidth: i0.borderColor ? i0.borderWidth ?? 2 : 0, corners: i0.cornerRadius } : sharedOf(e0!)} set={share} order={order} twin={twins} drop={remove} /> : item ? <><h3>{titleOf(item, show)}</h3>
          <ThingOptions id={item.id} i={item} show={show} set={x => change(item.id, x)} idle={!(item.of ? v.music?.long : v.media) ? `Nothing is playing, so ${SAMPLE} stands in here. The stage display stays empty until something plays.` : undefined} />
          {!PICTURES.has(item.kind) && <><h3>Text</h3><TextStyleBox stage drawn={measured[item.id]?.k} t={M.stageStyle(item)} set={x => change(item.id, {}, x)} /></>}
          <h3>Its box</h3>{(item.kind === 'groupName' || item.kind === 'nextGroup') && <Check label="Take the group's color" on={item.groupColor ?? !!item.fill} set={groupColor => change(item.id, { groupColor })} />}<div className="row"><Field label="Behind it"><ColorBox label="Behind it" value={item.fill ?? M.CLEAR} set={fill => change(item.id, { fill: fill.a ? fill : undefined })} /></Field><Field label="Border"><ColorBox label="Border" value={item.borderColor ?? M.CLEAR} set={c => change(item.id, { borderColor: c.a ? c : undefined })} /></Field></div>
          <div className="row"><Field label="Border width"><Num label="Border width" value={item.borderWidth ?? 2} max={60} set={borderWidth => change(item.id, { borderWidth })} /></Field><Field label="Corners"><Num label="Corners" value={item.cornerRadius ?? 0} max={400} set={cornerRadius => change(item.id, { cornerRadius })} /></Field><Field label="Padding"><Num label="Padding" value={item.padding ?? 8} max={300} set={padding => change(item.id, { padding })} /></Field></div>
          <h3>Place</h3><Place b={boxOf(item)} set={box => move(item, box)} turn={item.rotation} setTurn={rotation => change(item.id, { rotation })} off={size.off} />
          <div className="row"><button onClick={() => order(true)}>To front</button><button onClick={() => order(false)}>To back</button><button onClick={twins}>Duplicate</button><button className="danger" onClick={remove}>Delete</button></div></>
        : extra ? <><ObjectLook el={extra} show={show} drawn={measured[extra.id]?.k} set={x => changeExtra(extra.id, x)} /><h3>Place</h3><Place b={drawnBox(extra, undefined, measured)} set={box => changeExtra(extra.id, { box })} turn={extra.rotation} setTurn={rotation => changeExtra(extra.id, { rotation })} off={size.off} /><button className="danger" onClick={remove}>Delete</button></>
        : <><h3>Layout</h3><Field label="Name"><input value={l.name} onChange={e => edit({ name: e.target.value })} /></Field>
          <Field label="Folder"><Pick label="Folder" value={l.folder ?? ''} set={f => edit({ folder: f || undefined })} options={[{ id: '', title: 'No folder' }, ...names.map(f => ({ id: f, title: f }))]} /></Field>
          <Field label="Background"><ColorBox label="Background" value={l.background} set={background => edit({ background })} /></Field>
          <Field label="Made for a screen this shape"><Pick label="Shape" value={`${made.w} × ${made.h}`} set={x => { const [w, h] = x.split(' × ').map(Number); edit({ shape: w === 1920 && h === 1080 ? undefined : { w, h } }); }} options={[...new Set(['1920 × 1080', `${made.w} × ${made.h}`, ...show.screens.map(c => `${c.width} × ${c.height}`)])].map(x => ({ id: x, title: x }))} /></Field>
          {l.items.some(output) && <button title="Makes the outputs as big as they go in the part of the screen nothing else is in. They stay in the rows they are in, with their names below them." onClick={fit}>Fit the outputs to the space</button>}
          <p className="muted">Click something in the picture to change it. {CTRL}+click, or drag over an empty place, picks several.</p></>}</div>
    </div>
    {ask && <Ask {...ask} onClose={() => setAsk(undefined)} />}{menu && <Menu key={`${menu.at.x},${menu.at.y}`} {...menu} close={() => setMenu(undefined)} />}
  </Dialog>;
}
