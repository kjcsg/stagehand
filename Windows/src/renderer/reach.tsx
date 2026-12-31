// Settings for what reaches in from outside and what this app reaches: the remote, other programs, MIDI and the lights.
import { useEffect, useState } from 'react';
import * as M from '../core/model.ts';
import type { AppState, Control } from '../core/api.ts';
import { mappingsOf, triggerName, type Mapping, type Trigger } from '../core/commands.ts';
import { call } from './bridge.ts';
import { ActionFields, actionMenu, describe } from './actions.tsx';
import { Card, Row, Secret, Switch } from './card.tsx';
import { cameras } from './feeds.tsx';
import { Check, editShow, Field, MenuButton, message, Name, Num } from './kit.tsx';
import { useMidiPorts } from './midi.ts';
import { Media } from './slide.tsx';

type P = { s: AppState };
const PORTS = { http: 57133, tcp: 57130, udp: 57131, osc: 57132, ross: 7788 };
const useControl = (s: AppState) => { const c = s.prefs.control ?? {}; return [c, (x: Partial<Control>) => void call('setPrefs', { control: { ...c, ...x } })] as const; };

export function Network({ s }: P) {
  const [c, set] = useControl(s), n = s.control, port = c.http?.port ?? PORTS.http, password = s.keys.includes('remote'), at = n.addresses.map(a => `http://${a}:${port}`);
  const way = (k: 'tcp' | 'udp' | 'osc' | 'ross', title: string, note: string) => <div className="way"><Switch title={title} note={(c[k]?.on && n.notes[k]) || note} on={!!c[k]?.on} set={on => set({ [k]: { ...c[k], on } })} />{c[k]?.on && <Field label="Port"><Num label={`${title} port`} value={c[k]?.port ?? PORTS[k]} min={1024} max={65535} set={port => set({ [k]: { on: true, port } })} /></Field>}</div>;
  return <><Card title="Remote for phones and tablets"><Switch title="Turn on the remote" note={(c.http?.on && n.notes.http) || 'Run slides, services, looks, macros and timers from a web browser on the same network.'} on={!!c.http?.on} set={on => set({ http: { ...c.http, on } })} />
    <Secret s={s} id="remote" title="Password" note={password ? 'Phones ask for it once.' : 'Until there is one, only this computer can open the remote.'} />
    {c.http?.on && <><Row title={password ? 'Open one of these on the phone' : 'Address'} note={password ? <span className="pickable">{at.join('   ') || 'This computer has no network address.'}</span> : `http://localhost:${port}`} />{password && at[0] && <Row title="Words and timers for a tablet on stage" note={<span className="pickable">{at[0]}/stage</span>} />}<Field label="Port"><Num label="Remote port" value={port} min={1024} max={65535} set={port => set({ http: { on: true, port } })} /></Field></>}</Card>
    <Card title="Other programs"><p className="muted">For Companion, Stream Deck, lighting desks and scripts. These have no password.</p>{way('tcp', 'Text over TCP', 'One command on a line, like: next, look Worship, macro Walk in.')}{way('udp', 'Text over UDP', 'The same commands.')}{way('osc', 'OSC', 'Such as /next, /slide 3 or /look/Worship.')}{way('ross', 'RossTalk', 'GPI and CC from a switcher, set up under Devices, Controls.')}
      <Switch title="Let other computers use these" note="Off, only programs on this computer can. Turn it on only on a network you trust." on={!!c.others} set={others => set({ others })} />
      {c.others && <Row title="Only these addresses" note="Separate them with commas. Empty lets any computer on the network in."><input aria-label="Allowed addresses" defaultValue={(c.hosts ?? []).join(', ')} onBlur={e => set({ hosts: e.target.value.split(/[\s,;]+/).filter(Boolean) })} /></Row>}</Card>
    <Recent s={s} /><details><summary>Every command</summary><pre className="commands">{COMMANDS}</pre></details></>;
}
const COMMANDS = `next | previous | next item | previous item | go to <group>
slide <number> | item <number> [slide <number>] | group <name>
presentation <name> [<number>] | playlist <name> item <number> [slide <number>]
bible <reference>
clear [all | slide | media | music | overlays | messages | announcements | stage | a layer's name] | logo
look <name> | macro <name> | overlay <name> [on | off]
message <name> [field=words;field=words] | hide message
stage <words> | hide stage | stage layout <name> [on <output>]
timer start | stop | reset | restart <name>
media <name> | pause | play | music <list name> | music next | music stop`;

