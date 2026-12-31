// The rows and cards the Settings pages are made of.
import { useState, type ReactNode } from 'react';
import type { AppState } from '../core/api.ts';
import { call } from './bridge.ts';
import { message } from './kit.tsx';

export const Row = ({ title, note, children }: { title: string; note?: ReactNode; children?: ReactNode }) => <div className="set-row"><div className="grow"><div>{title}</div>{note && <small>{note}</small>}</div>{children}</div>;
export const Switch = ({ title, note, on, set }: { title: string; note?: ReactNode; on: boolean; set: (v: boolean) => void }) => <Row title={title} note={note}><label className="switch"><input type="checkbox" aria-label={title} checked={on} onChange={e => set(e.target.checked)} /><i /></label></Row>;
export const Card = ({ title, children }: { title?: string; children: ReactNode }) => <>{title && <h3>{title}</h3>}<div className="set-card">{children}</div></>;

/** A password or key: it can be put in or taken away, and never read back. */
export function Secret({ s, id, title, note, onSaved }: { s: AppState; id: string; title: string; note?: ReactNode; onSaved?: () => void }) {
  const has = s.keys.includes(id), [v, set] = useState(''), [error, setError] = useState('');
  const save = (x: string) => void call('setKey', id, x).then(() => { set(''); setError(''); onSaved?.(); }, e => setError(message(e)));
  return <><Row title={title} note={note}>{has ? <><span className="muted">Saved</span><button onClick={() => save('')}>Remove</button></> : <><input type="password" autoComplete="off" aria-label={title} value={v} onChange={e => set(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && v.trim()) save(v); }} /><button disabled={!v.trim()} onClick={() => save(v)}>Save</button></>}</Row>{error && <p className="error">{error}</p>}</>;
}
