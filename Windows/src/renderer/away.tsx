// The outputs of a room's computer, changed from the web page. What is changed is kept here until it is sent, and the
// computer takes it when nothing has been showing for a while.
import { useEffect, useState } from 'react';
import type { AppState, Place, ScreenSetup, Surface } from '../core/api.ts';
import * as M from '../core/model.ts';
import { settle } from '../core/outs.ts';
import { call } from './bridge.ts';
import { Dialog, Pick } from './kit.tsx';
import { Outputs } from './windows.tsx';

interface Draft { device: string; rev: string; surfaces: Surface[]; screens: M.ScreenConfig[] }
/** A computer writes every four minutes, even when it has nothing new to say. */
const GONE = 10 * 60_000;
const screensOf = (s: AppState, l: ScreenSetup[]): M.ScreenConfig[] => l.map(x => ({ output: { none: {} }, enabled: true, ...s.show.screens.find(y => y.id === x.id), ...x, mediaFit: x.mediaFit, stageLayoutID: x.stageLayoutID }));
const since = (at: number) => { const m = Math.round((Date.now() - at) / 60_000); return m < 1 ? 'just now' : m < 60 ? `${m} minute${m === 1 ? '' : 's'} ago` : new Date(at).toLocaleString(); };

export function OutputsAway({ s, onClose, looks, stage }: { s: AppState; onClose: () => void; looks: () => void; stage: (id?: string) => void }) {
  const places = s.web?.places ?? [], [device, setDevice] = useState(''), [draft, setDraft] = useState<Draft>(), [error, setError] = useState(''), [, draw] = useState(0);
  useEffect(() => { const t = setInterval(() => draw(n => n + 1), 30_000); return () => clearInterval(t); }, []);
  const p: Place | undefined = places.find(x => x.device === device) ?? places[0], mine = draft && draft.device === p?.device ? draft : undefined;
  const close = () => { if (!draft || confirm("Close without sending what you changed?")) onClose(); };
  if (!p) return <Dialog title="Outputs" loose onClose={onClose} footer={<button className="primary" onClick={onClose}>Done</button>}><p>No computer in this room lets its outputs be changed from here yet.</p><p className="muted">On the room's computer, open Settings, Sync, and turn on “Let the web page change this computer's outputs”. It shows up here a few seconds later.</p></Dialog>;
  // What waits for the computer is what anyone goes on from, and a change to it takes its place.
  const from = p.asked ?? p, now = mine ?? { rev: from.rev, surfaces: from.surfaces, screens: screensOf(s, from.screens) }, stale = now.rev !== p.rev;
  const put = (x: { surfaces: Surface[]; screens: M.ScreenConfig[] }) => {
    const ids = new Set(x.surfaces.flatMap(o => o.regions.map(r => r.screenID))), r = settle({ looks: [], screens: x.screens.filter(y => ids.has(y.id)).concat(now.screens.filter(y => ids.has(y.id) && !x.screens.some(z => z.id === y.id))) }, x.surfaces);
    setError(''); setDraft({ device: p.device, rev: now.rev, surfaces: r.surfaces, screens: r.screens });
  };
  const send = () => void call('placeAsk', p.device, now.rev, now.surfaces, now.screens.map(({ id, name, role, mediaFit, stageLayoutID, width, height }) => ({ id, name, role, mediaFit, stageLayoutID, width, height }))).then(() => setDraft(undefined), e => setError((e as Error).message));
  const quiet = Date.now() - p.at > GONE;
  const top = <section className="output away" aria-label="The computer">
    <div className="row">{places.length > 1 ? <Pick label="Computer" value={p.device} set={id => { if (!mine || confirm("Leave without sending what you changed?")) { setDraft(undefined); setDevice(id); } }} options={places.map(x => ({ id: x.device, title: x.name }))} /> : <b>{p.name}</b>}<span className="grow muted">{quiet ? `Not on, or not reaching the server. Last heard from ${since(p.at)}.` : 'On'}</span></div>
    {stale && <p className="error" role="alert">The outputs were changed at the computer since. {mine ? 'What you changed here no longer fits. ' : ''}<button onClick={() => { if (p.asked) void call('placeStop', p.device); setDraft(undefined); }}>Start again from how they are now</button></p>}
    {p.asked && !mine && !stale && <p role="status">Waiting for the computer to take the change {p.asked.from} sent {since(p.asked.at)}. It does when it is on and nothing has been showing for two minutes. <button onClick={() => void call('placeStop', p.device)}>Take it back</button></p>}
    {p.news && !p.asked && !mine && <p role="status" className={p.news.bad ? 'error' : 'muted'}>{p.news.text} ({since(p.news.at)})</p>}
    {error && <p className="error" role="alert">{error}</p>}</section>;
  const foot = <><button onClick={looks}>Looks and layers…</button><button onClick={close}>{mine ? 'Cancel' : 'Done'}</button><button className="primary" disabled={!mine || stale} onClick={send}>Send to the computer</button></>;
  return <Outputs key={p.device} s={{ ...s, displays: p.displays, surfaces: now.surfaces, surfaceStates: p.states, show: { ...s.show, screens: now.screens } }} onClose={close} looks={looks} stage={stage} away={{ put, top, foot }} />;
}
