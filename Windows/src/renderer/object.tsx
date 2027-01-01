// How one thing on a slide, theme, overlay or stage display looks, and a window for arranging a few of them.
import { ALT, CTRL, MAC } from '../core/platform.ts';
import { useEffect, useRef, useState } from 'react';
import { useUndo } from './undo.tsx';
import * as M from '../core/model.ts';
import { changeElement, elementAt, plainAt, spread } from '../core/sizes.ts';
import { around, lined, scaled, type How } from '../core/arrange.ts';
import { adds, Board, Place, usePicks, type Held } from './board.tsx';
import { hasOwn, SizeBar, useSize } from './sizes.tsx';
import { Pick, Check, ColorBox, Dialog, Field, MenuButton, Num, Slider, type MenuItem } from './kit.tsx';
import { MediaPicker } from './pickmedia.tsx';
import { Element } from './slide.tsx';
import { PICTURES, ShowsPick, thingMenu, titleOf } from './things.tsx';
import { TextStyleBox } from './style.tsx';
import { Measure, useMeasured, type Measured } from './words.tsx';
import { WordsBox } from './wordsbox.tsx';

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

/** Its letters changed. Letters cut out of a box need a box. */
const lettered = (el: M.SlideElement, style: M.TextStyle, v: Partial<M.TextStyle>): Partial<M.SlideElement> => ({ style: { ...structuredClone(style), ...v }, ...(v.paint?.kind === 'cut' && !el.fill && !el.source ? { fill: M.BLACK } : style.paint?.kind === 'cut' && 'paint' in v && v.paint?.kind !== 'cut' && el.fill && M.css(el.fill) === M.css(M.BLACK) ? { fill: undefined } : {}) });
/** What several things can be given at once. */
export interface Shared { style?: Partial<M.TextStyle>; fill?: M.RGBA; border?: M.RGBA; borderWidth?: number; corners?: number; opacity?: number }
export const hasLetters = (e: M.SlideElement) => e.kind === 'text' && !(e.shows && PICTURES.has(e.shows.kind));
export const sharedOf = (e: M.SlideElement): Shared => ({ fill: e.fill, border: e.stroke, borderWidth: e.strokeWidth, corners: e.cornerRadius, opacity: e.opacity });
export const shareWith = (e: M.SlideElement, x: Shared, text: M.TextStyle): Partial<M.SlideElement> => ({ ...(x.style && hasLetters(e) ? lettered(e, M.styleOf(e, text), x.style) : {}), ...('fill' in x ? { fill: x.fill?.a ? x.fill : undefined } : {}), ...(x.border ? { stroke: x.border, strokeWidth: e.strokeWidth || 4 } : {}), ...(x.borderWidth !== undefined ? { strokeWidth: x.borderWidth, stroke: e.stroke ?? M.WHITE } : {}), ...(x.corners !== undefined ? { cornerRadius: x.corners } : {}), ...(x.opacity !== undefined ? { opacity: x.opacity } : {}) });
const HOWS: [How, string][] = [['left', 'Left'], ['center', 'Center'], ['right', 'Right'], ['top', 'Top'], ['middle', 'Middle'], ['bottom', 'Bottom'], ['across', 'Space across'], ['down', 'Space down']];
/** Several things at once: lining them up, their place as one, and the looks they share. A change goes to each of them and leaves the rest of its look alone. */
export function Together({ held, move, area, style, look, set, stage, show, off, order, twin, drop }: { held: Held[]; move: (id: string, b: M.Box) => void; /** The whole screen, on the canvas. */ area: M.Box; style?: M.TextStyle; look: Shared; set: (x: Shared) => void; stage?: boolean; show: M.ShowConfig; off: { x: number; y: number }; order?: (front: boolean) => void; twin?: () => void; drop?: () => void }) {
  const [screen, setScreen] = useState(false), free = held.filter(h => !h.locked), b = free.length ? around(free) : undefined, go = (l: { id: string; box: M.Box }[]) => { for (const x of l) move(x.id, x.box); };
  const shift = (x: number, y: number) => go(free.map(h => ({ id: h.id, box: { ...h.box, x: h.box.x + x, y: h.box.y + y } })));
  const place = (n: M.Box) => { if (!b) return; if (n.w !== b.w || n.h !== b.h) go(scaled(free, b.x, b.y, n.w !== b.w ? n.w / b.w : n.h / b.h)); else shift(n.x - b.x, n.y - b.y); };
  return <div data-testid="together"><h3>{held.length} objects</h3><p className="muted">A change here goes to all of them.{held.length > free.length ? ' Locked ones stay where they are.' : ''}</p>
    <Pick label="Line up with" value={screen ? 'screen' : 'each'} set={v => setScreen(v === 'screen')} options={[{ id: 'each', title: 'Line up with each other' }, { id: 'screen', title: 'Line up with the screen' }]} />
    <div className="align" style={{ marginTop: 6 }}>{HOWS.map(([how, title]) => <button key={how} disabled={how === 'across' || how === 'down' ? free.length < 3 : !free.length} onClick={() => go(lined(free, how, screen ? area : undefined))}>{title}</button>)}</div>
    {b && <><h3>Place, as one</h3><Place b={{ x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.w), h: Math.round(b.h) }} set={n => place({ x: n.x === Math.round(b.x) ? b.x : n.x, y: n.y === Math.round(b.y) ? b.y : n.y, w: n.w === Math.round(b.w) ? b.w : n.w, h: n.h === Math.round(b.h) ? b.h : n.h })} off={off} /></>}
    {style && <><h3>Text</h3><TextStyleBox stage={stage} t={style} show={show} set={v => set({ style: v })} /></>}
    <h3>Box</h3>{look.opacity !== undefined && <Slider label="Opacity" value={look.opacity} set={opacity => set({ opacity })} min={0} max={1} reset={1} unit="%" />}<Slider label="Round corners" value={look.corners ?? 0} set={corners => set({ corners })} min={0} max={300} step={1} reset={0} />
    <div className="row"><Field label="Fill"><ColorBox label="Fill" value={look.fill ?? M.CLEAR} set={fill => set({ fill })} /></Field><Field label="Border"><ColorBox label="Border" alpha={false} value={look.border ?? M.WHITE} set={border => set({ border })} /></Field><Field label="Width"><Num label="Border width" value={look.borderWidth ?? 0} max={100} set={borderWidth => set({ borderWidth })} /></Field></div>
    <div className="row">{order && <><button onClick={() => order(true)}>To front</button><button onClick={() => order(false)}>To back</button></>}{twin && <button onClick={twin}>Duplicate</button>}{drop && <button className="danger" onClick={drop}>Delete</button>}</div></div>;
}
/** These to the front or the back, keeping their order among themselves. */
export const reordered = <T extends { id: string }>(l: T[], ids: string[], front: boolean): T[] => { const a = l.filter(e => ids.includes(e.id)), b = l.filter(e => !ids.includes(e.id)); return front ? [...b, ...a] : [...a, ...b]; };

