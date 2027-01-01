// The list to go through before a service, and the offer to put back what was live when the app went down.
import { useEffect, useState } from 'react';
import type { AppState } from '../core/api.ts';
import { check, type Place } from '../core/check.ts';
import type * as M from '../core/model.ts';
import { call } from './bridge.ts';
import { Dialog } from './kit.tsx';
import { lookAgain, useReady } from './ready.ts';
import { useFonts } from './style.tsx';

const MARK = { bad: '!', look: '?', good: '✓' }, SAID = { bad: 'Needs fixing', look: 'Worth a look', good: 'Good' };
export function CheckWindow({ s, service, go, onClose }: { s: AppState; service?: M.Playlist; go: (p: Place) => void; onClose: () => void }) {
  const r = useReady(), fonts = useFonts(), [now, setNow] = useState(Date.now);
  useEffect(() => { lookAgain(); const t = setInterval(() => setNow(Date.now()), 30_000); return () => clearInterval(t); }, []);
  const l = check(s, { service, missing: r.missing, bad: r.bad, busy: r.busy, fonts, now }), bad = l.filter(x => x.how === 'bad').length, look = l.filter(x => x.how === 'look').length;
  return <Dialog title="Before the service" onClose={onClose} loose>
    <p><b>{bad ? `${bad} to fix${look ? `, ${look} worth a look` : ''}` : look ? `Nothing broken, ${look} worth a look` : 'Everything is ready'}</b>{service && <span className="muted"> for {service.name}</span>}</p>
    <ul className="checks">{l.map((x, i) => <li key={i} className={x.how}><span className="mark" role="img" aria-label={SAID[x.how]}>{MARK[x.how]}</span><div className="grow"><span>{x.title}</span>{x.note && <small className="muted">{x.note}</small>}</div>{x.go && x.go !== 'service' && <button onClick={() => go(x.go!)}>Open</button>}</li>)}</ul>
    <div className="row"><span className="grow" /><button onClick={() => { lookAgain(); setNow(Date.now()); }}>Look again</button></div></Dialog>;
}

export function AgainBanner({ s }: { s: AppState }) {
  const a = s.again; if (!a) return null;
  return <div className="banner again" role="status"><span className="grow">Stagehand stopped without closing. {a.what} was live, {new Date(a.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}.</span><button className="primary" onClick={() => void call('putBack', true)}>Put it back</button><button onClick={() => void call('putBack', false)}>No</button></div>;
}
