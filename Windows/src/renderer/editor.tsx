// The slide editor: what is on each layer, where it sits on each screen, and how it looks.
import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from 'react';
import * as M from '../core/model.ts';
import { chartKey } from '../core/chords.ts';
import { withWords } from './flow.tsx';
import { themeFor } from '../core/view.ts';
import type { AppState } from '../core/api.ts';
import { ActionList } from './actions.tsx';
import { call } from './bridge.ts';
import { ChordLines } from './chords.tsx';
import { MediaInspector } from './inspector.tsx';
import { Check, CHECKER, ColorBox, Dialog, Field, MediaPicker, MenuButton, Num, percent, Pick, Slider, Tabs, ThemePicker, TransitionBox } from './kit.tsx';
import { Canvas, Element, Media, Slide } from './slide.tsx';
import { TextStyleBox } from './style.tsx';

const TABS = ['Object', 'Slide', 'Actions', 'Chords'] as const;
const nameOf = (e: M.SlideElement) => e.name || (e.kind === 'text' ? e.text.split('\n')[0].slice(0, 34) || 'Empty text' : e.kind === 'shape' ? `Shape: ${e.shape}` : e.source?.media ? M.mediaName(e.source.media._0) : 'Picture or video');

export function Editor({ s, p, slideID, onClose }: { s: AppState; p: M.Presentation; slideID: string; onClose: () => void }) {
  const show = s.show, [d, setD] = useState(p), [sid, setSid] = useState(slideID), [pick, setPick] = useState<string>(), [tab, setTab] = useState<(typeof TABS)[number]>('Slide'), [screenID, setScreen] = useState(''), [inspect, setInspect] = useState<string>();
  const [hidden, setHidden] = useState<string[]>([]), past = useRef<M.Presentation[]>([]), lastAt = useRef(0);
  const all = d.groups.flatMap(g => g.slides), x = all.find(y => y.id === sid) ?? all[0], main = d.kind === 'announcement' ? 'announcements' : M.mainLayer(show), mainMedia = M.mainMediaLayer(show), layers = [...M.layersOf(show)].reverse();
  const theme = themeFor(show, d, x), el = x?.elements.find(e => e.id === pick), screen = show.screens.find(c => c.id === screenID), look = screen && M.lookFor(show.looks.find(l => l.id === show.lookID), screen.id);
  const change = (n: M.Presentation) => { const now = Date.now(); if (now - lastAt.current > 500) past.current = [...past.current.slice(-99), d]; lastAt.current = now; setD(n); };
  const set = (y: M.Slide) => change({ ...d, groups: d.groups.map(g => ({ ...g, slides: g.slides.map(z => (z.id === y.id ? y : z)) })) }), edit = (y: Partial<M.Slide>) => set({ ...x, ...y });
  const editEl = (y: Partial<M.SlideElement>) => el && edit({ elements: x.elements.map(e => (e.id === el.id ? { ...e, ...y } : e)) });
  const add = (y: Partial<M.SlideElement>, layerID = el?.layerID) => { const e = M.element({ ...y, ...(layerID && layerID !== main ? { layerID } : {}) }); edit({ elements: [...x.elements, e] }); setPick(e.id); setTab('Object'); };
  const undo = () => { const b = past.current.pop(); if (b) { setD(b); lastAt.current = 0; } };
  const save = async () => { if (d !== p) await call('update', d); onClose(); };
  const leave = () => { if (d === p || confirm('Leave without keeping your changes?')) onClose(); };
  const mediaOn = (id: string) => (id === mainMedia ? x.media : x.layerMedia?.[id]);
  const setMedia = (id: string, m?: M.MediaRef) => { if (id === mainMedia) return edit({ media: m }); const { [id]: _, ...rest } = x.layerMedia ?? {}; edit({ layerMedia: m ? { ...rest, [id]: m } : rest }); };
  const drawn = (id: string) => !hidden.includes(id) && (!look || look.layers.includes(id));

  const keys = useRef<(e: KeyboardEvent) => void>(() => {});
  keys.current = e => {
    const t = e.target as HTMLElement;
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
    if (e.ctrlKey && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); }
    if (!el || el.locked) return;
    const by = e.shiftKey ? 20 : 2, to = ({ ArrowLeft: [-by, 0], ArrowRight: [by, 0], ArrowUp: [0, -by], ArrowDown: [0, by] } as Record<string, number[]>)[e.key], b = boxOf(el, theme);
    if (to) { e.preventDefault(); editEl({ box: { ...b, x: b.x + to[0], y: b.y + to[1] } }); }
    if (e.key === 'Delete') { edit({ elements: x.elements.filter(y => y.id !== el.id) }); setPick(undefined); }
    if (e.ctrlKey && e.key.toLowerCase() === 'd') { e.preventDefault(); add({ ...structuredClone(el), id: M.uuid(), box: { ...b, x: b.x + 40, y: b.y + 40 } }); }
  };
  useEffect(() => { const f = (e: KeyboardEvent) => keys.current(e); addEventListener('keydown', f); return () => removeEventListener('keydown', f); }, []);
  if (!x) return null;
  const at = all.indexOf(x), inspected = inspect !== undefined ? (inspect === 'el' ? el?.source?.media?._0 : mediaOn(inspect)) : undefined;

  return <Dialog title={`Edit slides: ${d.name}`} size="full" onClose={leave} footer={<><button disabled={!past.current.length} onClick={undo}>Undo</button><span className="grow muted">{pick ? 'Drag to move, pull a corner to resize. Hold Alt to turn snapping off. Arrow keys nudge.' : 'Click something on the slide to change it.'}</span><button onClick={leave}>Cancel</button><button className="primary" onClick={save}>Save</button></>}>
    <div className="editor">
      <div className="strip">{all.map((y, i) => <button key={y.id} className="slide" aria-pressed={y === x} onClick={() => { setSid(y.id); setPick(undefined); }}><span className="thumb"><Canvas><Slide slide={y} theme={themeFor(show, d, y)} slideMedia /></Canvas></span><small>{i + 1} {y.label}</small></button>)}</div>
      <div className="layers"><h3>Layers</h3>
        {layers.map(l => { const m = mediaOn(l.id), els = x.elements.filter(e => (e.layerID ?? main) === l.id); return <div key={l.id} className={`layer ${drawn(l.id) ? '' : 'faint'}`}>
          <div className="row"><button className="quiet" title={hidden.includes(l.id) ? 'Show while editing' : 'Hide while editing'} onClick={() => setHidden(h => (h.includes(l.id) ? h.filter(y => y !== l.id) : [...h, l.id]))}>{hidden.includes(l.id) ? '○' : '●'}</button><b className="grow">{l.name}</b>{l.id === main && <small>main</small>}
            <MenuButton className="quiet" label="+" title={`Add to ${l.name}`} items={() => [{ title: 'Text', run: () => add({ text: 'New text', box: { x: 460, y: 440, w: 1000, h: 200 } }, l.id) }, { title: 'Picture or video in a box', run: () => add({ kind: 'media', box: { x: 560, y: 240, w: 800, h: 450 } }, l.id) }, { title: 'Shape', items: (['rectangle', 'ellipse', 'triangle', 'line'] as const).map(shape => ({ title: shape[0].toUpperCase() + shape.slice(1), run: () => add({ kind: 'shape', shape, box: { x: 760, y: 390, w: 400, h: 300 } }, l.id) })) }]} /></div>
          {[...els].reverse().map(e => <button key={e.id} className="layer-item" aria-pressed={e.id === pick} onClick={() => { setPick(e.id); setTab('Object'); }}>{nameOf(e)}{e.screenIDs?.length ? ' ◧' : ''}</button>)}
          <div className="row"><MediaPicker show={show} value={m} none={l.id === mainMedia ? 'Keeps what is playing' : 'No media'} set={v => setMedia(l.id, v)} />{m && <button title="Media settings" onClick={() => setInspect(l.id)}>⚙</button>}</div></div>; })}</div>
      <div className="stage-side"><div className="row bar"><span className="muted">Slide {at + 1} of {all.length}</span><span className="grow" /><span className="muted">See it as</span><Pick label="See it as" value={screenID} set={setScreen} options={[{ id: '', title: 'Every layer' }, ...show.screens.filter(c => c.role === 'audience').map(c => ({ id: c.id, title: `${c.name}, ${c.width} × ${c.height}` }))]} /></div>
        <Stage slide={x} theme={theme} aspect={screen ? screen.width / screen.height : 16 / 9} pick={pick} setPick={id => { setPick(id); if (id) setTab('Object'); }} move={box => editEl({ box })}
          layers={[...layers].reverse().filter(l => drawn(l.id)).map(l => ({ id: l.id, media: mediaOn(l.id) ?? theme.layerMedia?.[l.id], elements: M.partFor(x, l.id, main, screen?.id).elements, main: l.id === main }))} /></div>
      <div className="props"><Tabs value={tab} set={setTab} options={TABS} />
        {tab === 'Object' && (!el ? <p className="muted">Nothing is selected.</p> : <>
          {el.kind === 'text' && <Field label="Words"><textarea rows={4} value={el.text} onChange={e => (M.isWords(el) ? set(withWords(x, e.target.value, el.id)) : editEl({ text: e.target.value, spans: undefined }))} /></Field>}
          {el.kind !== 'text' && el.kind !== 'shape' && <div className="row end"><Field label="Shows"><MediaPicker show={show} value={el.source?.media?._0} set={m => editEl({ source: m && { media: { _0: m } } })} /></Field>{el.source?.media && <button onClick={() => setInspect('el')}>⚙</button>}</div>}
          <Field label="Name"><input value={el.name} placeholder={nameOf(el)} onChange={e => editEl({ name: e.target.value })} /></Field>
          <Field label="Layer"><Pick label="Layer" value={el.layerID ?? main} set={v => editEl({ layerID: v === main ? undefined : v })} options={layers.map(l => ({ id: l.id, title: l.name + (l.id === main ? ' (main)' : '') }))} /></Field>
          <div className="field"><span>Screens</span><div><Check label="Every screen with this layer" on={!el.screenIDs?.length} set={v => editEl({ screenIDs: v ? undefined : [M.mainScreen(show).id] })} />
            {!!el.screenIDs?.length && show.screens.filter(c => c.role === 'audience').map(c => <Check key={c.id} label={c.name} on={el.screenIDs!.includes(c.id)} set={v => { const n = v ? [...el.screenIDs!, c.id] : el.screenIDs!.filter(y => y !== c.id); if (n.length) editEl({ screenIDs: n }); }} />)}</div></div>
          <Place b={boxOf(el, theme)} set={box => editEl({ box })} />
          <Slider label="Opacity" value={el.opacity} set={opacity => editEl({ opacity })} min={0} max={1} reset={1} show={percent} /><Slider label="Turn" value={el.rotation} set={rotation => editEl({ rotation })} min={-180} max={180} step={1} reset={0} show={v => `${v}°`} />
          <Slider label="Round corners" value={el.cornerRadius} set={cornerRadius => editEl({ cornerRadius })} min={0} max={300} step={1} reset={0} /><Slider label="Soft edges" value={el.feather} set={feather => editEl({ feather })} min={0} max={200} step={1} reset={0} />
          <div className="row"><Field label={el.kind === 'text' ? 'Box behind' : 'Fill'}><ColorBox label="Fill" value={el.fill ?? (el.kind === 'shape' ? M.rgba(1, 1, 1, 0.9) : M.CLEAR)} set={fill => editEl({ fill: fill.a ? fill : undefined })} /></Field>
            <Field label="Border"><ColorBox label="Border" alpha={false} value={el.stroke ?? M.WHITE} set={stroke => editEl({ stroke, strokeWidth: el.strokeWidth || 4 })} /></Field><Field label="Width"><Num label="Border width" value={el.strokeWidth} max={100} set={strokeWidth => editEl({ strokeWidth, stroke: el.stroke ?? M.WHITE })} /></Field></div>
          <div><Check label="Shadow" on={!!el.dropShadow} set={v => editEl({ dropShadow: v ? { color: M.rgba(0, 0, 0, 0.6), blur: 24, x: 0, y: 10 } : undefined })} /><Check label="Flip" on={el.flipX} set={flipX => editEl({ flipX })} /><Check label="Lock" on={el.locked} set={locked => editEl({ locked })} /></div>
          {el.kind === 'text' && <><h3>How the words look</h3><Check label="Follow the theme" on={!el.style} set={v => editEl({ style: v ? undefined : structuredClone(theme.text) })} />{el.style && <TextStyleBox t={el.style} set={v => editEl({ style: { ...el.style!, ...v } })} />}</>}
          <div className="row"><button onClick={() => { const n = x.elements.filter(e => e !== el); edit({ elements: [...n, el] }); }}>To front</button><button onClick={() => { const n = x.elements.filter(e => e !== el); edit({ elements: [el, ...n] }); }}>To back</button><button onClick={() => add({ ...structuredClone(el), id: M.uuid(), box: { ...boxOf(el, theme), x: boxOf(el, theme).x + 40 } })}>Duplicate</button><button className="danger" onClick={() => { edit({ elements: x.elements.filter(e => e !== el) }); setPick(undefined); }}>Delete</button></div></>)}
        {tab === 'Slide' && <>
          <Field label="Label"><input value={x.label} onChange={e => edit({ label: e.target.value })} /></Field>
          <div className="field"><span>Theme</span><ThemePicker show={show} value={x.themeID} set={themeID => edit({ themeID })} none="The same as the rest" slide={x} /></div>
          <Field label="Notes for the stage"><textarea rows={4} value={x.notes} onChange={e => edit({ notes: e.target.value })} /></Field>
          <Field label="Background color"><ColorBox label="Background color" value={x.background ?? M.CLEAR} set={background => edit({ background: background.a ? background : undefined })} /></Field>
          <TransitionBox label="Words come in with" usual="The usual" value={x.transition} set={transition => edit({ transition })} /><TransitionBox label="Media comes in with" usual="The usual" value={x.mediaTransition} set={mediaTransition => edit({ mediaTransition })} />
          <Check label="Move on by itself" on={x.autoAdvance !== undefined} set={v => edit({ autoAdvance: v ? 8 : undefined })} />{x.autoAdvance !== undefined && <Field label="After this many seconds"><Num label="Seconds" value={x.autoAdvance} min={0.5} step={0.5} set={autoAdvance => edit({ autoAdvance })} /></Field>}
          <Check label="Next skips this slide" on={!x.enabled} set={v => edit({ enabled: !v })} /></>}
        {tab === 'Actions' && <><p className="muted">These run when the slide goes live.</p><ActionList show={show} actions={x.actions} set={actions => edit({ actions })} /></>}
        {tab === 'Chords' && <ChordLines slide={x} set={chords => edit({ chords })} songKey={chartKey(d)} />}</div>
    </div>
    {inspected && inspect !== undefined && <MediaInspector m={inspected} show={show} where="For this slide only" onClose={() => setInspect(undefined)} set={m => (inspect === 'el' ? editEl({ source: { media: { _0: m } } }) : setMedia(inspect, m))} />}
  </Dialog>;
}

