// The right side of the operator window: what is live, what clears it, and the tools for the service.
import { useEffect, useMemo, useRef, useState } from 'react';
import * as M from '../core/model.ts';
import { formatTime, messageFields, renderMessage, timerValue } from '../core/live.ts';
import { screenView } from '../core/view.ts';
import type { AppState } from '../core/api.ts';
import { bridge, call } from './bridge.ts';
import { Media } from './slide.tsx';
import { Screen } from './screen.tsx';
import { useNow } from './words.tsx';
import { Field, Num, perform, Pick } from './kit.tsx';

export function Monitor({ s }: { s: AppState }) {
  const [id, setID] = useState(s.show.screens[0].id), c = s.show.screens.find(x => x.id === id) ?? s.show.screens[0];
  const v = useMemo(() => screenView(s, s.live, c.id), [s.show, s.presentations, s.live, c.id]), on = s.outputs.find(o => o.screenID === c.id);
  return <section className="monitor"><div className="monitor-tabs" role="tablist">{s.show.screens.map(x => <button key={x.id} role="tab" aria-selected={x.id === c.id} onClick={() => setID(x.id)}>
    <i className={s.outputs.find(o => o.screenID === x.id)?.open ? 'dot on' : 'dot'} />{x.name}</button>)}</div>
    <div className="monitor-picture" data-testid="monitor">{v && <Screen key={c.id} v={v} audible={!s.audibleScreen} />}</div>
    {on?.note && <p className="error">{on.note}</p>}</section>;
}

export function Clears({ s }: { s: AppState }) {
  const l = s.live, on: Record<M.Layer, boolean> = { media: !!l.media, slide: !!l.slide, announcements: !!l.announcement, props: l.props.length > 0, messages: !!l.message };
  return <section className="clears"><button className="clear-all" onClick={() => perform({ clearAll: {} })}>Clear all <kbd>F1</kbd></button>
    {M.LAYERS.map((x, i) => <button key={x.id} className={on[x.id] ? 'lit' : ''} disabled={!on[x.id]} onClick={() => perform({ clear: { _0: x.id } })}>{x.title} <kbd>F{6 - i}</kbd></button>)}
    <button disabled={!s.show.logo} className={l.logo ? 'lit' : ''} title={s.show.logo ? undefined : 'Right-click a picture in Media to make it the logo'} onClick={() => perform({ clearToLogo: {} })}>Logo</button></section>;
}
export function Looks({ s }: { s: AppState }) {
  return <section><h3>Look</h3><div className="chips">{s.show.looks.map(l => <button key={l.id} aria-pressed={l.id === s.show.lookID} onClick={() => perform({ setLook: { _0: l.id } })}>{l.name}</button>)}</div></section>;
}

const TABS = ['Media', 'Macros', 'Timers', 'Messages', 'Overlays'] as const;
export function Tools({ s, menu, toast }: { s: AppState; menu: (e: React.MouseEvent, items: { title: string; run: () => void; danger?: boolean }[]) => void; toast: (t: string) => void }) {
  const [tab, setTab] = useState<(typeof TABS)[number]>('Media');
  return <section className="tools"><div className="tabs" role="tablist">{TABS.map(t => <button key={t} role="tab" aria-selected={t === tab} onClick={() => setTab(t)}>{t}</button>)}</div>
    <div className="tab-body">{tab === 'Media' ? <MediaBin s={s} menu={menu} toast={toast} /> : tab === 'Macros' ? <Macros s={s} /> : tab === 'Timers' ? <Timers s={s} menu={menu} /> : tab === 'Messages' ? <Messages s={s} /> : <Overlays s={s} />}</div></section>;
}

