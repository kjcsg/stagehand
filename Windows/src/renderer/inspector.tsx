// The media inspector: how a picture or video plays and looks, and what it does as it plays.
import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from 'react';
import { useUndo } from './undo.tsx';
import * as M from '../core/model.ts';
import type { Prefs } from '../core/api.ts';
import { afterOf, plainEnd, playbackOf, type After, type Playback } from '../core/playing.ts';
import { frameAt, onFrame, timecode } from '../core/timecode.ts';
import { ActionList } from './actions.tsx';
import { call, mediaURL } from './bridge.ts';
import { Deck } from './deck.ts';
import { Check, ColorBox, Dialog, Field, Num, Pick, Slider, Tabs, Time } from './kit.tsx';
import { Framed, Media, useMoving } from './slide.tsx';

const TABS = ['Info', 'Playback', 'Effects', 'Markers'] as const;
const NOW = 'Current Playback Time';
const FITS = [{ id: 'fit', title: 'Show all of it' }, { id: 'fill', title: 'Fill the screen' }, { id: 'stretch', title: 'Stretch' }, { id: 'blur', title: 'Blurred edges' }] as const;

/** Draws what the player shows. */
function Preview({ deck, m }: { deck: Deck; m: M.MediaRef }) {
  const front = useRef<HTMLCanvasElement>(null), back = useRef<HTMLCanvasElement>(null), blur = !!m.adjust?.blurFill;
  useLayoutEffect(() => { const l = [front.current, back.current].filter(x => !!x); l.forEach(c => deck.show(c)); return () => l.forEach(c => deck.hide(c)); }, [deck, blur]);
  useMoving(m, front, () => deck, [deck]);
  return <Framed m={m} back={blur ? s => <canvas ref={back} data-small="1" style={s} /> : undefined}>{s => <canvas ref={front} style={s} />}</Framed>;
}

/** The time line and the play buttons. It keeps the time to itself, so the rest of the window isn't redrawn on every frame. */
function Transport({ deck, m, fps, long, adjust }: { deck: Deck; m: M.MediaRef; fps: number; long: number; adjust: (x: Partial<M.MediaAdjust>) => void }) {
  const [, redraw] = useState(0), a = m.adjust ?? {}, at = deck.time, from = a.inPoint ?? 0, to = a.outPoint ?? long, line = useRef<HTMLDivElement>(null), pc = (t: number) => `${(t / (long || 1)) * 100}%`;
  useEffect(() => { let due = 0; deck.onTime = () => { due ||= requestAnimationFrame(() => { due = 0; redraw(n => n + 1); }); }; return () => { cancelAnimationFrame(due); deck.onTime = () => {}; }; }, [deck]);
  // Into the middle of a frame, so rounding can't show the one beside it.
  const seek = (t: number) => deck.seek((frameAt(Math.max(0, Math.min(t, long - 1 / fps)), fps) + 0.5) / fps), go = (n: number) => { deck.pause(); seek((frameAt(at, fps) + n) / fps); };
  const drag = (end: 'in' | 'out') => (e: PointerEvent<HTMLButtonElement>) => {
    const b = e.currentTarget, r = line.current!.getBoundingClientRect(); b.setPointerCapture(e.pointerId); deck.pause();
    b.onpointermove = p => { const t = onFrame(Math.max(0, Math.min(1, (p.clientX - r.left) / r.width)) * long, fps); if (end === 'in' ? t < to - 0.5 / fps : t > from + 0.5 / fps) { adjust(end === 'in' ? { inPoint: t } : { outPoint: t < long - 0.5 / fps ? t : undefined }); seek(end === 'in' ? t : t - 1 / fps); } };
    b.onpointerup = () => { b.onpointermove = b.onpointerup = null; };
  };
  // On its last frame there is nothing left to play.
  const left = deck.done || (!deck.playing && at >= to - 1.5 / fps) ? 0 : Math.max(0, to - onFrame(frameAt(at, fps) / fps, fps));
  return <div className="transport"><div className="line" ref={line}><span className="kept" style={{ left: pc(from), right: pc(Math.max(0, long - to)) }} />
      <input type="range" aria-label="Position" min={0} max={long || 1} step="any" value={Math.min(at, long || 1)} onChange={e => seek(Number(e.target.value))} />
      <button className="edge" aria-label="Drag the start" title="Drag to where it starts" style={{ left: pc(from) }} onPointerDown={drag('in')} /><button className="edge out" aria-label="Drag the end" title="Drag to where it ends" style={{ left: pc(to) }} onPointerDown={drag('out')} />
      {m.markers?.map(k => <button key={k.id} className="pin" title={k.name || timecode(k.at, fps)} style={{ left: pc(k.at), background: M.css(k.color) }} onClick={() => seek(k.at)} />)}</div>
    <div className="row"><span className="time" data-testid="now">{timecode(at, fps)}</span><span className="grow" />
      <button title="To the start" onClick={() => seek(from)}>⇤</button><button title="Back 15 seconds" onClick={() => seek(at - 15)}>−15</button><button title="Back a frame" onClick={() => go(-1)}>‹</button>
      <button className="primary" onClick={() => (deck.playing ? deck.pause() : deck.play())}>{deck.playing ? 'Pause' : 'Play'}</button>
      <button title="On a frame" onClick={() => go(1)}>›</button><button title="On 15 seconds" onClick={() => seek(at + 15)}>+15</button><button title="To the end" onClick={() => seek(to - 1 / fps)}>⇥</button>
      <span className="grow" /><span className="time" title="Left to play">−{timecode(left, fps)}</span></div></div>;
}