const boxOf = (e: M.SlideElement, t: M.Theme) => (e.kind === 'text' && M.isSafe(e.box) ? t.textBox : e.box);
function Place({ b, set }: { b: M.Box; set: (b: M.Box) => void }) {
  return <div className="row four">{(['x', 'y', 'w', 'h'] as const).map((k, i) => <Field key={k} label={['Left', 'Top', 'Width', 'Height'][i]}><Num label={['Left', 'Top', 'Width', 'Height'][i]} value={Math.round(b[k])} min={i < 2 ? -4000 : 10} max={8000} set={v => set({ ...b, [k]: v })} /></Field>)}</div>;
}

interface Drawn { id: string; media?: M.MediaRef; elements: M.SlideElement[]; main: boolean }
/** The slide on a screen of any shape. The dashed frame is the usual 1920 by 1080; past it only this shape of screen shows. */
function Stage({ slide, theme, aspect, layers, pick, setPick, move }: { slide: M.Slide; theme: M.Theme; aspect: number; layers: Drawn[]; pick?: string; setPick: (id?: string) => void; move: (b: M.Box) => void }) {
  const ref = useRef<HTMLDivElement>(null), [k, setK] = useState(0), [lines, setLines] = useState<{ x?: number; y?: number }>({});
  const W = aspect >= 16 / 9 ? 1080 * aspect : 1920, H = aspect >= 16 / 9 ? 1080 : 1920 / aspect, ox = (W - 1920) / 2, oy = (H - 1080) / 2;
  useLayoutEffect(() => { const e = ref.current!, f = () => setK(Math.min((e.clientWidth - 16) / W, (e.clientHeight - 16) / H)); f(); const o = new ResizeObserver(f); o.observe(e); return () => o.disconnect(); }, [W, H]);
  const sel = layers.flatMap(l => l.elements).find(e => e.id === pick), hasMedia = layers.some(l => l.media);
  const grab = (e: PointerEvent, el: M.SlideElement, hx = 0, hy = 0) => {
    if (e.button) return;
    e.stopPropagation(); setPick(el.id);
    if (el.locked) return;
    const b = boxOf(el, theme), from = { x: e.clientX, y: e.clientY }, t = e.currentTarget as HTMLElement;
    t.setPointerCapture(e.pointerId);
    let moved = false;
    const drag = (m: globalThis.PointerEvent) => {
      const dx = (m.clientX - from.x) / k, dy = (m.clientY - from.y) / k;
      if (!moved && Math.hypot(dx, dy) * k < 3) return;
      moved = true;
      let n = { ...b };
      const guide: { x?: number; y?: number } = {}, snap = (v: number, to: number[]) => (m.altKey ? undefined : to.find(q => Math.abs(q - v) < 8 / k));
      const xs = [-ox, 0, 120, 960, 1800, 1920, 1920 + ox], ys = [-oy, 0, 90, 540, 990, 1080, 1080 + oy];
      if (!hx && !hy) {
        n.x += dx; n.y += dy;
        for (const f of [0.5, 0, 1]) { const g = snap(n.x + n.w * f, xs); if (g !== undefined) { n.x = g - n.w * f; guide.x = g; break; } }
        for (const f of [0.5, 0, 1]) { const g = snap(n.y + n.h * f, ys); if (g !== undefined) { n.y = g - n.h * f; guide.y = g; break; } }
      } else {
        let l = b.x, r = b.x + b.w, u = b.y, d = b.y + b.h;
        if (hx < 0) { l += dx; const g = snap(l, xs); if (g !== undefined) l = guide.x = g; } if (hx > 0) { r += dx; const g = snap(r, xs); if (g !== undefined) r = guide.x = g; }
        if (hy < 0) { u += dy; const g = snap(u, ys); if (g !== undefined) u = guide.y = g; } if (hy > 0) { d += dy; const g = snap(d, ys); if (g !== undefined) d = guide.y = g; }
        n = { x: Math.min(l, r - 20), y: Math.min(u, d - 20), w: Math.max(20, r - l), h: Math.max(20, d - u) };
        // A corner pulled with Shift, or on a picture, keeps its shape.
        if (hx && hy && (m.shiftKey || el.kind === 'media' || el.kind === 'image')) { const h = (n.w * b.h) / b.w; if (hy < 0) n.y += n.h - h; n.h = h; }
      }
      setLines(guide); move({ x: Math.round(n.x), y: Math.round(n.y), w: Math.round(n.w), h: Math.round(n.h) });
    };
    const up = () => { t.removeEventListener('pointermove', drag); t.removeEventListener('pointerup', up); setLines({}); };
    t.addEventListener('pointermove', drag); t.addEventListener('pointerup', up);
  };
  const b = sel && boxOf(sel, theme);
  return <div ref={ref} className="edit-area" onPointerDown={() => setPick(undefined)}><div className="edit-screen" data-testid="edit-screen" style={{ width: W * k, height: H * k, background: CHECKER }}>
    {k > 0 && <div style={{ position: 'absolute', width: W, height: H, transform: `scale(${k})`, transformOrigin: '0 0' }}>
      {!hasMedia && theme.background.a > 0 && <div className="fill" style={{ background: M.css(theme.background) }} />}{!hasMedia && theme.media && <Media m={theme.media} live={false} />}
      {layers.map(l => <div key={l.id} className="fill">{l.media && <Media m={l.media} live={false} />}{l.main && slide.background && <div className="fill" style={{ background: M.css(slide.background) }} />}
        <div className="canvas" style={{ left: ox, top: oy }}>{l.elements.map(e => { const q = boxOf(e, theme); return <div key={e.id}><Element e={e} theme={theme} live={false} />
          {e.kind !== 'text' && e.kind !== 'shape' && !e.source?.media && <div className="empty-box" style={{ left: q.x, top: q.y, width: q.w, height: q.h }}>Choose a picture or video</div>}
          <div className="hit" style={{ left: q.x, top: q.y, width: q.w, height: q.h, transform: `rotate(${e.rotation}deg)` }} onPointerDown={v => grab(v, e)} /></div>; })}</div></div>)}
      <div className="canvas guides" style={{ left: ox, top: oy, outlineWidth: 1 / k }}>
        {lines.x !== undefined && <i style={{ left: lines.x, top: -oy, width: 2 / k, height: H }} />}{lines.y !== undefined && <i style={{ top: lines.y, left: -ox, height: 2 / k, width: W }} />}
        {sel && b && <div className="picked-box" style={{ left: b.x, top: b.y, width: b.w, height: b.h, transform: `rotate(${sel.rotation}deg)`, outlineWidth: 2 / k }}>
          {!sel.locked && [-1, 0, 1].flatMap(hy => [-1, 0, 1].map(hx => (hx || hy) && <span key={`${hx}${hy}`} className="handle" style={{ width: 12 / k, height: 12 / k, left: `calc(${(hx + 1) * 50}% - ${6 / k}px)`, top: `calc(${(hy + 1) * 50}% - ${6 / k}px)`, cursor: hx && hy ? (hx === hy ? 'nwse-resize' : 'nesw-resize') : hx ? 'ew-resize' : 'ns-resize' }} onPointerDown={v => grab(v, sel, hx, hy)} />))}</div>}
      </div></div>}
  </div></div>;
}
