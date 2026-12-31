// What is playing, under the preview: a bar for the video, one for the music, and how long until the next slide.
import { useEffect, useRef, useState } from 'react';
import * as M from '../core/model.ts';
import { countedVideo } from '../core/view.ts';
import type { AppState } from '../core/api.ts';
import { courseOf, where } from '../core/playing.ts';
import { frameAt, timecode } from '../core/timecode.ts';
import type { Turn } from '../core/live.ts';
import { call, mediaURL } from './bridge.ts';
import { perform } from './kit.tsx';
import { useNow } from './words.tsx';

/** The music that is on; the bar reads and moves it. */
export const music: { el?: HTMLAudioElement } = {};

const rates = new Map<string, number>(), lengths = new Map<string, number>();
function useFacts(m?: M.MediaRef) {
  const [, redraw] = useState(0);
  useEffect(() => {
    if (!m || m.kind !== 'video') return;
    let on = true;
    if (!rates.has(m.path)) void call('frameRate', m.path).then(n => { rates.set(m.path, n || 30); if (on) redraw(x => x + 1); });
    if (m.duration || lengths.has(m.path)) return () => { on = false; };
    const v = document.createElement('video'); v.preload = 'metadata'; v.src = mediaURL(m.path);
    v.onloadedmetadata = () => { lengths.set(m.path, v.duration); v.removeAttribute('src'); v.load(); if (on) redraw(x => x + 1); };
    return () => { on = false; };
  }, [m?.path]);
  const long = m?.duration ?? lengths.get(m?.path ?? '') ?? 0;
  // A slide that goes on after its video needs to know when that is.
  useEffect(() => { if (m && long) void call('mediaLength', m.path, long); }, [m?.path, long]);
  return { fps: rates.get(m?.path ?? '') ?? 30, long };
}

function Bar({ name, at, from = 0, to, fps, paused, seek, pause, stop, kind }: { name: string; at: number; from?: number; to: number; fps: number; paused: boolean; seek: (t: number) => void; pause: () => void; stop: () => void; kind: string }) {
  const [held, hold] = useState<number>(), sent = useRef(0), t = held ?? at, go = (v: number) => seek(Math.max(from, Math.min(v, to - 0.5 / fps)));
  return <div className="playing" role="group" aria-label={kind}><div className="row"><span className="grow name" title={name}>{kind === 'Music' ? '♪' : '▶'} {name}</span><small className="time">{timecode(t, fps)} / −{timecode(Math.max(0, to - t < 1.2 / fps ? 0 : to - t), fps)}</small></div>
    <div className="row"><button title="Back to the start" onClick={() => go(from)}>⇤</button><button title="Back 15 seconds" onClick={() => go(at - 15)}>−15</button><button className="primary" onClick={pause}>{paused ? 'Play' : 'Pause'}</button><button title="On 15 seconds" onClick={() => go(at + 15)}>+15</button>
      <input className="grow" type="range" aria-label={`${kind} position`} min={from} max={to || 1} step="any" disabled={!to} value={Math.min(t, to || 1)} onChange={e => { const v = Number(e.target.value); hold(v); if (Date.now() - sent.current > 120) { sent.current = Date.now(); go(v); } }} onPointerUp={e => { go(Number(e.currentTarget.value)); hold(undefined); }} onKeyUp={e => { go(Number(e.currentTarget.value)); hold(undefined); }} onBlur={() => hold(undefined)} />
      <button title="Stop it" aria-label={`Stop ${kind.toLowerCase()}`} onClick={stop}>■</button></div></div>;
}

/** Seconds left before a slide moves on. */
export function useTurn(t?: Turn) { const now = useNow(!!t, 100); return t ? { left: Math.max(0, t.from / 1000 + t.seconds - now / 1000), part: Math.min(1, Math.max(0, (now - t.from) / 1000 / t.seconds)) } : undefined; }
export function TurnBar({ t, label }: { t: Turn; label?: string }) {
  const x = useTurn(t)!;
  return <span className="turn" data-testid="turn" title="Time until the next slide"><i style={{ width: `${x.part * 100}%` }} /><b>{label}{Math.ceil(x.left)}s</b></span>;
}

export function Playing({ s }: { s: AppState }) {
  const l = s.live, video = l.media?.kind === 'video' ? l.media : undefined, now = useNow(!!video || !!l.audio, 80), { fps, long } = useFacts(video), a = music.el;
  const c = video && long ? courseOf(video, long) : undefined, w = video && long ? where(video, ((l.mediaPausedAt ?? now) - l.mediaStartedAt) / 1000, long) : undefined;
  // A video on another layer has no bar here, but a stage countdown still needs its length.
  useFacts(video ? undefined : countedVideo(s.show, l)?.ref);
  return <>{l.slideTurn && <TurnBar t={l.slideTurn} label="Next slide in " />}{l.announceTurn && <TurnBar t={l.announceTurn} label="Next announcement in " />}
    {video && <Bar kind="Video" name={M.mediaName(video)} fps={fps} from={c?.from} to={c?.to ?? 0} at={w ? (w.done ? c!.to : frameAt(w.at, fps) / fps) : 0} paused={!!l.mediaPausedAt} seek={seek => void call('playback', { seek })} pause={() => void call('playback', { paused: !l.mediaPausedAt })} stop={() => perform({ clear: { _0: M.mainMediaLayer(s.show) } })} />}
    {l.audio && a && <Bar kind="Music" name={M.mediaName(l.audio)} fps={30} to={Number.isFinite(a.duration) ? a.duration : 0} at={a.currentTime} paused={l.audioPaused} seek={t => { a.currentTime = t; }} pause={() => void call('pauseAudio', !l.audioPaused)} stop={() => perform({ stopAudio: {} })} />}</>;
}