/** Everything about a thing but its place. `theme` is what words without a style of their own follow. */
export function ObjectLook({ el, set, show, theme, inspect, plain, drawn, fixed }: { el: M.SlideElement; set: (x: Partial<M.SlideElement>) => void; show: M.ShowConfig; theme?: M.Theme; inspect?: () => void; /** Always words, never a timer or the like. */ fixed?: boolean; /** Leaves out the words themselves. */ plain?: boolean; /** How much bigger or smaller than set the words are drawn. */ drawn?: number }) {
  const style = M.styleOf(el, (theme ?? show.themes[0]).text);
  return <>
    {el.kind === 'text' && !fixed && <ShowsPick el={el} set={set} show={show} theme={theme} />}
    {el.kind === 'text' && !el.shows && !plain && <WordsBox key={el.id} el={el} rows={3} color={style.color} set={(text, spans) => set({ text, spans })} />}
    {el.kind !== 'text' && el.kind !== 'shape' && <div className="row end"><div className="field"><span>Shows</span><MediaPicker show={show} value={el.source?.media?._0} settings={inspect ? undefined : 'In this box'} set={m => set({ source: m && { media: { _0: m } } })} /></div>{inspect && el.source?.media && <button title="Media settings" onClick={inspect}>⚙</button>}</div>}
    {el.kind === 'text' && !(el.shows && PICTURES.has(el.shows.kind)) && <><h3>Text</h3>{theme && <Check label="Follow Presentation Theme" on={!el.style} set={v => set({ style: v ? undefined : structuredClone(theme.text) })} />}{theme && !el.style && <small className="muted">The theme is “{theme.name}”.</small>}
      {(!theme || el.style) && <TextStyleBox stage={!!el.shows} t={style} drawn={drawn} show={show} set={v => set(lettered(el, style, v))} />}</>}
    <h3>{el.kind === 'text' ? 'Its box' : 'Look'}</h3>
    <Slider label="Opacity" value={el.opacity} set={opacity => set({ opacity })} min={0} max={1} reset={1} unit="%" />
    <Slider label="Round corners" value={el.cornerRadius} set={cornerRadius => set({ cornerRadius })} min={0} max={300} step={1} reset={0} /><Slider label="Soft edges" value={el.feather} set={feather => set({ feather })} min={0} max={200} step={1} reset={0} />
    <div className="row"><Field label={el.kind === 'text' ? 'Box behind' : 'Fill'}><ColorBox label="Fill" value={el.fill ?? (el.kind === 'shape' ? M.rgba(1, 1, 1, 0.9) : M.CLEAR)} set={fill => set({ fill: fill.a ? fill : undefined })} /></Field>
      <Field label="Border"><ColorBox label="Border" alpha={false} value={el.stroke ?? M.WHITE} set={stroke => set({ stroke, strokeWidth: el.strokeWidth || 4 })} /></Field><Field label="Width"><Num label="Border width" value={el.strokeWidth} max={100} set={strokeWidth => set({ strokeWidth, stroke: el.stroke ?? M.WHITE })} /></Field></div>
    <div><Check label="Box shadow" on={!!el.dropShadow} set={v => set({ dropShadow: v ? { color: M.rgba(0, 0, 0, 0.6), blur: 24, x: 0, y: 10 } : undefined })} /><Check label="Flip" on={el.flipX} set={flipX => set({ flipX })} /><Check label="Lock" on={el.locked} set={locked => set({ locked })} /></div>
  </>;
}

