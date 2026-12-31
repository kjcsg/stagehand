// How one thing on a slide, theme, overlay or stage display looks, and a window for arranging a few of them.
import { useEffect, useRef, useState } from 'react';
import { useUndo } from './undo.tsx';
import * as M from '../core/model.ts';
import { changeElement, elementAt, plainAt, spread } from '../core/sizes.ts';
import { Board, Place, type Held } from './board.tsx';
import { hasOwn, SizeBar, useSize } from './sizes.tsx';
import { Pick, Check, ColorBox, Dialog, Field, MenuButton, Num, Slider, type MenuItem } from './kit.tsx';
import { MediaPicker } from './pickmedia.tsx';
import { Element } from './slide.tsx';
import { PICTURES, ShowsPick, thingMenu, titleOf } from './things.tsx';
import { TextStyleBox } from './style.tsx';
import { Measure, useMeasured, type Measured } from './words.tsx';

export const nameOf = (e: M.SlideElement, show?: M.ShowConfig) => e.name || (e.shows ? titleOf(e.shows, show) : e.kind === 'text' ? e.text.split('\n')[0].slice(0, 34) || 'Empty text' : e.kind === 'shape' ? `Shape: ${e.shape}` : e.source?.media ? M.mediaName(e.source.media._0) : 'Picture or video');
export const boxOf = (e: M.SlideElement, t?: M.Theme) => (t && e.kind === 'text' && M.isSafe(e.box) ? t.textBox : e.box);
export const turnOf = (e: M.SlideElement, t?: M.Theme) => e.rotation || (t && e.kind === 'text' && M.isSafe(e.box) ? t.textTurn ?? 0 : 0);
/** A change of place to words that follow the theme's: they take over what they had there, so that only what was meant to moves. */
export const placed = (e: M.SlideElement, t: M.Theme, x: Partial<M.SlideElement>) => ('box' in x || 'rotation' in x ? { box: boxOf(e, t), rotation: turnOf(e, t), ...x } : x);
/** The box as drawn: one that takes the height of its words is as high as they came out. */
export const drawnBox = (e: M.SlideElement, t?: M.Theme, m?: Measured) => { const b = boxOf(e, t), st = e.style ?? t?.text, h = m?.[e.id]?.h; return e.kind === 'text' && st && !st.scroll && h !== undefined && M.fitOf(st) === 'box' ? M.tall(b, st.vAlign, h + (st.margins ? st.margins.t + st.margins.b : e.fill ? 32 : 0)) : b; };
export const heldBy = (e: M.SlideElement, t?: M.Theme, m?: Measured): Held => ({ id: e.id, box: drawnBox(e, t, m), turn: turnOf(e, t), locked: e.locked, keep: e.kind === 'media' || e.kind === 'image', hint: e.kind !== 'text' && e.kind !== 'shape' && !e.source?.media && !e.imagePath && !e.media ? 'Choose a picture or video' : undefined });

const NEW: [string, () => Partial<M.SlideElement>][] = [
  ['Text', () => ({ text: 'New text', box: { x: 460, y: 440, w: 1000, h: 200 } })], ['Picture or video in a box', () => ({ kind: 'media', box: { x: 560, y: 240, w: 800, h: 450 } })],
];
/** Everything that can be put on a canvas, as a menu. */
export const newObjects = (add: (e: Partial<M.SlideElement>) => void, /** Also what fills itself in. */ show?: M.ShowConfig): MenuItem[] => [...NEW.map(([title, make]) => ({ title, run: () => add(make()) })), { title: 'Shape', items: (['rectangle', 'ellipse', 'triangle', 'line'] as const).map(shape => ({ title: shape[0].toUpperCase() + shape.slice(1), run: () => add({ kind: 'shape', shape, box: { x: 760, y: 390, w: 400, h: 300 } }) })) }, ...(show ? thingMenu(show, add) : [])];

/** Which layer a thing is on, and which outputs show it there. */
export function OnLayer({ el, set, show, main }: { el: M.SlideElement; set: (x: Partial<M.SlideElement>) => void; show: M.ShowConfig; main: string }) {
  const outs = show.screens.filter(c => c.role === 'audience');
  return <><Field label="Layer"><Pick label="Layer" value={el.layerID ?? main} set={v => set({ layerID: v === main ? undefined : v })} options={[...M.layersOf(show)].reverse().map(l => ({ id: l.id, title: l.name + (l.id === main ? ' (main)' : '') }))} /></Field>
    <div className="field"><span>Outputs</span><div><Check label="Every output with this layer" on={!el.screenIDs?.length} set={v => set({ screenIDs: v ? undefined : outs.slice(0, 1).map(c => c.id) })} />
      {!!el.screenIDs?.length && outs.map(c => <Check key={c.id} label={c.name} on={el.screenIDs!.includes(c.id)} set={v => { const n = v ? [...el.screenIDs!, c.id] : el.screenIDs!.filter(y => y !== c.id); if (n.length) set({ screenIDs: n }); }} />)}</div></div></>;
}