function MediaBin({ s, menu, toast }: { s: AppState; menu: Parameters<typeof Tools>[0]['menu']; toast: (t: string) => void }) {
  const items = s.show.media, paused = !!s.live.mediaPausedAt || s.live.audioPaused, set = (media: M.MediaRef[]) => void call('editShow', { media });
  const change = (m: M.MediaRef, x: Partial<M.MediaRef>) => set(items.map(y => (y.id === m.id ? { ...y, ...x } : y)));
  return <><div className="row bar"><button onClick={() => void call('addMedia').catch(e => toast(String(e)))}>Add…</button><span className="grow" />
    {(s.live.media?.kind === 'video' || s.live.audio) && <button onClick={() => perform(paused ? { resumeMedia: {} } : { pauseMedia: {} })}>{paused ? 'Resume' : 'Pause'}</button>}
    {s.live.audio && <button onClick={() => perform({ stopAudio: {} })}>Stop music</button>}</div>
    {!items.length && <p className="muted">Drop pictures, video or music here. They're copied into the library, so they're there on every computer that opens it.</p>}
    <div className="media-grid">{items.map(m => { const on = M.showsSame(m, m.kind === 'audio' ? s.live.audio : s.live.media); return <button key={m.id} className={`media-item ${on ? 'live' : ''}`} onClick={() => perform({ playMedia: { _0: m } })} title={m.path} onContextMenu={e => menu(e, [
      ...(m.kind === 'video' || m.kind === 'audio' ? [{ title: m.loop ? 'Play once' : 'Loop', run: () => change(m, { loop: !m.loop }) }] : []),
      ...(m.kind === 'video' ? [{ title: m.muted ? 'Play its sound' : 'Mute its sound', run: () => change(m, { muted: !m.muted }) }] : []),
      ...(m.kind === 'image' ? [{ title: 'Use as the logo', run: () => void call('editShow', { logo: m }) }] : []),
      { title: 'Take out of the list', danger: true, run: () => set(items.filter(x => x.id !== m.id)) }])}>
      <span className="media-thumb">{m.kind === 'audio' ? <span className="note">♪</span> : <Media m={m} live={false} />}</span><span className="media-name">{M.mediaName(m)}</span></button>; })}</div></>;
}

function Macros({ s }: { s: AppState }) {
  return <>{!s.show.macros.length && <p className="muted">No macros in this library.</p>}<div className="macro-grid">{s.show.macros.map(m => <button key={m.id} aria-pressed={s.live.momentID === m.id} style={{ borderLeftColor: M.css(m.color) }} onClick={() => perform({ macro: { _0: m.id } })}>{m.name}</button>)}</div></>;
}

function Timers({ s, menu }: { s: AppState; menu: Parameters<typeof Tools>[0]['menu'] }) {
  const now = useNow(true), set = (timers: M.TimerDef[]) => void call('editShow', { timers });
  const change = (t: M.TimerDef, x: Partial<M.TimerDef>) => set(s.show.timers.map(y => (y.id === t.id ? { ...y, ...x } : y)));
  return <>{s.show.timers.map(t => { const run = s.live.timers[t.id], v = timerValue(t, run, now, s.show.serviceTimes), at = new Date(t.target); return <div key={t.id} className="timer" onContextMenu={e => menu(e, [{ title: 'Delete timer', danger: true, run: () => set(s.show.timers.filter(x => x.id !== t.id)) }])}>
    <div className="row"><input className="grow plain" aria-label="Timer name" key={t.name} defaultValue={t.name} onBlur={e => { if (e.target.value.trim() && e.target.value !== t.name) change(t, { name: e.target.value.trim() }); }} /><strong className={v < 0 ? 'over' : ''}>{formatTime(v)}</strong></div>
    <div className="row"><Pick label="Kind" value={t.kind} set={kind => change(t, { kind })} options={[{ id: 'countdown', title: 'Count down' }, { id: 'countdownToTime', title: 'To a time' }, { id: 'elapsed', title: 'Count up' }, ...(s.show.serviceTimes.length ? [{ id: 'toNextService' as const, title: 'To next service' }] : [])]} />
      {t.kind === 'countdown' && <><Num label="Minutes" value={t.duration / 60} step={1} max={600} set={m => change(t, { duration: Math.round(m * 60) })} /><span className="muted">min</span></>}
      {t.kind === 'countdownToTime' && <input type="time" aria-label="Time" value={`${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`} onChange={e => { const [h, m] = e.target.value.split(':').map(Number); if (Number.isFinite(h)) { const d = new Date(); d.setHours(h, m, 0, 0); change(t, { target: M.isoDate(d) }); } }} />}
      <span className="grow" /><button onClick={() => perform({ [run?.running ? 'stopTimer' : 'startTimer']: { _0: t.id } })}>{run?.running ? 'Stop' : 'Start'}</button><button onClick={() => perform({ resetTimer: { _0: t.id } })}>Reset</button></div></div>; })}
    <button onClick={() => set([...s.show.timers, { id: M.uuid(), name: 'New timer', kind: 'countdown', duration: 300, target: M.isoDate(), allowsOverrun: true, cues: [] }])}>Add a timer</button></>;
}

