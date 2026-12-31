// The slide editor: what is on each layer, where it sits on each screen, and how it looks.
import { useEffect, useRef, useState } from 'react';
import { useUndo } from './undo.tsx';
import * as M from '../core/model.ts';
import { chartKey } from '../core/chords.ts';
import { withWords } from './flow.tsx';
import { themeFor } from '../core/view.ts';
import type { AppState } from '../core/api.ts';
import { ActionList } from './actions.tsx';
import { call } from './bridge.ts';
import { ChordLines } from './chords.tsx';
import { MediaInspector } from './inspector.tsx';
import { changeElement, elementAt, plainAt, slideAt, spread, themeAt } from '../core/sizes.ts';
import { hasOwn, SizeBar, useSize } from './sizes.tsx';
import { Board, Place } from './board.tsx';
import { Check, ColorBox, Dialog, Field, MediaPicker, MenuButton, Num, Pick, Tabs, ThemePicker, TransitionBox } from './kit.tsx';
import { Measure, useMeasured } from './words.tsx';
import { boxOf, drawnBox, heldBy, nameOf, newObjects, ObjectLook, placed, turnOf } from './object.tsx';
import { Canvas, Element, Media, Slide } from './slide.tsx';

const TABS = ['Object', 'Slide', 'Actions', 'Chords'] as const;