/** Everything about a thing but its place. `theme` is what words without a style of their own follow. */
export function ObjectLook({ el, set, show, theme, inspect, plain, drawn, fixed }: { el: M.SlideElement; set: (x: Partial<M.SlideElement>) => void; show: M.ShowConfig; theme?: M.Theme; inspect?: () => void; /** Always words, never a timer or the like. */ fixed?: boolean; /** Leaves out the words themselves. */ plain?: boolean; /** How much bigger or smaller than set the words are drawn. */ drawn?: number }) {
  const style = M.styleOf(el, (theme ?? show.themes[0]).text);
  return <>
    {el.kind === 'text' && !fixed && <ShowsPick el={el} set={set} show={show} theme={theme} />}
    {el.kind === 'text' && !el.shows && !plain && <Field label="Words"><textarea rows={3} value={el.text} onChange={e => set({ text: e.target.value, spans: undefined })} /></Field>}
    {el.kind !== 'text' && el.kind !== 'shape' && <div className="row end"><div className="field"><span>Shows</span><MediaPicker show={show} value={el.source?.media?._0} settings={inspect ? undefined : 'In this box'} set={m => set({ source: m && { media: { _0: m } } })} /></div>{inspect && el.source?.media && <button title="Media settings" onClick={inspect}>⚙</button>}</div>}
    {el.kind === 'text' && !(el.shows && PICTURES.has(el.shows.kind)) && <><h3>Text</h3>{theme && <Check label="Follow Presentation Theme" on={!el.style} set={v => set({ style: v ? undefined : structuredClone(theme.text) })} />}{theme && !el.style && <small className="muted">The theme is “{theme.name}”.</small>}
      {(!theme || el.style) && <TextStyleBox stage={!!el.shows} t={style} drawn={drawn} show={show} set={v => set({ style: { ...structuredClone(style), ...v }, ...(v.paint?.kind === 'cut' && !el.fill && !el.source ? { fill: M.BLACK } : style.paint?.kind === 'cut' && 'paint' in v && v.paint?.kind !== 'cut' && el.fill && M.css(el.fill) === M.css(M.BLACK) ? { fill: undefined } : {}) })} />}</>}
    <h3>{el.kind === 'text' ? 'Its box' : 'Look'}</h3>
    <Slider label="Opacity" value={el.opacity} set={opacity => set({ opacity })} min={0} max={1} reset={1} unit="%" />
    <Slider label="Round corners" value={el.cornerRadius} set={cornerRadius => set({ cornerRadius })} min={0} max={300} step={1} reset={0} /><Slider label="Soft edges" value={el.feather} set={feather => set({ feather })} min={0} max={200} step={1} reset={0} />
    <div className="row"><Field label={el.kind === 'text' ? 'Box behind' : 'Fill'}><ColorBox label="Fill" value={el.fill ?? (el.kind === 'shape' ? M.rgba(1, 1, 1, 0.9) : M.CLEAR)} set={fill => set({ fill: fill.a ? fill : undefined })} /></Field>
      <Field label="Border"><ColorBox label="Border" alpha={false} value={el.stroke ?? M.WHITE} set={stroke => set({ stroke, strokeWidth: el.strokeWidth || 4 })} /></Field><Field label="Width"><Num label="Border width" value={el.strokeWidth} max={100} set={strokeWidth => set({ strokeWidth, stroke: el.stroke ?? M.WHITE })} /></Field></div>
    <div><Check label="Box shadow" on={!!el.dropShadow} set={v => set({ dropShadow: v ? { color: M.rgba(0, 0, 0, 0.6), blur: 24, x: 0, y: 10 } : undefined })} /><Check label="Flip" on={el.flipX} set={flipX => set({ flipX })} /><Check label="Lock" on={el.locked} set={locked => set({ locked })} /></div>
  </>;
}

/** Arrow keys nudge what is picked, Delete takes it out. */
export function useNudge(b: M.Box | undefined, move: (b: M.Box) => void, remove?: () => void) {
  const f = useRef<(e: KeyboardEvent) => void>(() => {});
  f.current = e => {
    // Another window over the editor has the keys.
    if (!b || document.querySelector('.browse') || (e.target as HTMLElement).isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test((e.target as HTMLElement).tagName)) return;
    const by = e.shiftKey ? 20 : 2, to = ({ ArrowLeft: [-by, 0], ArrowRight: [by, 0], ArrowUp: [0, -by], ArrowDown: [0, by] } as Record<string, number[]>)[e.key];
    if (to) { e.preventDefault(); move({ ...b, x: b.x + to[0], y: b.y + to[1] }); }
    if (e.key === 'Delete' && remove) { e.preventDefault(); remove(); }
  };
  useEffect(() => { const g = (e: KeyboardEvent) => f.current(e); addEventListener('keydown', g); return () => removeEventListener('keydown', g); }, []);
}