/** The player lives as long as the window does. */
export function MediaInspector(p: { m: M.MediaRef; show: M.ShowConfig; set: (m: M.MediaRef) => void; onClose: () => void; where: string }) {
  const plays = p.m.kind === 'video' || p.m.kind === 'audio', [deck, setDeck] = useState<Deck>();
  useEffect(() => { if (!plays) return; const d = new Deck(p.m); setDeck(d); return () => d.release(); }, []);
  return plays && !deck ? null : <Inspector {...p} m={p.m} deck={deck} />;
}

type Effect = [string, keyof M.MediaAdjust, number, number, number, ('%' | '°')?, number?];
const EFFECTS: Effect[] = [['Opacity', 'opacity', 1, 0, 1, '%'], ['Zoom', 'zoom', 1, 0.25, 4, '%'], ['Move across', 'offsetX', 0, -1920, 1920, undefined, 1], ['Move up or down', 'offsetY', 0, -1080, 1080, undefined, 1], ['Brightness', 'brightness', 0, -1, 1, '%'], ['Contrast', 'contrast', 1, 0, 2, '%'], ['Saturation', 'saturation', 1, 0, 3, '%'], ['Hue', 'hue', 0, -180, 180, '°', 1], ['Blur', 'blur', 0, 0, 60, undefined, 1], ['Gray', 'grayscale', 0, 0, 1, '%'], ['Sepia', 'sepia', 0, 0, 1, '%'], ['Invert', 'invert', 0, 0, 1, '%']];

