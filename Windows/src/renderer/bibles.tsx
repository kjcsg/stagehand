// Settings, Bibles: which there are, free ones to download, and the keys for licensed ones.
import { useEffect, useMemo, useState } from 'react';
import type { AppState, BibleInfo, OnlineBible, ShopBible } from '../core/api.ts';
import { call } from './bridge.ts';
import { Card, Row, Secret } from './card.tsx';
import { Check, message, Pick } from './kit.tsx';

export function BiblePage({ s, say }: { s: AppState; say: (t: string) => void }) {
  const [list, setList] = useState<BibleInfo[]>([]), [shop, setShop] = useState<ShopBible[]>(), [online, setOnline] = useState<OnlineBible[]>(), [find, setFind] = useState(''), [language, setLanguage] = useState('English'), [busy, setBusy] = useState(''), [error, setError] = useState('');
  const load = () => void call('bibles').then(setList), keys = s.keys.join(), chosen = s.prefs.onlineBibles ?? [];
  useEffect(load, [keys, chosen.length]);
  const run = <T,>(what: string, p: Promise<T>, then: (v: T) => void) => { setBusy(what); setError(''); void p.then(then, e => setError(message(e))).finally(() => setBusy('')); };
  const languages = useMemo(() => [...new Set((shop ?? []).map(b => b.language))].filter(Boolean).sort(), [shop]), words = find.toLowerCase().split(/\s+/).filter(Boolean);
  const hits = (shop ?? []).filter(b => (!language || b.language === language || (language === 'English' && b.language === 'eng')) && words.every(w => `${b.name} ${b.abbreviation}`.toLowerCase().includes(w)));
  return <>{error && <p className="error" role="alert">{error}</p>}
    <Card title="On this computer">{list.map(b => <Row key={b.id} title={`${b.abbreviation}  ${b.name}`} note={{ 'built in': 'Built in', downloaded: 'Downloaded. Works without the internet.', online: 'Asked for as you need it. Needs the internet.' }[b.from]}>{b.from === 'downloaded' && <button onClick={() => void call('bibleRemove', b.id).then(load)}>Remove</button>}</Row>)}</Card>
    <Card title="Free Bibles to download"><p className="muted">From the Free Use Bible API at bible.helloao.org. Popular licensed ones, like the NIV, aren't in it.</p>
      {!shop ? <button disabled={!!busy} onClick={() => run('shop', call('bibleShop'), l => { setShop(l); if (!l.some(b => b.language === 'English')) setLanguage(''); })}>{busy === 'shop' ? 'Looking…' : 'Show what there is'}</button>
        : <><div className="row"><input type="search" className="grow" aria-label="Find a Bible" placeholder="Find" value={find} onChange={e => setFind(e.target.value)} /><Pick label="Language" value={language} set={setLanguage} options={[{ id: '', title: 'Every language' }, ...languages.map(id => ({ id, title: id }))]} /></div>
          <div className="files tall">{hits.slice(0, 200).map(b => <div key={b.id} className="row"><span className="grow">{b.name} <small className="muted">{b.abbreviation}{language ? '' : `, ${b.language}`}</small></span>{list.some(x => x.id === b.id) ? <span className="muted">Here</span> : <button disabled={!!busy} onClick={() => run(b.id, call('bibleDownload', b), () => { load(); say(`${b.name} is ready to use.`); })}>{busy === b.id ? 'Downloading…' : 'Download'}</button>}</div>)}{!hits.length && <p className="muted">None by that name.</p>}</div></>}</Card>
    <Card title="ESV"><Secret s={s} id="esv" title="ESV key" note={<>Free for churches at <span className="pickable">api.esv.org</span>. Make an account, ask for an API key, and paste it here.</>} /></Card>
    <Card title="NIV, NLT, CSB, Amplified and others"><Secret s={s} id="apibible" title="API.Bible key" note={<>From <span className="pickable">scripture.api.bible</span>. Which Bibles you can use depends on what the publishers allow your key; ask there for the ones you need.</>} />
      {s.keys.includes('apibible') && (!online ? <button disabled={!!busy} onClick={() => run('online', call('bibleOnline'), setOnline)}>{busy === 'online' ? 'Asking…' : 'Choose Bibles…'}</button>
        : <div className="files tall">{online.map(b => <Check key={b.id} label={`${b.abbreviation}  ${b.name}`} on={chosen.some(x => x.id === b.id)} set={on => void call('setPrefs', { onlineBibles: on ? [...chosen, b] : chosen.filter(x => x.id !== b.id) })} />)}</div>)}</Card></>;
}