function Messages({ s }: { s: AppState }) {
  const [id, setID] = useState(s.show.messages[0]?.id ?? ''), def = s.show.messages.find(m => m.id === id) ?? s.show.messages[0], [values, setValues] = useState<Record<string, string>>({}), [stage, setStage] = useState('');
  const fields = def ? messageFields(def.template) : [], full = Object.fromEntries(fields.map(f => [f.name, values[f.name] ?? f.start]));
  return <>{def && <><Field label="On the screens"><Pick label="Message" value={def.id} set={v => { setID(v); setValues({}); }} options={s.show.messages.map(m => ({ id: m.id, title: m.name }))} /></Field>
    {fields.map(f => <Field key={def.id + f.name} label={f.name}><input value={full[f.name]} onChange={e => setValues({ ...values, [f.name]: e.target.value })} /></Field>)}
    <p className="muted">{renderMessage(def.template, full)}</p>
    <div className="row"><button className="primary" onClick={() => perform({ showMessage: { _0: def.id, _1: full } })}>Show</button><button disabled={!s.live.message} onClick={() => perform({ hideMessage: {} })}>Hide</button></div></>}
    <hr /><Field label="To the stage only"><textarea rows={2} value={stage} onChange={e => setStage(e.target.value)} /></Field>
    <div className="row"><button disabled={!stage.trim()} onClick={() => perform({ stageMessage: { _0: stage.trim() } })}>Send to stage</button><button disabled={!s.live.stageMessage} onClick={() => perform({ hideStageMessage: {} })}>Hide</button></div></>;
}

function Overlays({ s }: { s: AppState }) {
  return <>{!s.show.props.length && <p className="muted">No overlays in this library.</p>}<div className="macro-grid">{s.show.props.map(p => <button key={p.id} aria-pressed={s.live.props.includes(p.id)} onClick={() => perform({ toggleProp: { _0: p.id } })}>{p.name}</button>)}</div></>;
}

/** Plays music, which has no picture on any screen. It fades out rather than stopping dead. */
export function Music({ m, paused }: { m?: M.MediaRef; paused: boolean }) {
  const box = useRef<HTMLDivElement>(null), now = useRef<HTMLAudioElement>(null), key = m && m.id + m.path;
  useEffect(() => {
    if (!m) return;
    const a = new Audio(`media://file/${encodeURIComponent(m.path)}`), full = Math.min(1, m.adjust?.volume ?? 1);
    a.loop = m.loop; a.volume = full; now.current = a; box.current!.append(a);
    a.onended = () => bridge.ended('audio', m.id);
    a.onerror = () => bridge.ended('audio', m.id);
    void a.play().catch(() => {});
    return () => {
      now.current = null; a.onended = a.onerror = null;
      const t = setInterval(() => { a.volume = Math.max(0, a.volume - full / 20); if (a.volume <= 0 || a.paused) { clearInterval(t); a.pause(); a.remove(); } }, 60);
    };
  }, [key]);
  useEffect(() => { const a = now.current; if (a) { if (paused) a.pause(); else void a.play().catch(() => {}); } }, [paused]);
  return <div ref={box} hidden />;
}
