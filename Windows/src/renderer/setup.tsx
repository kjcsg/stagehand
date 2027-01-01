// Saving this computer's own setup, and opening one from a file: back in its place, or as test windows somewhere else.
import { useState } from 'react';
import type { AppState } from '../core/api.ts';
import type { SetupFound } from '../core/setup.ts';
import { call } from './bridge.ts';
import { Card, Row } from './card.tsx';
import { message } from './kit.tsx';

export function SetupCard({ s, say }: { s: AppState; say: (t: string) => void }) {
  const [found, setFound] = useState<SetupFound>(), [error, setError] = useState(''), run = (p: Promise<unknown>) => { setError(''); void p.catch(e => setError(message(e))); };
  const use = (how: 'windows' | 'all') => run(call('setupUse', how).then(t => { setFound(undefined); say(t); }));
  return <Card title="This computer's own setup"><p className="muted">Its outputs, sound, network, MIDI and plugin settings, which aren't in the library. Passwords and keys are never in the file.</p>
    <Row title="Save it to a file" note="Keep it on the server, to put back later or to open at home."><button onClick={() => run(call('setupSave').then(f => { if (f) say(`Saved ${f}.`); }))}>Save…</button></Row>
    <Row title="Open one" note={s.trial ? 'Go back to this computer\'s own outputs first.' : 'Nothing changes until you choose what to do with it.'}><button disabled={!!s.trial} onClick={() => run(call('setupOpen').then(f => { if (f) setFound(f); }))}>Choose…</button></Row>
    {found && <div className="setup-found"><b>{found.name}</b><small className="muted">{found.saved && `Saved ${new Date(found.saved).toLocaleString()}. `}Outputs: {found.outputs.join(', ')}.</small>
      {found.unknown.length > 0 ? <p className="error">The library that is open here doesn't have {found.unknown.join(', ')}. Open the room this setup belongs to, sync it, and try again.</p> : <>
        <Row title="Open it as test windows" note="Each output becomes a window of the same shape, with the same looks. Nothing is sent to lights, MIDI or other equipment, and this computer's own outputs come back when you're done."><button className={found.here ? '' : 'primary'} onClick={() => use('windows')}>Open as windows</button></Row>
        <Row title="Use it on this computer" note={`For ${found.here ? 'going back to how it was' : 'a computer that takes the place of that one'}. It replaces the setup here, which is kept in a file first.${found.plugins.length ? ` Plugin settings are for those already added: ${found.plugins.join(', ')}. Passwords have to be typed again on another computer.` : ''}`}><button className={found.here ? 'primary' : ''} onClick={() => { if (confirm(`Replace this computer's outputs and equipment settings with "${found.name}"?`)) use('all'); }}>Use it here</button></Row></>}</div>}
    {error && <p className="error" role="alert">{error}</p>}</Card>;
}
/** Said for as long as somebody else's outputs are on show here. */
export function TrialBanner({ s }: { s: AppState }) {
  const t = s.trial; if (!t) return null;
  return <div className="banner trial" role="status"><span className="grow">Showing “{t.name}” in test windows. {t.reach ? 'Lights, MIDI and other equipment do get messages.' : 'Nothing is sent to lights, MIDI or other equipment.'}</span><button onClick={() => void call('setupReach', !t.reach)}>{t.reach ? 'Stop sending' : 'Send anyway'}</button><button className="primary" onClick={() => void call('setupEnd')}>Back to my outputs</button></div>;
}