/** Arrow keys nudge what is picked, Delete (a Mac's is Backspace) takes it out, Ctrl+A picks everything and Ctrl+D doubles what is picked. */
export function useNudge({ items, picks, setPicks, move, remove, twin }: { items: Held[]; picks: string[]; setPicks?: (ids: string[]) => void; move: (id: string, b: M.Box) => void; remove?: () => void; twin?: () => void }) {
  const f = useRef<(e: KeyboardEvent) => void>(() => {});
  f.current = e => {
    // Another window over the editor has the keys.
    if (document.querySelector('.browse') || (e.target as HTMLElement).isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test((e.target as HTMLElement).tagName)) return;
    const ctrl = e.ctrlKey || e.metaKey, key = e.key.toLowerCase(), l = items.filter(i => picks.includes(i.id) && !(i.alone && picks.length > 1)), free = l.filter(i => !i.locked);
    if (ctrl && key === 'a' && setPicks) { e.preventDefault(); return setPicks(items.filter(i => !i.alone && !i.locked).map(i => i.id)); }
    if (ctrl && key === 'd' && twin && l.length) { e.preventDefault(); return twin(); }
    if (!free.length) return;
    const by = e.shiftKey ? 20 : 2, to = ({ ArrowLeft: [-by, 0], ArrowRight: [by, 0], ArrowUp: [0, -by], ArrowDown: [0, by] } as Record<string, number[]>)[e.key];
    if (to) { e.preventDefault(); for (const i of free) move(i.id, { ...i.box, x: i.box.x + to[0], y: i.box.y + to[1] }); }
    if ((e.key === 'Delete' || (MAC && e.key === 'Backspace')) && remove) { e.preventDefault(); remove(); }
  };
  useEffect(() => { const g = (e: KeyboardEvent) => f.current(e); addEventListener('keydown', g); return () => removeEventListener('keydown', g); }, []);
}

