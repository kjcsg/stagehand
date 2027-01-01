// What is said about a newer version: a notice in the corner once it is found, and the same on the Updates page of Settings.
import { useState, type ReactNode } from 'react';
import type { AppState, Update } from '../core/api.ts';
import { call } from './bridge.ts';

const MB = (n?: number) => (n ? `${Math.round(n / 1e6)} MB` : '');
/** Release notes: headings, lists, bold and code. Links stay as words, and nothing in them can run. */
export function Notes({ text }: { text: string }) {
  const inline = (t: string): ReactNode[] => t.split(/(\*\*[^*]+\*\*|`[^`]+`)/).map((x, i) => (x.startsWith('**') ? <b key={i}>{x.slice(2, -2)}</b> : x.startsWith('`') ? <code key={i}>{x.slice(1, -1)}</code> : x.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')));
  const out: ReactNode[] = []; let items: ReactNode[] = [];
  const end = () => { if (items.length) out.push(<ul key={out.length}>{items}</ul>); items = []; };
  for (const l of text.split('\n')) {
    const li = /^\s*[-*] (.*)/.exec(l), h = /^#+ (.*)/.exec(l);
    if (li) { items.push(<li key={items.length}>{inline(li[1])}</li>); continue; }
    end(); if (h) out.push(<h4 key={out.length}>{inline(h[1])}</h4>); else if (l.trim()) out.push(<p key={out.length}>{inline(l)}</p>);
  }
  end(); return <div className="notes">{out}</div>;
}

function Steps({ u }: { u: Update }) {
  const page = <button onClick={() => void call('openRelease', u.page)}>Open its page</button>;
  if (u.step === 'fetching' || u.step === 'unpacking') return <><div className="update-bar" role="progressbar" aria-label="Download" aria-valuenow={Math.round(u.done * 100)}><i style={{ width: `${u.done * 100}%` }} /></div><div className="row"><small className="grow muted">{u.step === 'unpacking' ? 'Getting it ready…' : `Downloading, ${Math.round(u.done * 100)}% of ${MB(u.size)}. Carry on as usual.`}</small>{u.step === 'fetching' && <button className="quiet" onClick={() => void call('updateCancel')}>Stop</button>}</div></>;
  if (u.step === 'ready') return u.closing ? <div className="row"><span className="grow">It goes in when you close Stagehand.</span><button className="quiet" onClick={() => void call('updateWhenClosing', false)}>Don't</button><button onClick={() => void call('updateNow')}>Restart now</button></div>
    : <><small className="muted">It's ready. Putting it in takes a moment, and the screens are dark until Stagehand is open again.</small><div className="row"><button className="primary" onClick={() => void call('updateNow')}>Restart now</button><button onClick={() => void call('updateWhenClosing', true)}>When I close it</button></div></>;
  if (u.step === 'failed') return <><p className="error">{u.why}</p><div className="row"><button className="primary" onClick={() => void call('updateGet')}>Try again</button>{page}</div></>;
  return u.size ? <div className="row"><button className="primary" onClick={() => void call('updateGet')}>Update</button><small className="muted">{MB(u.size)}</small></div> : <><small className="muted">This copy can't replace itself where it is, so download the new one from its page.</small><div className="row">{page}</div></>;
}
const day = (d?: string) => (d ? new Date(d).toLocaleDateString(undefined, { month: 'long', day: 'numeric' }) : '');

export function UpdateNotice({ s }: { s: AppState }) {
  const u = s.update, [away, setAway] = useState(''), [open, setOpen] = useState(false);
  // Put away, it comes back only when there is something new to choose.
  if (!u || away === `${u.version} ${u.step === 'ready' ? 'ready' : ''}` || (away === `${u.version} ` && u.step !== 'ready')) return null;
  const later = () => setAway(`${u.version} ${u.step === 'ready' ? 'ready' : ''}`);
  return <section className="update-notice" aria-label="Update"><header><div className="grow"><b>Stagehand {u.version}</b><small>You have {s.version}</small></div><button className="quiet" aria-label="Later" title="Later. It stays in Settings, Updates." onClick={later}>✕</button></header>
    {open && u.notes && <Notes text={u.notes} />}<Steps u={u} />{u.notes && <button className="quiet link" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Hide what is new' : "What's new"}</button>}</section>;
}
export const UpdateCard = ({ u }: { u: Update }) => <div className="set-card update-card"><div><b>Stagehand {u.version}</b> <small className="muted">{day(u.date)}</small></div>{u.notes && <Notes text={u.notes} />}<Steps u={u} /></div>;