function Recent({ s }: P) {
  const l = [...s.control.recent].reverse().slice(0, 12);
  return <Card title="What has come in">{!l.length && <p className="muted">Nothing yet.</p>}{l.map((r, i) => <div key={i} className="row came"><small className="muted">{new Date(r.at).toLocaleTimeString()}</small><small className="muted">{r.source}</small><span className="grow">{r.text}</span><span className={r.ok ? 'muted' : 'error'}>{r.ok ? 'done' : 'not known'}</span></div>)}</Card>;
}

export function Devices({ s }: P) {
  const [c, set] = useControl(s), midi = c.midi, ports = useMidiPorts(), onyx = c.onyx ?? { host: '', port: 2323 }, [lists, setLists] = useState<{ n: number; name: string }[]>(), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const look = () => { setBusy(true); setError(''); void call('onyxLists').then(r => { setLists(r.lists); if (!r.lists.length) setError(`Onyx answered, but not with a list this app could read: ${r.reply.trim().slice(0, 300) || 'nothing'}`); }, e => { setLists(undefined); setError(message(e)); }).finally(() => setBusy(false)); };
  return <><Card title="MIDI"><Switch title="Use MIDI" note={ports.trouble || 'For foot pedals, pad controllers, Ableton and lighting desks.'} on={!!midi?.on} set={on => set({ midi: { ...midi, on } })} />
    {midi?.on && <>{ports.inputs.map(n => <Switch key={n} title={n} note="Listen to it" on={!midi.skip?.includes(n)} set={on => set({ midi: { on: true, skip: on ? midi.skip?.filter(x => x !== n) : [...(midi.skip ?? []), n] } })} />)}{!ports.inputs.length && <p className="muted">No MIDI input is connected.</p>}<Row title="Can send to" note={ports.outputs.join(', ') || 'No MIDI output is connected.'} /></>}</Card>
    <Controls s={s} />
    <Card title="Obsidian Onyx"><p className="muted">Slides and macros can start and release cuelists. In Onyx Manager, turn on Telnet in the settings and note its port.</p>
      <Row title="Lighting computer" note="Its address on the network, like 192.168.1.50"><input aria-label="Onyx address" placeholder="192.168.1.50" defaultValue={onyx.host} key={onyx.host} onBlur={e => set({ onyx: { ...onyx, host: e.target.value.trim() } })} /><Num label="Onyx port" value={onyx.port} min={1} max={65535} set={port => set({ onyx: { ...onyx, port } })} /></Row>
      <Row title="Test the connection" note={lists ? `${lists.length} cuelists` : 'Asks Onyx for its cuelists.'}><button disabled={!onyx.host || busy} onClick={look}>{busy ? 'Asking…' : 'Ask Onyx'}</button></Row>{error && <p className="error">{error}</p>}{!!lists?.length && <div className="files">{lists.map(l => <div key={l.n}>{l.n}  {l.name}</div>)}</div>}</Card></>;
}

/** Cameras, capture cards and NDI sources, each shown as it is now, to put in the media list. */
export function Inputs({ s, say }: P & { say: (t: string) => void }) {
  const [cams, setCams] = useState<{ id: string; name: string }[]>(), [ndi, setNdi] = useState<string[]>(), [error, setError] = useState(''), [busy, setBusy] = useState(false), media = s.show.media, have = (path: string) => media.find(m => m.path === path);
  useEffect(() => { const f = () => void cameras().then(setCams, e => setError(message(e))); f(); navigator.mediaDevices.addEventListener('devicechange', f); return () => navigator.mediaDevices.removeEventListener('devicechange', f); }, []);
  const look = () => { setBusy(true); setError(''); void call('ndiSources').then(setNdi, e => setError(message(e))).finally(() => setBusy(false)); };
  const item = (path: string, kind: 'camera' | 'ndi', name: string) => { const m: M.MediaRef = have(path) ?? { id: path, path, kind, name, device: name, loop: true, muted: true }, set = (x: Partial<M.MediaRef>) => editShow({ media: media.map(y => (y.path === path ? { ...y, ...x } : y)) });
    return <div key={path} className="input-row"><div className="thumb still"><Media m={m} live /></div><div className="grow">{have(path) ? <><Name label="Name" value={M.mediaName(m)} set={n => set({ name: n })} /><Check label="Use its sound" on={!m.muted} set={on => set({ muted: !on })} /><small className="muted">In Media. Click it there to put it live, or drag it onto a slide.</small></> : <><div>{name}</div><button onClick={() => { editShow({ media: [...media, { ...m, id: M.uuid() }] }); say(`${name} is in Media now.`); }}>Add to Media</button></>}</div></div>; };
  return <>{error && <p className="error" role="alert">{error}</p>}<Card title="Cameras and capture cards">{cams?.map(c => item('camera:' + c.id, 'camera', c.name))}{cams && !cams.length && <p className="muted">None is connected.</p>}</Card>
    <Card title="NDI"><Row title="NDI sources on the network" note="Cameras, ProPresenter, OBS and others that send NDI."><button disabled={busy} onClick={look}>{busy ? 'Looking…' : ndi ? 'Look again' : 'Look'}</button></Row>{[...new Set([...(ndi ?? []), ...media.filter(m => m.kind === 'ndi').map(m => m.path.slice(4))])].map(n => item('ndi:' + n, 'ndi', n))}{ndi && !ndi.length && <p className="muted">None found. They have to be on the same network as this computer.</p>}</Card></>;
}

