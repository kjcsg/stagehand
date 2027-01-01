// The rooms this computer can open, and the ways to add one.
import { useState } from 'react';
import type { AppState, RoomFound } from '../core/api.ts';
import { call } from './bridge.ts';
import { Card, Row } from './card.tsx';
import { message, Name } from './kit.tsx';

export function RoomsPage({ s, say }: { s: AppState; say: (t: string) => void }) {
  const [name, setName] = useState(''), [error, setError] = useState(''), [found, setFound] = useState<{ rooms: RoomFound[]; all: boolean }>(), [busy, setBusy] = useState(false), { now, list } = s.rooms;
  const run = (p: Promise<unknown>) => { setError(''); setBusy(true); return p.catch(e => setError(message(e))).finally(() => setBusy(false)); };
  const add = () => void run(call('roomNew', name).then(() => { say(`${name.trim()} is added.`); setName(''); }));
  if (!list.length) return <p className="muted">This library was opened on its own, without rooms.</p>;
  return <><p className="muted">Each room has its own songs, services, shared folder and outputs, and they never mix. Sound, keys, the remote, MIDI and lighting belong to this computer, whichever room is open.</p>
    {error && <p className="error" role="alert">{error}</p>}
    <Card title="On this computer">{list.map(r => <div key={r.id} className="set-row" data-testid="room"><div className="grow"><Name className="plain" label="Room name" value={r.name} set={v => void run(call('roomRename', r.id, v))} /><small>{r.library}<br />{r.shared ? `Synced with ${r.shared}` : 'Not synced'}</small></div>
      {r.id === now ? <span className="muted">Open now</span> : <><button onClick={() => { if (confirm(`Take ${r.name} off this list? Its library stays in ${r.library}.`)) void run(call('roomRemove', r.id)); }}>Remove</button><button className="primary" onClick={() => void run(call('roomOpen', r.id))}>Open</button></>}</div>)}</Card>
    <p className="muted">Opening a room starts Stagehand again, and the screens go dark until it is back.</p>
    <Card title="Add a room"><Row title="One that is already shared" note="Choose the folder on the server that your rooms are in. A room you add is copied to this computer and kept in step."><button className="primary" disabled={busy} onClick={() => void run(call('roomLook').then(f => { if (f) setFound(f); }))}>{busy ? 'Looking…' : 'Look for rooms…'}</button></Row>
      {found && <>{found.rooms.map(r => <Row key={r.folder} title={r.name} note={r.folder}>{r.have ? <span className="muted">On this computer</span> : <button disabled={busy} onClick={() => void run(call('roomJoin', r.folder).then(() => { say(`${r.name} is added. Its songs come over when you open it.`); setFound({ ...found, rooms: found.rooms.map(x => (x === r ? { ...x, have: true } : x)) }); }))}>Add</button>}</Row>)}
        {!found.rooms.length && <p className="muted">No shared rooms there. On the room's own computer, choose a folder in Settings, Sync first.</p>}{!found.all && <p className="muted">That folder is too big to look through. Choose one closer to your rooms.</p>}</>}
      <Row title="A new one" note="Starts with a few sample songs."><input aria-label="New room's name" placeholder="Name" value={name} onChange={e => setName(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && name.trim()) add(); }} /><button disabled={busy || !name.trim()} onClick={add}>Add</button></Row>
      <Row title="A library folder that is already here" note="It is used where it is."><button disabled={busy} onClick={() => void run(call('roomFrom').then(n => { if (n) say(`${n} is added.`); }))}>Choose…</button></Row></Card></>;
}