function Inspector({ m: given, show, set: save, onClose, where, deck }: Parameters<typeof MediaInspector>[0] & { deck?: Deck }) {
  const [prefs, setPrefs] = useState<Prefs>(), [m, setM] = useState(given), [tab, setTab] = useState<(typeof TABS)[number]>('Info'), [size, setSize] = useState(''), [fps, setFps] = useState(30), [known, setKnown] = useState(false), [bad, setBad] = useState(false), [cropping, setCropping] = useState(!!given.adjust?.crop);
  const found = useRef(false), now = useRef(m), keep = useRef(save), waiting = useRef<ReturnType<typeof setTimeout>>(undefined); keep.current = save;
  // The picture here follows at once; the library and the screens a few times a second while something is dragged.
  const store = () => { clearTimeout(waiting.current); waiting.current = undefined; keep.current(now.current); };
  const set = (x: Partial<M.MediaRef>) => { now.current = { ...now.current, ...x }; setM(now.current); waiting.current ??= setTimeout(store, 100); }, adjust = (x: Partial<M.MediaAdjust>) => set({ adjust: { ...now.current.adjust, ...x } });
  const undoing = useUndo({ m }, x => { now.current = x.m; setM(x.m); waiting.current ??= setTimeout(store, 100); }, found);
  useEffect(() => () => { if (waiting.current) store(); }, []);
  const a = m.adjust ?? {}, video = m.kind === 'video', input = m.kind === 'camera' || m.kind === 'ndi', plays = !!deck, long = m.duration ?? 0, from = a.inPoint ?? 0, to = a.outPoint ?? long, here = () => frameAt(deck!.time, fps) / fps;
  const tabs = TABS.filter(t => (t !== 'Effects' || m.kind !== 'audio') && (t !== 'Markers' || video));
  useEffect(() => { void call('state').then(s => setPrefs(s.prefs)); if (video) void call('frameRate', m.path).then(n => { if (n) { setFps(n); setKnown(true); } }); }, []);
  useLayoutEffect(() => deck?.set(m), [m]);
  useEffect(() => deck?.hear({ volume: prefs?.previewVolume ?? 1, device: prefs?.previewDevice }), [prefs, m.muted]);
  useEffect(() => {
    if (!deck) { if (m.kind === 'image') { const i = new Image(); i.onload = () => setSize(`${i.naturalWidth} × ${i.naturalHeight}`); i.src = mediaURL(m.path); } return; }
    const look = () => { if (deck.size.w) setSize(`${deck.size.w} × ${deck.size.h}`); if (deck.duration && Math.abs((now.current.duration ?? 0) - deck.duration) > 0.01) { found.current = true; set({ duration: deck.duration }); } };
    look(); deck.v0.addEventListener('loadedmetadata', look); deck.onError = () => setBad(true); if (deck.failed) setBad(true);
    return () => deck.v0.removeEventListener('loadedmetadata', look);
  }, [deck]);

  const slide = (label: string, k: keyof M.MediaAdjust, usual: number, min: number, max: number, unit?: '%' | '°', step?: number, limits?: [number, number]) => <Slider label={label} value={(a[k] as number | undefined) ?? usual} set={v => adjust({ [k]: v })} min={min} max={max} step={step} reset={usual} unit={unit} limits={limits} />;
  /** The effects of the whole thing, or of the moment a marker is at. */
  const effects = (x: Partial<M.MediaAdjust>, to: (y: Partial<M.MediaAdjust>) => void) => EFFECTS.map(([label, k, usual, min, max, unit, step]) => <Slider key={k} label={label} value={(x[k] as number | undefined) ?? usual} set={v => to({ [k]: v })} min={min} max={max} step={step} reset={usual} unit={unit} />);
  const pin = (at: number, name: string, look?: Partial<M.MediaAdjust>): M.Marker => ({ id: M.uuid(), at, name, color: M.hex('#F2B84B')!, actions: [], ...(look ? { look } : {}) }), pins = (l: M.Marker[]) => set({ markers: [...(now.current.markers ?? []), ...l].sort((x, y) => x.at - y.at) });
  const kind = playbackOf(m), after = afterOf(m), play = (playback: Playback, then: After) => { const { loop, end } = plainEnd(playback, then); set({ loop, adjust: { ...now.current.adjust, playback, after: then, end } }); };
  const starts = (v: number) => { if (v < to) adjust({ inPoint: v }); }, ends = (v: number) => { if (v > from) adjust({ outPoint: v < long - 0.5 / fps ? v : undefined }); };
  const crop = a.crop ?? { l: 0, t: 0, r: 0, b: 0 }, trim = (label: string, k: keyof typeof crop) => <Slider label={label} value={crop[k]} min={0} max={0.45} step={0.005} reset={0} unit="%" set={v => adjust({ crop: { ...crop, [k]: v } })} />;
  const picture = <>
    <div className="row"><Field label="Fit"><Pick label="Fit" value={a.blurFill ? 'blur' : a.scaling ?? 'fill'} set={v => adjust(v === 'blur' ? { scaling: 'fit', blurFill: true } : { scaling: v, blurFill: undefined })} options={[...FITS]} /></Field>
      <Field label="Turn"><Pick label="Turn" value={String(a.rotation ?? 0)} set={v => adjust({ rotation: Number(v) as 0 })} options={['0', '90', '180', '270'].map(id => ({ id, title: id + '°' }))} /></Field>
      <div className="field"><span>Line up</span><div className="nine">{[0, 50, 100].flatMap(y => [0, 50, 100].map(x => <button key={`${x}${y}`} aria-label={`${['top', 'middle', 'bottom'][y / 50]} ${['left', 'center', 'right'][x / 50]}`} aria-pressed={(a.alignX ?? 50) === x && (a.alignY ?? 50) === y} onClick={() => adjust({ alignX: x, alignY: y })} />))}</div></div></div>
    <div className="row"><Check label="Flip left to right" on={!!a.flipH} set={flipH => adjust({ flipH })} /><Check label="Flip upside down" on={!!a.flipV} set={flipV => adjust({ flipV })} /><Check label="Crop" on={cropping} set={on => { setCropping(on); if (!on) adjust({ crop: undefined }); }} /></div>
    {cropping && <>{trim('Left', 'l')}{trim('Right', 'r')}{trim('Top', 't')}{trim('Bottom', 'b')}</>}</>;
  return <Dialog title={M.mediaName(m)} size="wide" onClose={onClose} footer={<>{undoing}<span className="grow muted">{where}</span><button className="primary" onClick={onClose}>Done</button></>}>
    <div className="split inspector"><div>
      <div className="thumb still">{bad ? <div className="fill missing">Missing: {M.mediaName(m)}</div> : video ? <Preview deck={deck!} m={m} /> : m.kind === 'audio' ? <span className="note">♪</span> : <Media m={m} live={m.kind === 'camera' || m.kind === 'ndi'} />}</div>
      {plays && <Transport deck={deck} m={m} fps={fps} long={long} adjust={adjust} />}
    </div><div>
      <Tabs value={tab} set={setTab} options={tabs} />
      {tab === 'Info' && <>
        <Field label="Name"><input value={m.name ?? ''} placeholder={M.mediaName({ ...m, name: undefined })} onChange={e => set({ name: e.target.value || undefined })} /></Field>
        <dl>{input ? <><dt>Input</dt><dd>{m.device ?? m.path}</dd></> : <><dt>File</dt><dd>{m.path}</dd></>}<dt>Type</dt><dd>{(input ? m.kind : /\.([^.]+)$/.exec(m.path)?.[1] ?? m.kind).toUpperCase()}</dd>{size && <><dt>Size</dt><dd>{size}</dd></>}{long > 0 && <><dt>Length</dt><dd>{timecode(long, fps)}</dd></>}{video && <><dt>Frame rate</dt><dd>{known ? `${Math.round(fps * 100) / 100} a second` : 'Not in the file, so times count 30 a second'}</dd></>}</dl>
        <div className="row">{!input && <button onClick={() => void call('showFile', m.path)}>Show the file</button>}{video && <button onClick={() => set({ thumbAt: deck!.time })}>Use this moment as its picture</button>}</div></>}
      {tab === 'Playback' && <>{m.kind !== 'audio' && picture}
        {video && <><hr /><div className="row"><Field label="Playback"><Pick label="Playback" value={kind} set={v => play(v, after)} options={[{ id: 'stop', title: 'Play once' }, { id: 'loop', title: 'Loop' }, { id: 'count', title: 'Loop by count' }, { id: 'time', title: 'Loop by time' }]} /></Field>
            {kind === 'count' && <Field label="Times"><Num label="Times" value={a.playCount ?? 2} min={1} max={999} set={v => adjust({ playCount: Math.round(v) })} /></Field>}{kind === 'time' && <Field label="For"><Time label="Loop for" fps={fps} value={a.playTime ?? 60} set={v => adjust({ playTime: Math.max(1 / fps, v) })} /></Field>}
            {kind !== 'loop' && <Field label="Then"><Pick label="Then" value={after} set={v => play(kind, v)} options={[{ id: 'hold', title: 'Hold the last frame' }, { id: 'black', title: 'Cut to black' }, { id: 'clear', title: 'Cut to clear' }, { id: 'fadeBlack', title: 'Fade to black' }, { id: 'fadeClear', title: 'Fade to clear' }]} /></Field>}</div>
          {kind !== 'stop' && <div className="row"><Check label="Soft loop" on={!!a.softLoop} set={on => adjust({ softLoop: on ? 2 : undefined })} />{!!a.softLoop && <><Num label="Soft loop seconds" value={a.softLoop} min={0.1} max={Math.max(0.1, (to - from) / 2)} step={0.5} set={softLoop => adjust({ softLoop })} /><span className="muted">seconds of fading into the next time round</span></>}</div>}
          <Field label="If it's played again while it's on"><Pick label="Played again" value={a.retrigger ?? 'auto'} set={retrigger => adjust({ retrigger })} options={[{ id: 'auto', title: 'Start over only if it has ended' }, { id: 'restart', title: 'Always start over' }, { id: 'keep', title: 'Never start over' }]} /></Field>
          <div className="times"><span>In</span><Time label="In" fps={fps} value={from} max={long} set={starts} /><button onClick={() => starts(here())}>{NOW}</button><span>Out</span><Time label="Out" fps={fps} value={to} max={long} set={ends} /><button title="The frame on show becomes the first one left out" onClick={() => ends(here())}>{NOW}</button>
            <span>Duration</span><Time label="Duration" fps={fps} value={Math.max(0, to - from)} max={Math.max(0, long - from)} set={v => ends(from + v)} /><span /><span>Delay</span><Time label="Delay" fps={fps} value={a.delay ?? 0} max={3600} set={v => adjust({ delay: v || undefined })} /><span /></div>
          <div className="row rate">{slide('Speed', 'speed', 1, 0.25, 4, '%', 0.01, [0.1, 8])}</div></>}
        {m.kind === 'audio' && <Check label="Loop" on={m.loop} set={loop => set({ loop, adjust: { ...now.current.adjust, playback: undefined, end: loop ? 'loop' : 'hold' } })} />}
        {(plays || input) && <>{slide('Volume', 'volume', 1, 0, 1, '%')}<Check label="Mute" on={m.muted} set={muted => set({ muted })} /></>}</>}
      {tab === 'Effects' && <>
        {M.moving(m) && <p className="muted">This video has markers with effects of their own, which are used in place of these.</p>}{effects(a, adjust)}
        <Field label="Tint"><ColorBox label="Tint" value={a.tint ?? M.rgba(1, 1, 1, 0)} set={tint => adjust({ tint })} /></Field>
        <button onClick={() => adjust({ opacity: undefined, zoom: undefined, offsetX: undefined, offsetY: undefined, brightness: undefined, contrast: undefined, saturation: undefined, hue: undefined, blur: undefined, grayscale: undefined, sepia: undefined, invert: undefined, tint: undefined })}>Put all back</button></>}
      {tab === 'Markers' && <><p className="muted">A marker can run actions as the video passes it, and can have effects of its own. Between two markers with effects, the picture moves from one to the other.</p>
        {(m.markers ?? []).map(k => { const edit = (x: Partial<M.Marker>) => set({ markers: m.markers!.map(y => (y.id === k.id ? { ...y, ...x } : y)) }); return <div key={k.id} className="marker"><div className="row"><ColorBox label="Color" alpha={false} value={k.color} set={color => edit({ color })} /><input className="grow" placeholder="Name" aria-label="Marker name" value={k.name} onChange={e => edit({ name: e.target.value })} /><Time label="Marker time" fps={fps} value={k.at} max={long || 9999} set={v => edit({ at: v })} /><button className="quiet" aria-label="Remove marker" onClick={() => set({ markers: m.markers!.filter(y => y.id !== k.id) })}>✕</button></div>
          <div className="row"><button onClick={() => edit({ at: here() })}>{NOW}</button><Check label="Effects at this moment" on={!!k.look} set={on => edit({ look: on ? Object.fromEntries(EFFECTS.map(([, key, usual]) => [key, a[key] ?? usual])) : undefined })} />
            {k.look && <Pick label="How it gets here" value={k.ease ?? 'even'} set={ease => edit({ ease })} options={[{ id: 'even', title: 'Gets here steadily' }, { id: 'smooth', title: 'Gets here smoothly' }, { id: 'jump', title: 'Jumps here' }]} />}</div>
          {k.look && <details open={(m.markers ?? []).length < 4}><summary>Its effects</summary>{effects(k.look, y => { edit({ look: { ...k.look, ...y } }); })}<button onClick={() => deck!.seek((frameAt(k.at, fps) + 0.5) / fps)}>Show this moment</button></details>}
          <ActionList show={show} actions={k.actions} set={actions => edit({ actions })} /></div>; })}
        <div className="row"><button onClick={() => pins([pin(here(), '')])}>Add a marker at the {NOW}</button>
          <button title="Adds a marker at the start with the picture off to the left, and one at the end with it off to the right" onClick={() => pins([pin(from, 'Off to the left', { offsetX: -1920 }), pin(Math.max(from, to - 1 / fps), 'Off to the right', { offsetX: 1920 })])}>Move it across the screen</button></div></>}
    </div></div>
  </Dialog>;
}
