// Bringing a ProPresenter library over: pick a folder or an exported file, tick what to bring, and read what came of it.
import { useState } from 'react';
import type { AppState, ProFound, ProPart, ProResult } from '../core/api.ts';
import { call } from './bridge.ts';
import { Check, Dialog, message } from './kit.tsx';

const NAMES: Record<ProPart, [string, string, string?]> = {
  presentations: ['presentation', 'presentations', 'Songs and slides, with their groups, arrangements, notes, pictures and actions'], services: ['service', 'services', 'With their headers, folders and chosen arrangements. The presentations in them come along'],
  themes: ['theme slide', 'theme slides'], stage: ['stage layout', 'stage layouts'], timers: ['timer', 'timers'], messages: ['message', 'messages'], overlays: ['prop', 'props', 'Called overlays here'], macros: ['macro', 'macros', 'And its clear groups, as macros'],
  music: ['music playlist', 'music playlists', 'Under Music, on the right'],
  colors: ['label and group color', 'label and group colors'], media: ['picture and video from the media list', 'pictures and videos from the media list', 'With their folders'], license: ['CCLI license number', 'CCLI license number'],
};
const amount = (p: ProPart, n: number) => (p === 'license' ? NAMES[p][0] : `${n.toLocaleString()} ${NAMES[p][n === 1 ? 0 : 1]}`);

export function ProImport({ s, onClose }: { s: AppState & { importing?: string }; onClose: () => void }) {
  const [found, setFound] = useState<ProFound>(), [on, setOn] = useState<ProPart[]>([]), [copy, setCopy] = useState(true), [sizing, setSizing] = useState(false), [busy, setBusy] = useState(''), [error, setError] = useState(''), [done, setDone] = useState<ProResult>();
  const open = async (what: 'folder' | 'file') => { setError(''); setBusy('Looking through it…'); try { const f = await call('proOpen', what); if (f) { setFound(f); setDone(undefined); setOn(f.parts.map(([p]) => p)); } } catch (e) { setError(message(e)); } finally { setBusy(''); } };
  const bring = async () => { setError(''); setBusy('Reading…'); try { setDone(await call('proImport', on, copy, sizing)); } catch (e) { setError(message(e)); } finally { setBusy(''); } };
  const came = done && (Object.entries(done.added) as [ProPart, number][]);
  return <Dialog title="Import from ProPresenter" onClose={() => { if (!busy) onClose(); }} footer={done ? <><button onClick={() => { setFound(undefined); setDone(undefined); }}>Import more</button><button className="primary" onClick={onClose}>Done</button></> : <><button disabled={!!busy} onClick={onClose}>Cancel</button><button className="primary" disabled={!found || !on.length || !!busy} onClick={() => void bring()}>Import</button></>}>
    <div className="pro-import">
      {!done && <><p className="muted">Choose the whole ProPresenter folder (the one with Libraries, Playlists and Themes in it) or a backup of it, or one file exported from ProPresenter: a .proPlaylist, .proTheme, .probundle or .pro. Nothing in it is changed.</p>
        <div className="row"><button disabled={!!busy} onClick={() => void open('folder')}>Choose a folder…</button><button disabled={!!busy} onClick={() => void open('file')}>Choose a file…</button></div></>}
      {found && !done && <><h3>{found.name}</h3>
        {found.parts.map(([p, n]) => <div key={p} className="part"><Check label={amount(p, n)} on={on.includes(p)} set={v => setOn(v ? [...on, p] : on.filter(x => x !== p))} />{NAMES[p][2] && <small className="muted">{NAMES[p][2]}</small>}</div>)}
        {!found.parts.length && <p>There is nothing in it this app can use.</p>}
        {found.whole && <div className="part copy"><Check label="Copy the pictures and videos they use into this library" on={copy} set={setCopy} /><small className="muted">Leave this on if the folder is a backup, or on a drive that may not always be there</small></div>}
        <div className="part copy"><Check label="Bring text sizing to what was imported before" on={sizing} set={setSizing} /><small className="muted">For songs, themes, stage layouts and overlays imported before version 0.6.0. Only how text fits its box and its line height, and only where you haven't changed those</small></div>
        <p className="muted">{sizing ? 'Everything else imported before' : 'Anything imported before'} is left as it is now, so your changes here are safe. Undo takes the whole import back out.</p></>}
      {busy && <p role="status" className="busy">{s.importing || busy}</p>}{error && <p className="error">{error}</p>}
      {came && <>{done.sized > 0 && <p>Text sizing was brought to {done.sized.toLocaleString()} {done.sized === 1 ? 'thing' : 'things'} already here.</p>}<h3>{came.length ? 'Imported' : 'Nothing new to import'}</h3>{came.length ? <ul>{came.map(([p, n]) => <li key={p}>{amount(p, n)}</li>)}{done.copied > 0 && <li>{done.copied.toLocaleString()} media files copied</li>}</ul> : <p>Everything you picked is already in this library.</p>}
        {done.notes.length > 0 && <><h3>Worth knowing</h3><ul className="notes">{done.notes.map((n, i) => <li key={i}>{n}</li>)}</ul></>}</>}
    </div>
  </Dialog>;
}