export function Editor({ s, p, slideID, onClose }: { s: AppState; p: M.Presentation; slideID: string; onClose: () => void }) {
  const show = s.show, [d, setD] = useState(p), [sid, setSid] = useState(slideID), [pick, setPick] = useState<string>(), [tab, setTab] = useState<(typeof TABS)[number]>('Slide'), size = useSize(show), [inspect, setInspect] = useState<string>();
  const [measured, measure] = useMeasured();
  const [hidden, setHidden] = useState<string[]>([]);
  const all = d.groups.flatMap(g => g.slides), x = all.find(y => y.id === sid) ?? all[0], seen = x && size.key ? slideAt(x, size.key) : x, main = d.kind === 'announcement' ? 'announcements' : M.mainLayer(show), mainMedia = M.mainMediaLayer(show), layers = [...M.layersOf(show)].reverse();
  const usual = themeFor(show, d, x), theme = size.key ? themeAt(usual, size.key) : usual, el = seen?.elements.find(e => e.id === pick), base = x?.elements.find(e => e.id === pick), screen = size.screen, look = screen && M.lookFor(show.looks.find(l => l.id === show.lookID), screen.id);
  const change = setD, undoing = useUndo({ d }, x => setD(x.d));
  const set = (y: M.Slide) => change({ ...d, groups: d.groups.map(g => ({ ...g, slides: g.slides.map(z => (z.id === y.id ? y : z)) })) }), edit = (y: Partial<M.Slide>) => set({ ...x, ...y });
  const editOne = (id: string, y: Partial<M.SlideElement>) => edit({ elements: x.elements.map(e => (e.id === id ? changeElement(e, size.key, placed(size.key ? elementAt(e, size.key) : e, theme, y)) : e)) }), editEl = (y: Partial<M.SlideElement>) => el && editOne(el.id, y);
  const add = (y: Partial<M.SlideElement>, layerID = el?.layerID) => { const e = M.element({ ...y, ...(layerID && layerID !== main ? { layerID } : {}) }); edit({ elements: [...x.elements, e] }); setPick(e.id); setTab('Object'); };
  const twin = () => { const b = boxOf(base!, usual); add({ ...structuredClone(base!), rotation: turnOf(base!, usual), id: M.uuid(), box: { ...b, x: b.x + 40, y: b.y + 40 } }); };
  const save = async () => { if (d !== p) await call('update', d); onClose(); };
  const leave = () => { if (d === p || confirm('Throw away your changes?')) onClose(); };
  const mediaOn = (id: string) => (id === mainMedia ? x.media : x.layerMedia?.[id]);
  const setMedia = (id: string, m?: M.MediaRef) => { if (id === mainMedia) return edit({ media: m }); const { [id]: _, ...rest } = x.layerMedia ?? {}; edit({ layerMedia: m ? { ...rest, [id]: m } : rest }); };
  const drawn = (id: string) => !hidden.includes(id) && (!look || look.layers.includes(id));

  const keys = useRef<(e: KeyboardEvent) => void>(() => {});
  keys.current = e => {
    const t = e.target as HTMLElement;
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
    if (!el || el.locked) return;
    const by = e.shiftKey ? 20 : 2, to = ({ ArrowLeft: [-by, 0], ArrowRight: [by, 0], ArrowUp: [0, -by], ArrowDown: [0, by] } as Record<string, number[]>)[e.key], b = drawnBox(el, theme, measured);
    if (to) { e.preventDefault(); editEl({ box: { ...b, x: b.x + to[0], y: b.y + to[1] } }); }
    if (e.key === 'Delete') { edit({ elements: x.elements.filter(y => y.id !== el.id) }); setPick(undefined); }
    if (e.ctrlKey && e.key.toLowerCase() === 'd') { e.preventDefault(); twin(); }
  };
  useEffect(() => { const f = (e: KeyboardEvent) => keys.current(e); addEventListener('keydown', f); return () => removeEventListener('keydown', f); }, []);
  if (!x) return null;
  const drawing = [...layers].reverse().filter(l => drawn(l.id)).map(l => ({ id: l.id, media: mediaOn(l.id) ?? theme.layerMedia?.[l.id], elements: M.partFor(seen, l.id, main, screen?.id).elements }));
  const at = all.indexOf(x), inspected = inspect !== undefined ? (inspect === 'el' ? el?.source?.media?._0 : mediaOn(inspect)) : undefined;

  return <Dialog title={`Edit slides: ${d.name}`} size="full" onClose={save} footer={<>{undoing}<span className="grow muted">{pick ? 'Drag to move, pull a corner to resize. Hold Alt to turn snapping off. Arrow keys nudge.' : 'Click something on the slide to change it.'}</span><button onClick={leave}>Cancel</button><button className="primary" onClick={save}>Save</button></>}>
    <div className="editor">
      <div className="strip">{all.map((y, i) => <button key={y.id} className="slide" aria-pressed={y === x} onClick={() => { setSid(y.id); setPick(undefined); }}><span className="thumb"><Canvas><Slide slide={y} theme={themeFor(show, d, y)} slideMedia /></Canvas></span><small>{i + 1} {y.label}</small></button>)}</div>
      <div className="layers"><h3>Layers</h3>
        {layers.map(l => { const m = mediaOn(l.id), els = x.elements.filter(e => (e.layerID ?? main) === l.id); return <div key={l.id} className={`layer ${drawn(l.id) ? '' : 'faint'}`}>
          <div className="row"><button className="quiet" title={hidden.includes(l.id) ? 'Show while editing' : 'Hide while editing'} onClick={() => setHidden(h => (h.includes(l.id) ? h.filter(y => y !== l.id) : [...h, l.id]))}>{hidden.includes(l.id) ? '○' : '●'}</button><b className="grow">{l.name}</b>{l.id === main && <small>main</small>}
            <MenuButton className="quiet" label="+" title={`Add to ${l.name}`} items={() => newObjects(y => add(y, l.id))} /></div>
          {[...els].reverse().map(e => <button key={e.id} className="layer-item" aria-pressed={e.id === pick} onClick={() => { setPick(e.id); setTab('Object'); }}>{nameOf(e)}{e.screenIDs?.length ? ' ◧' : ''}</button>)}
          <div className="row"><MediaPicker show={show} value={m} none={l.id === mainMedia ? 'Keeps what is playing' : 'No media'} set={v => setMedia(l.id, v)} />{m && <button title="Media settings" onClick={() => setInspect(l.id)}>⚙</button>}</div></div>; })}</div>
      <div className="stage-side"><div className="row bar"><span className="muted">Slide {at + 1} of {all.length}</span></div><SizeBar size={size} show={show} role="audience" usual="Every layer, 1920 × 1080" own={hasOwn(size.key, x.elements)} spread={() => edit({ elements: x.elements.map(e => changeElement(e, size.key, { box: spread(boxOf(e, usual), size.aspect), rotation: turnOf(e, usual) })) })} plain={() => edit({ elements: x.elements.map(e => plainAt(e, size.key!)) })} />
        <Measure value={measure}><Board aspect={size.aspect} turn={(id, rotation) => editOne(id, { rotation })} pick={pick} setPick={id => { setPick(id); if (id) setTab('Object'); }} move={(id, box) => editOne(id, { box })}
          items={drawing.flatMap(l => l.elements).map(e => heldBy(e, theme, measured))} under={<>{!drawing.some(l => l.media) && <>{theme.background.a > 0 && <div className="fill" style={{ background: M.css(theme.background) }} />}{theme.media && <Media m={theme.media} live={false} />}</>}
            {drawing.map(l => <div key={l.id} className="fill">{l.media && <Media m={l.media} live={false} />}{l.id === main && x.background && <div className="fill" style={{ background: M.css(x.background) }} />}
              <div className="fill"><Canvas top><div className="canvas">{l.id === main && theme.elements?.map(e => <Element key={e.id} e={e} theme={theme} themeBox={false} live={false} />)}{l.elements.map(e => <Element key={e.id} e={e} theme={theme} live={false} />)}</div></Canvas></div></div>)}</>} /></Measure></div>
      <div className="props"><Tabs value={tab} set={setTab} options={TABS} />
        {tab === 'Object' && (!el ? <p className="muted">Nothing is selected.</p> : <>
          {el.kind === 'text' && <Field label="Words"><textarea rows={4} value={el.text} onChange={e => (M.isWords(el) ? set(withWords(x, e.target.value, el.id)) : editEl({ text: e.target.value, spans: undefined }))} /></Field>}
          <Field label="Name"><input value={el.name} placeholder={nameOf(el)} onChange={e => editEl({ name: e.target.value })} /></Field>
          <Field label="Layer"><Pick label="Layer" value={el.layerID ?? main} set={v => editEl({ layerID: v === main ? undefined : v })} options={layers.map(l => ({ id: l.id, title: l.name + (l.id === main ? ' (main)' : '') }))} /></Field>
          <div className="field"><span>Outputs</span><div><Check label="Every output with this layer" on={!el.screenIDs?.length} set={v => editEl({ screenIDs: v ? undefined : show.screens.slice(0, 1).map(c => c.id) })} />
            {!!el.screenIDs?.length && show.screens.filter(c => c.role === 'audience').map(c => <Check key={c.id} label={c.name} on={el.screenIDs!.includes(c.id)} set={v => { const n = v ? [...el.screenIDs!, c.id] : el.screenIDs!.filter(y => y !== c.id); if (n.length) editEl({ screenIDs: n }); }} />)}</div></div>
          <Place b={drawnBox(el, theme, measured)} set={box => editEl({ box })} turn={turnOf(el, theme)} setTurn={rotation => editEl({ rotation })} off={size.off} />
          <ObjectLook el={el} set={editEl} show={show} theme={theme} plain drawn={measured[el.id]?.k} inspect={() => setInspect('el')} />
          <div className="row"><button onClick={() => { const n = x.elements.filter(e => e !== base); edit({ elements: [...n, base!] }); }}>To front</button><button onClick={() => { const n = x.elements.filter(e => e !== base); edit({ elements: [base!, ...n] }); }}>To back</button><button onClick={twin}>Duplicate</button><button className="danger" onClick={() => { edit({ elements: x.elements.filter(e => e !== base) }); setPick(undefined); }}>Delete</button></div></>)}
        {tab === 'Slide' && <>
          <Field label="Label"><input value={x.label} onChange={e => edit({ label: e.target.value })} /></Field>
          <div className="field"><span>Theme</span><ThemePicker show={show} value={x.themeID} set={themeID => edit({ themeID })} none="Follow Presentation Theme" slide={x} /></div>
          <Field label="Notes for the stage"><textarea rows={4} value={x.notes} onChange={e => edit({ notes: e.target.value })} /></Field>
          <Field label="Background color"><ColorBox label="Background color" value={x.background ?? M.CLEAR} set={background => edit({ background: background.a ? background : undefined })} /></Field>
          <TransitionBox label="Words Transition" usual="Follow Presentation Word Transition" value={x.transition} set={transition => edit({ transition })} /><TransitionBox label="Media Transition" usual="Follow Presentation Media Transition" value={x.mediaTransition} set={mediaTransition => edit({ mediaTransition })} />
          <Field label="Go to the next slide"><Pick label="Go to the next slide" value={x.afterMedia ? 'media' : x.autoAdvance !== undefined ? 'time' : 'click'} set={v => edit({ afterMedia: v === 'media' ? true : undefined, autoAdvance: v === 'time' ? x.autoAdvance ?? 8 : undefined })} options={[{ id: 'click', title: 'When I click' }, { id: 'time', title: 'After a time' }, { id: 'media', title: 'When its video or audio ends' }]} /></Field>
          {x.afterMedia ? <p className="muted">{M.waitsFor(x) === 'video' ? `It waits for the video${x.audio ? ', not the audio' : ''}. A video that loops counts as ended after one time through.` : M.waitsFor(x) === 'audio' ? (x.audio!.loop ? 'This audio loops, so it never ends. Turn its loop off for this to work.' : 'It waits for the audio.') : 'This slide has no video or audio yet, so it waits for a click.'}</p>
            : x.autoAdvance !== undefined && <Field label="After this many seconds"><Num label="Seconds" value={x.autoAdvance} min={0.5} step={0.5} set={autoAdvance => edit({ autoAdvance })} /></Field>}
          <Check label="Next skips this slide" on={!x.enabled} set={v => edit({ enabled: !v })} /></>}
        {tab === 'Actions' && <><p className="muted">These run when the slide goes live. Clears come first, so they take off what was on before and never this slide.</p><ActionList show={show} actions={x.actions} set={actions => edit({ actions })} />
          {x.actions.length > 0 && <><Check label="Run them again each time a slideshow comes round" on={!!x.everyRound} set={v => edit({ everyRound: v || undefined })} /><p className="muted">Off, they run once when you start it, so the music isn't started over.</p></>}</>}
        {tab === 'Chords' && <ChordLines slide={x} set={chords => edit({ chords })} songKey={chartKey(d)} />}</div>
    </div>
    {inspected && inspect !== undefined && <MediaInspector m={inspected} show={show} where="For this slide only" onClose={() => setInspect(undefined)} set={m => (inspect === 'el' ? editEl({ source: { media: { _0: m } } }) : setMedia(inspect, m))} />}
  </Dialog>;
}