/** Arranges a few things on a screen: an overlay, a message, or the copyright line. `one` is for something that is always a single text. */
export function Designer({ title, name, items: given, show, one, words, onSave, onDelete, onClose }: { title: string; name?: string; items: M.SlideElement[]; show: M.ShowConfig; one?: boolean; /** Help with what can go in the words, and what they come out as. */ words?: { note: string; drawn: (t: string) => string }; onSave: (items: M.SlideElement[], name: string) => void; onDelete?: () => void; onClose: () => void }) {
  const [items, setItems] = useState(given), [called, setCalled] = useState(name ?? ''), [pick, setPick] = useState<string | undefined>(given[0]?.id), size = useSize(show), base = items.find(e => e.id === pick) ?? (one ? items[0] : undefined), el = base && size.key ? elementAt(base, size.key) : base, seen = size.key ? items.map(e => elementAt(e, size.key!)) : items, [measured, measure] = useMeasured();
  const change = (id: string, x: Partial<M.SlideElement>) => setItems(l => l.map(e => (e.id === id ? changeElement(e, size.key, x) : e))), save = () => { if (items !== given || called !== name) onSave(items, called.trim() || name || 'Untitled'); onClose(); };
  const remove = () => { if (el && !one) { setItems(l => l.filter(e => e.id !== el.id)); setPick(undefined); } }, add = (x: Partial<M.SlideElement>) => { const e = M.element(x.kind === 'shape' || x.kind === 'media' || x.shows ? x : { ...x, style: M.textStyle() }); setItems(l => [...l, e]); setPick(e.id); };
  const undoing = useUndo({ items, called }, x => { setItems(x.items); setCalled(x.called); });
  useNudge(el && !el.locked ? drawnBox(el, undefined, measured) : undefined, box => change(el!.id, { box }), one ? undefined : remove);
  return <Dialog title={title} size="full" onClose={save} footer={<>{onDelete && <button className="danger" onClick={() => { onDelete(); onClose(); }}>Delete</button>}{undoing}<span className="grow muted">Drag to move, pull a corner to resize. Hold Alt to turn snapping off. Arrow keys nudge.</span><button onClick={() => { if (items === given || confirm('Throw away your changes?')) onClose(); }}>Cancel</button><button className="primary" onClick={save}>Save</button></>}>
    <div className={`editor ${one ? 'two' : 'three'}`}>
      {!one && <div className="layers">{name !== undefined && <Field label="Name"><input value={called} onChange={e => setCalled(e.target.value)} /></Field>}<div className="row"><h3 className="grow">On it, front to back</h3><MenuButton label="Add ▾" title="Add something" items={() => newObjects(add, show)} /></div>{[...items].reverse().map(e => <button key={e.id} className="layer-item" aria-pressed={e.id === pick} onClick={() => setPick(e.id)}>{nameOf(e, show)}</button>)}{!items.length && <p className="muted">Nothing yet. Use Add for text, a picture, a timer and more.</p>}</div>}
      <div className="stage-side"><SizeBar size={size} show={show} role="audience" own={hasOwn(size.key, items)} spread={() => setItems(l => l.map(e => changeElement(e, size.key, { box: spread(e.box, size.aspect) })))} plain={() => setItems(l => l.map(e => plainAt(e, size.key!)))} /><Measure value={measure}><Board aspect={size.aspect} turn={(id, rotation) => change(id, { rotation })} items={seen.map(e => heldBy(e, undefined, measured))} pick={el?.id} setPick={setPick} move={(id, box) => change(id, { box })}>{seen.map(e => <Element key={e.id} e={words ? { ...e, text: words.drawn(e.text) } : e} theme={show.themes[0]} themeBox={false} live={false} />)}</Board></Measure></div>
      <div className="props">{!el ? <p className="muted">Click something to change it.</p> : <>
        {one && name !== undefined && <Field label="Name"><input value={called} onChange={e => setCalled(e.target.value)} /></Field>}
        {words && <p className="muted">{words.note}</p>}
        <ObjectLook el={el} show={show} fixed={one} drawn={measured[el.id]?.k} set={x => change(el.id, x)} /><h3>Place</h3><Place b={drawnBox(el, undefined, measured)} set={box => change(el.id, { box })} turn={el.rotation} setTurn={rotation => change(el.id, { rotation })} off={size.off} />
        {!one && <div className="row"><button onClick={() => setItems(l => [...l.filter(e => e !== base), base!])}>To front</button><button onClick={() => setItems(l => [base!, ...l.filter(e => e !== base)])}>To back</button><button onClick={() => add({ ...structuredClone(base!), id: M.uuid(), box: { ...base!.box, x: base!.box.x + 40, y: base!.box.y + 40 } })}>Duplicate</button><button className="danger" onClick={remove}>Delete</button></div>}</>}</div>
    </div></Dialog>;
}