/** Arranges a few things on a screen: an overlay, a message, or the copyright line. `one` is for something that is always a single text. */
export function Designer({ title, name, items: given, show, one, words, onSave, onDelete, onClose }: { title: string; name?: string; items: M.SlideElement[]; show: M.ShowConfig; one?: boolean; /** Help with what can go in the words, and what they come out as. */ words?: { note: string; drawn: (t: string) => string }; onSave: (items: M.SlideElement[], name: string) => void; onDelete?: () => void; onClose: () => void }) {
  const [items, setItems] = useState(given), [called, setCalled] = useState(name ?? ''), { picks, pick, setPick, setPicks } = usePicks(given[0]?.id), size = useSize(show), base = items.find(e => e.id === pick) ?? (one ? items[0] : undefined), el = base && size.key ? elementAt(base, size.key) : base, seen = size.key ? items.map(e => elementAt(e, size.key!)) : items, [measured, measure] = useMeasured();
  const change = (id: string, x: Partial<M.SlideElement>) => setItems(l => l.map(e => (e.id === id ? changeElement(e, size.key, x) : e))), save = () => { if (items !== given || called !== name) onSave(items, called.trim() || name || 'Untitled'); onClose(); };
  const held = seen.map(e => heldBy(e, undefined, measured)), several = seen.filter(e => picks.includes(e.id)), lead = several.findLast(hasLetters) ?? several.at(-1), move = (id: string, box: M.Box) => change(id, { box });
  const remove = () => { if (!one) { setItems(l => l.filter(e => !picks.includes(e.id))); setPick(undefined); } }, twins = () => { const l = items.filter(e => picks.includes(e.id)).map(e => ({ ...structuredClone(e), id: M.uuid(), box: { ...e.box, x: e.box.x + 40, y: e.box.y + 40 } })); setItems(a => [...a, ...l]); setPicks(l.map(e => e.id)); }, order = (front: boolean) => setItems(l => reordered(l, picks, front)), add = (x: Partial<M.SlideElement>) => { const e = M.element(x.kind === 'shape' || x.kind === 'media' || x.shows ? x : { ...x, style: M.textStyle() }); setItems(l => [...l, e]); setPick(e.id); };
  const undoing = useUndo({ items, called }, x => { setItems(x.items); setCalled(x.called); });
  useNudge({ items: held, picks: el ? (picks.length ? picks : [el.id]) : [], move, ...(one ? {} : { setPicks, remove, twin: twins }) });
  return <Dialog title={title} size="full" onClose={save} footer={<>{onDelete && <button className="danger" onClick={() => { onDelete(); onClose(); }}>Delete</button>}{undoing}<span className="grow muted">Drag to move, pull a corner to resize, {CTRL}+click picks several. Hold {ALT} to turn snapping off. Arrow keys nudge.</span><button onClick={() => { if (items === given || confirm('Throw away your changes?')) onClose(); }}>Cancel</button><button className="primary" onClick={save}>Save</button></>}>
    <div className={`editor ${one ? 'two' : 'three'}`}>
      {!one && <div className="layers">{name !== undefined && <Field label="Name"><input value={called} onChange={e => setCalled(e.target.value)} /></Field>}<div className="row"><h3 className="grow">On it, front to back</h3><MenuButton label="Add ▾" title="Add something" items={() => newObjects(add, show)} /></div>{[...items].reverse().map(e => <button key={e.id} className="layer-item" aria-pressed={picks.includes(e.id)} onClick={v => setPick(e.id, adds(v))}>{nameOf(e, show)}</button>)}{!items.length && <p className="muted">Nothing yet. Use Add for text, a picture, a timer and more.</p>}</div>}
      <div className="stage-side"><SizeBar size={size} show={show} role="audience" own={hasOwn(size.key, items)} spread={() => setItems(l => l.map(e => changeElement(e, size.key, { box: spread(e.box, size.aspect) })))} plain={() => setItems(l => l.map(e => plainAt(e, size.key!)))} /><Measure value={measure}><Board aspect={size.aspect} turn={(id, rotation) => change(id, { rotation })} items={held} picks={picks.length || !el ? picks : [el.id]} setPick={setPick} setPicks={setPicks} move={move}>{seen.map(e => <Element key={e.id} e={words ? { ...e, text: words.drawn(e.text) } : e} theme={show.themes[0]} themeBox={false} live={false} />)}</Board></Measure></div>
      <div className="props">{several.length > 1 && lead ? <Together held={held.filter(h => picks.includes(h.id))} move={move} area={size.area} off={size.off} show={show} style={hasLetters(lead) ? M.styleOf(lead, show.themes[0].text) : undefined} look={sharedOf(lead)} set={x => several.forEach(e => change(e.id, shareWith(e, x, show.themes[0].text)))} order={order} twin={twins} drop={remove} /> : !el ? <p className="muted">Click something to change it. {CTRL}+click, or drag over an empty place, picks several.</p> : <>
        {one && name !== undefined && <Field label="Name"><input value={called} onChange={e => setCalled(e.target.value)} /></Field>}
        {words && <p className="muted">{words.note}</p>}
        <ObjectLook el={el} show={show} fixed={one} drawn={measured[el.id]?.k} set={x => change(el.id, x)} /><h3>Place</h3><Place b={drawnBox(el, undefined, measured)} set={box => change(el.id, { box })} turn={el.rotation} setTurn={rotation => change(el.id, { rotation })} off={size.off} />
        {!one && <div className="row"><button onClick={() => order(true)}>To front</button><button onClick={() => order(false)}>To back</button><button onClick={twins}>Duplicate</button><button className="danger" onClick={remove}>Delete</button></div>}</>}</div>
    </div></Dialog>;
}
