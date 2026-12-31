// Bringing a Planning Center plan in as a service.
import { useEffect, useState } from 'react';
import { az } from '../core/sort.ts';
import type { AppState, PlanInfo, PlanResult, PlanType } from '../core/api.ts';
import { call } from './bridge.ts';
import { Dialog, Field, message, Pick } from './kit.tsx';

export function PlanImport({ s, settings, onClose }: { s: AppState; settings: () => void; onClose: () => void }) {
  const [types, setTypes] = useState<PlanType[]>(), [type, setType] = useState(''), [plans, setPlans] = useState<PlanInfo[]>(), [error, setError] = useState(''), [busy, setBusy] = useState(''), [done, setDone] = useState<PlanResult>();
  const ready = s.keys.includes('pcoID') && s.keys.includes('pcoSecret');
  useEffect(() => { if (ready) void call('planTypes').then(l => { setTypes(l); setType(l[0]?.id ?? ''); }, e => setError(message(e))); }, [ready]);
  useEffect(() => { if (!type) return; let on = true; setPlans(undefined); setError(''); void call('plans', type).then(l => { if (on) setPlans(l); }, e => { if (on) setError(message(e)); }); return () => { on = false; }; }, [type]);
  const here = (p: PlanInfo) => s.show.playlists.some(l => (l as { plan?: string }).plan === p.id), bring = (p: PlanInfo) => { setBusy(p.id); setError(''); void call('planImport', types!.find(t => t.id === type)!, p).then(setDone, e => setError(message(e))).finally(() => setBusy('')); };
  return <Dialog title="From Planning Center" onClose={() => { if (!busy) onClose(); }} footer={<>{done && <button onClick={() => setDone(undefined)}>Another plan</button>}<button className={done ? 'primary' : ''} onClick={onClose}>{done ? 'Done' : 'Close'}</button></>}>
    <div className="pro-import">{!ready ? <><p>Planning Center isn't connected yet. It takes an access token, which you make on its site.</p><button className="primary" onClick={settings}>Set it up…</button></>
      : done ? <><h3>“{done.name}” is {done.again ? 'up to date' : 'in Services'}</h3>{done.notes.length ? <ul className="notes">{done.notes.map(n => <li key={n}>{n}</li>)}</ul> : <p>Every song was already here.</p>}</>
      : <>{types && types.length > 1 && <Field label="Service type"><Pick label="Service type" value={type} set={setType} options={az(types).map(t => ({ id: t.id, title: t.name }))} /></Field>}
        {!error && (!types || (type && !plans)) && <p className="muted">Asking Planning Center…</p>}{types && !types.length && <p>There are no service types in this account.</p>}
        {plans?.map(p => <div key={p.id} className="set-row"><div className="grow"><div>{p.dates || 'No date'}</div>{p.title && <small>{p.title}</small>}</div><button className={here(p) ? '' : 'primary'} disabled={!!busy} onClick={() => bring(p)}>{busy === p.id ? 'Working…' : here(p) ? 'Update' : 'Bring in'}</button></div>)}{plans && !plans.length && <p>No plans are coming up.</p>}
        <p className="muted">Songs you already have are used as they are, with the plan's key and order. Update keeps what you added to the service here.</p></>}
      {error && <p className="error" role="alert">{error}</p>}</div>
  </Dialog>;
}
