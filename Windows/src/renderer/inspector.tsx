// The media inspector: how a picture or video plays and looks, and what it does as it plays.
import { useEffect, useRef, useState } from 'react';
import * as M from '../core/model.ts';
import type { Prefs } from '../core/api.ts';
import { endOf, formatTime } from '../core/live.ts';
import { ActionList } from './actions.tsx';
import { call } from './bridge.ts';
import { Check, ColorBox, Dialog, Field, Num, percent, Pick, Slider, Tabs } from './kit.tsx';
import { Media, mediaURL } from './slide.tsx';

const TABS = ['Info', 'Playback', 'Picture', 'Effects', 'Markers'] as const;
const clock = (s: number) => `${formatTime(s)}.${String(Math.floor((s % 1) * 10))}`;

export function MediaInspector({ m: given, show, set: save, onClose, where }: { m: M.MediaRef; show: M.ShowConfig; set: (m: M.MediaRef) => void; onClose: () => void; where: string }) {
  const [prefs, setPrefs] = useState<Prefs>(), [m, setM] = useState(given), [tab, setTab] = useState<(typeof TABS)[number]>('Info'), [at, setAt] = useState(0), [size, setSize] = useState(''), [playing, setPlaying] = useState(false);
  const player = useRef<HTMLVideoElement & HTMLAudioElement>(null), a = m.adjust ?? {}, plays = m.kind === 'video' || m.kind === 'audio';
  const set = (x: Partial<M.MediaRef>) => { const n = { ...m, ...x }; setM(n); save(n); }, adjust = (x: Partial<M.MediaAdjust>) => set({ adjust: { ...a, ...x } });
  const tabs = TABS.filter(t => (t !== 'Playback' || plays) && (!['Picture', 'Effects'].includes(t) || m.kind !== 'audio') && (t !== 'Markers' || m.kind === 'video'));
  const long = m.duration ?? 0, end = endOf(m), seek = (t: number) => { const v = player.current; if (v) { v.currentTime = Math.min(long, Math.max(0, t)); setAt(v.currentTime); } };
  const loaded = () => { const v = player.current!; if (v.videoWidth) setSize(`${v.videoWidth} × ${v.videoHeight}`); if (Number.isFinite(v.duration) && Math.abs((m.duration ?? 0) - v.duration) > 0.01) set({ duration: v.duration }); };
  useEffect(() => { void call('state').then(s => setPrefs(s.prefs)); }, []);
  useEffect(() => { const v = player.current; if (v) { v.playbackRate = Math.min(8, Math.max(0.1, a.speed ?? 1)); v.volume = Math.min(1, (a.volume ?? 1) * (prefs?.previewVolume ?? 1)); } }, [a.speed, a.volume, prefs?.previewVolume]);
  useEffect(() => { const v = player.current as any; void v?.setSinkId?.(prefs?.previewDevice ?? '').catch(() => {}); }, [prefs?.previewDevice]);
  useEffect(() => { if (m.kind === 'image') { const i = new Image(); i.onload = () => setSize(`${i.naturalWidth} × ${i.naturalHeight}`); i.src = mediaURL(m.path); } }, []);
  const slide = (label: string, k: keyof M.MediaAdjust, usual: number, min: number, max: number, shown?: (v: number) => string, step?: number) => <Slider label={label} value={(a[k] as number | undefined) ?? usual} set={v => adjust({ [k]: v })} min={min} max={max} step={step} reset={usual} show={shown} />;
  return <Dialog title={M.mediaName(m)} size="wide" onClose={onClose} footer={<><span className="grow muted">{where}</span><button className="primary" onClick={onClose}>Done</button></>}>
    <div className="split inspector"><div>
      <div className="thumb still">{m.kind === 'video' ? <div className="fill"><Media key={JSON.stringify([m.adjust, m.thumbAt])} m={{ ...m, thumbAt: at }} live={false} /></div> : m.kind === 'audio' ? <span className="note">♪</span> : <Media m={m} live={false} />}</div>
      {plays && <><video ref={player} src={mediaURL(m.path)} className={m.kind === 'video' ? 'player' : 'hidden'} onLoadedMetadata={loaded} onTimeUpdate={e => { const t = e.currentTarget.currentTime; setAt(t); if (a.outPoint && t >= a.outPoint) e.currentTarget.pause(); }} onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} />
        <div className="track"><input type="range" aria-label="Position" min={0} max={long || 1} step={0.01} value={at} onChange={e => seek(Number(e.target.value))} />{m.markers?.map(k => <button key={k.id} className="pin" title={k.name || clock(k.at)} style={{ left: `${(k.at / (long || 1)) * 100}%`, background: M.css(k.color) }} onClick={() => seek(k.at)} />)}</div>
        <div className="row"><span>{clock(at)}</span><span className="grow" /><button title="Back a frame" onClick={() => seek(at - 1 / 30)}>‹</button><button onClick={() => { const v = player.current!; if (playing) v.pause(); else { if (at >= (a.outPoint ?? long) - 0.05) seek(a.inPoint ?? 0); void v.play(); } }}>{playing ? 'Pause' : 'Play'}</button><button title="On a frame" onClick={() => seek(at + 1 / 30)}>›</button><span className="grow" /><span>{clock(long)}</span></div></>}
    </div><div>
      <Tabs value={tab} set={setTab} options={tabs} />
      {tab === 'Info' && <>
        <Field label="Name"><input value={m.name ?? ''} placeholder={M.mediaName({ ...m, name: undefined })} onChange={e => set({ name: e.target.value || undefined })} /></Field>
        <dl><dt>File</dt><dd>{m.path}</dd><dt>Type</dt><dd>{(/\.([^.]+)$/.exec(m.path)?.[1] ?? m.kind).toUpperCase()}</dd>{size && <><dt>Size</dt><dd>{size}</dd></>}{long > 0 && <><dt>Length</dt><dd>{clock(long)}</dd></>}</dl>
        <div className="row"><button onClick={() => void call('showFile', m.path)}>Show the file</button>{m.kind === 'video' && <button onClick={() => set({ thumbAt: at })}>Use this moment as its picture</button>}</div></>}
      {tab === 'Playback' && <>
        <Field label="At the end"><Pick label="At the end" value={end} set={e => set({ loop: e === 'loop', adjust: { ...a, end: e } })} options={[{ id: 'loop', title: 'Loop' }, { id: 'hold', title: 'Stop on the last frame' }, { id: 'clear', title: 'Clear itself' }]} /></Field>
        {m.kind === 'video' && <Field label="If it's played again while it's on"><Pick label="Played again" value={a.retrigger ?? 'keep'} set={retrigger => adjust({ retrigger })} options={[{ id: 'keep', title: 'Keep playing' }, { id: 'restart', title: 'Start over' }]} /></Field>}
        <div className="row end"><Field label="Starts at (seconds)"><Num label="Starts at" value={a.inPoint ?? 0} max={long || 9999} step={0.1} set={inPoint => adjust({ inPoint })} /></Field><button onClick={() => adjust({ inPoint: at })}>Here</button>
          <Field label="Ends at"><Num label="Ends at" value={a.outPoint ?? long} max={long || 9999} step={0.1} set={v => adjust({ outPoint: v > (a.inPoint ?? 0) && v < long ? v : undefined })} /></Field><button onClick={() => { if (at > (a.inPoint ?? 0)) adjust({ outPoint: at }); }}>Here</button></div>
        {slide('Speed', 'speed', 1, 0.25, 4, percent, 0.05)}{slide('Volume', 'volume', 1, 0, 1, percent)}
        <Check label="Mute" on={m.muted} set={muted => set({ muted })} /></>}
      {tab === 'Picture' && <>
        <div className="row"><Field label="Fit"><Pick label="Fit" value={a.scaling ?? 'fill'} set={scaling => adjust({ scaling })} options={[{ id: 'fill', title: 'Fill the screen' }, { id: 'fit', title: 'Show all of it' }, { id: 'stretch', title: 'Stretch' }]} /></Field>
          <Field label="Turn"><Pick label="Turn" value={String(a.rotation ?? 0)} set={v => adjust({ rotation: Number(v) as 0 })} options={['0', '90', '180', '270'].map(id => ({ id, title: id + '°' }))} /></Field></div>
        <div className="field"><span>Keep this part in view</span><div className="nine">{[0, 50, 100].flatMap(y => [0, 50, 100].map(x => <button key={`${x}${y}`} aria-label={`${['top', 'middle', 'bottom'][y / 50]} ${['left', 'center', 'right'][x / 50]}`} aria-pressed={(a.alignX ?? 50) === x && (a.alignY ?? 50) === y} onClick={() => adjust({ alignX: x, alignY: y })} />))}</div></div>
        <Check label="Flip left to right" on={!!a.flipH} set={flipH => adjust({ flipH })} /><Check label="Flip upside down" on={!!a.flipV} set={flipV => adjust({ flipV })} />
        {slide('Zoom', 'zoom', 1, 0.25, 4, percent)}{slide('Move across', 'offsetX', 0, -1920, 1920, undefined, 1)}{slide('Move up or down', 'offsetY', 0, -1080, 1080, undefined, 1)}{slide('Opacity', 'opacity', 1, 0, 1, percent)}</>}
      {tab === 'Effects' && <>
        {slide('Brightness', 'brightness', 0, -1, 1, percent)}{slide('Contrast', 'contrast', 1, 0, 2, percent)}{slide('Saturation', 'saturation', 1, 0, 3, percent)}{slide('Hue', 'hue', 0, -180, 180, v => `${v}°`, 1)}{slide('Blur', 'blur', 0, 0, 60, undefined, 1)}
        {slide('Gray', 'grayscale', 0, 0, 1, percent)}{slide('Sepia', 'sepia', 0, 0, 1, percent)}{slide('Invert', 'invert', 0, 0, 1, percent)}
        <Field label="Tint"><ColorBox label="Tint" value={a.tint ?? M.rgba(1, 1, 1, 0)} set={tint => adjust({ tint })} /></Field>
        <button onClick={() => adjust({ brightness: undefined, contrast: undefined, saturation: undefined, hue: undefined, blur: undefined, grayscale: undefined, sepia: undefined, invert: undefined, tint: undefined })}>Put all back</button></>}
      {tab === 'Markers' && <><p className="muted">A marker does something as the video passes it.</p>
        {(m.markers ?? []).map(k => { const edit = (x: Partial<M.Marker>) => set({ markers: m.markers!.map(y => (y.id === k.id ? { ...y, ...x } : y)) }); return <div key={k.id} className="marker"><div className="row"><ColorBox label="Color" alpha={false} value={k.color} set={color => edit({ color })} /><input className="grow" placeholder="Name" aria-label="Marker name" value={k.name} onChange={e => edit({ name: e.target.value })} /><Num label="Seconds" value={k.at} max={long || 9999} step={0.1} set={v => edit({ at: v })} /><button onClick={() => edit({ at })}>Here</button><button className="quiet" aria-label="Remove marker" onClick={() => set({ markers: m.markers!.filter(y => y.id !== k.id) })}>✕</button></div>
          <ActionList show={show} actions={k.actions} set={actions => edit({ actions })} /></div>; })}
        <button onClick={() => set({ markers: [...(m.markers ?? []), { id: M.uuid(), at, name: '', color: M.hex('#F2B84B')!, actions: [] }].sort((x, y) => x.at - y.at) })}>Add a marker here</button></>}
    </div></div>
  </Dialog>;
}