/** What a key, pedal, note or message from outside does. */
function Controls({ s }: P) {
  const list = mappingsOf(s.show), save = (l: Mapping[]) => editShow({ mappings: l }), change = (id: string, x: Partial<Mapping>) => save(list.map(m => (m.id === id ? { ...m, ...x } : m))), [teach, setTeach] = useState<string>();
  useEffect(() => { void call('learn', !!teach); return () => { if (teach) void call('learn', false); }; }, [teach]);
  useEffect(() => { if (teach && s.heard) { const t = s.heard.trigger; change(teach, { trigger: t.midiCC ? { midiCC: { channel: t.midiCC.channel, cc: t.midiCC.cc } } : t }); setTeach(undefined); } }, [s.heard?.at]);
  const typed = (m: Mapping) => (m.trigger.text ? 'text' : m.trigger.osc ? 'osc' : '');
  return <Card title="Controls"><p className="muted">What a pedal, a pad, or a message from another program does.</p>
    {list.map(m => <div key={m.id} className="control"><div className="row"><input type="checkbox" aria-label="On" checked={m.enabled} onChange={e => change(m.id, { enabled: e.target.checked })} />
      {typed(m) ? <><span className="muted">{typed(m) === 'osc' ? 'OSC' : 'Words'}</span><input className="grow" aria-label={typed(m) === 'osc' ? 'OSC address' : 'Words'} defaultValue={m.trigger[typed(m)]._0} onBlur={e => change(m.id, { trigger: { [typed(m)]: { _0: e.target.value.trim() } } as Trigger })} /></> : <span className="grow">{m.trigger.none ? 'Not set yet' : triggerName(m.trigger)}</span>}
      <button aria-pressed={teach === m.id} onClick={() => setTeach(teach === m.id ? undefined : m.id)}>{teach === m.id ? 'Press it now…' : 'Teach'}</button><button className="quiet" aria-label="Delete control" onClick={() => save(list.filter(x => x.id !== m.id))}>✕</button></div>
      <div className="row"><span className="muted">does</span><MenuButton className="grow" label={Object.keys(m.action).length ? describe(m.action, s.show) : 'Choose what it does ▾'} items={() => [{ title: 'Next slide', run: () => change(m.id, { action: { next: {} } }) }, { title: 'Previous slide', run: () => change(m.id, { action: { previous: {} } }) }, { title: 'Next item', run: () => change(m.id, { action: { nextItem: {} } }) }, { title: 'Previous item', run: () => change(m.id, { action: { previousItem: {} } }) }, ...actionMenu(s.show, action => change(m.id, { action })).filter(x => x.title !== 'Wait')]} /></div><ActionFields a={m.action} show={s.show} set={action => change(m.id, { action })} /></div>)}
    <MenuButton label="Add a control ▾" items={() => { const add = (trigger: Trigger, learn = false) => { const m: Mapping = { id: M.uuid(), trigger, action: { next: {} }, enabled: true }; save([...list, m]); if (learn) setTeach(m.id); }; return [{ title: 'Press it on a MIDI, OSC or RossTalk device', run: () => add({ none: {} }, true) }, { title: 'Words over the network', run: () => add({ text: { _0: '' } }) }, { title: 'An OSC address', run: () => add({ osc: { _0: '/' } }) }]; }} /></Card>;
}
