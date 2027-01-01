// The Settings window: a list of sections, one page each.
import { BIN } from '../core/platform.ts';
import { useEffect, useState, type ReactNode } from 'react';
import * as M from '../core/model.ts';
import { az } from '../core/sort.ts';
import { SetupCard } from './setup.tsx';
import { UpdateCard } from './update.tsx';
import type { AppState, Backup, TestPicture, UpdateNews } from '../core/api.ts';
import { call } from './bridge.ts';
import { lookAgain, useReady } from './ready.ts';
import { Media } from './slide.tsx';
import { Check, ClockTime, ColorBox, Dialog, editShow, Field, message, Name, Num, Pick, Slider, TransitionBox } from './kit.tsx';
import { MediaPicker } from './pickmedia.tsx';
import type { Route } from '../core/mix.ts';
import { copyrightBox, copyrightWords } from '../core/view.ts';
import { Designer } from './object.tsx';
import { Pattern } from './patterns.tsx';
import { AIPage } from './ai.tsx';
import { Card, Row, Secret, Switch } from './card.tsx';
import { Devices, Inputs, Network } from './reach.tsx';
import { BiblePage } from './bibles.tsx';
import { PluginsPage } from './plugins.tsx';
import { RoomsPage } from './rooms.tsx';

const PAGES: { id: string; icon: string; color: string; words: string; gap?: boolean }[] = [
  { id: 'General', icon: '⚙', color: '#6b747d', words: 'library folder logo copyright ccli license service times transitions fade' },
  { id: 'Rooms', icon: '⌂', color: '#6b747d', words: 'hall computers library switch change shared join' },
  { id: 'Backups', icon: '⟲', color: '#6b747d', words: 'restore save copy' },
  { id: 'Updates', icon: '↑', color: '#6b747d', words: 'version github new beta' },
  { id: 'Outputs', icon: '▭', color: '#c9573f', words: 'screens launch background frame rate test pattern identify looks layers display hdmi key fill', gap: true },
  { id: 'Audio', icon: '♪', color: '#c9573f', words: 'sound device level volume music video preview' },
  { id: 'Network', icon: '⇄', color: '#5a63c8', words: 'remote phone tablet stage password port tcp udp osc rosstalk companion stream deck' },
  { id: 'Inputs', icon: '◉', color: '#5a63c8', words: 'camera ndi capture video in' },
  { id: 'Devices', icon: '⌁', color: '#5a63c8', words: 'midi controls pedal' },
  { id: 'Media', icon: '▣', color: '#3d9a7c', words: 'missing files search folders clean up unused', gap: true },
  { id: 'Import', icon: '↓', color: '#3d9a7c', words: 'propresenter songs folder' },
  { id: 'Bibles', icon: '✝', color: '#8d56bd', words: 'translations scripture esv niv nlt csb amp download' },
  { id: 'Integrations', icon: '✦', color: '#8d56bd', words: 'multitracks planning center songselect ccli songs services' },
  { id: 'Plugins', icon: '⊞', color: '#8d56bd', words: 'add extensions more features equipment projector make' },
  { id: 'AI', icon: '✧', color: '#8d56bd', words: 'claude code assistant chat model key openai gemini ollama help' },
  { id: 'Sync', icon: '↻', color: '#8d56bd', words: 'computers share library shared folder merge copy' },
  { id: 'Groups', icon: '☰', color: '#3b8fb5', words: 'sections verse chorus bridge colors', gap: true },
  { id: 'Slide labels', icon: '⌂', color: '#3b8fb5', words: 'names colors' },
];
/** The rest is about one computer and what is plugged into it. */
const ON_THE_WEB = ['General', 'Import', 'Groups', 'Slide labels'];
const FITS = [{ id: 'fill' as const, title: 'Fill the screen' }, { id: 'fit' as const, title: 'Show all of it' }, { id: 'stretch' as const, title: 'Stretch' }];
const size = (n: number) => (n > 1e9 ? `${(n / 1e9).toFixed(1)} GB` : `${Math.max(1, Math.round(n / 1e6))} MB`);

export function Settings({ s, onClose, screens, looks, say, importSongs, importPro, plan, start }: { plan: () => void; s: AppState; onClose: () => void; screens: () => void; looks: () => void; say: (t: string) => void; importSongs: () => void; importPro: () => void; start?: string }) {
  const [page, setPage] = useState(start ?? 'General'), [find, setFind] = useState(''), [error, setError] = useState(''), show = s.show, prefs = s.prefs, video = prefs.newVideo ?? {}, set = (p: Partial<AppState['prefs']>) => void call('setPrefs', p);
  const run = (p: Promise<unknown>, done?: string) => { setError(''); return p.then(() => { if (done) say(done); }, e => setError(message(e))); };
  const [copying, setCopying] = useState(false), copyNow = (ask: boolean) => { setCopying(true); void run(call('copyLibrary', ask).then(r => { if (r) say(`Copied ${r.copied} files. ${r.same} were already there.`); })).then(() => setCopying(false)); };
  const words = find.toLowerCase().split(/\s+/).filter(Boolean), pages = PAGES.filter(p => !s.web || ON_THE_WEB.includes(p.id)).filter(p => words.every(w => `${p.id} ${p.words}`.toLowerCase().includes(w)));
  return <Dialog title="Settings" size="wide" loose onClose={onClose} footer={<><span className="grow muted">Stagehand {s.version}</span><button className="primary" onClick={onClose}>Done</button></>}><div className="settings">
    <nav><input type="search" aria-label="Find a setting" placeholder="Find a setting" value={find} onChange={e => setFind(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && pages[0]) setPage(pages[0].id); }} />
      {pages.map(p => <button key={p.id} className={p.gap && !words.length ? 'gap' : ''} aria-pressed={p.id === page} onClick={() => { setPage(p.id); setError(''); }}><i style={{ background: p.color }}>{p.icon}</i>{p.id}</button>)}{!pages.length && <p className="muted">Nothing by that name.</p>}</nav>
    <div className="set-page"><h2>{page}</h2>{error && <p className="error" role="alert">{error}</p>}
      {page === 'General' && <General s={s} />}
      {page === 'Rooms' && <RoomsPage s={s} say={say} />}
      {page === 'Backups' && <Backups s={s} say={say} run={run} />}
      {page === 'Updates' && <Updates s={s} set={set} />}
      {page === 'Outputs' && <><Card><Switch title="Turn outputs on when the app opens" note="Off starts with every output closed until you turn them on." on={prefs.outputsAtLaunch !== false} set={outputsAtLaunch => set({ outputsAtLaunch })} />
        <Switch title="Show the frame rate on the outputs" note="For finding trouble. Everyone in the room sees it." on={!!prefs.frameRate} set={frameRate => set({ frameRate })} />
        <Switch title="Leave out background colors" note="Themes and slides keep their words and media, without the color behind them." on={!!show.noBackgrounds} set={noBackgrounds => editShow({ noBackgrounds })} /></Card>
        <div className="row"><button className="primary" onClick={screens}>Set up outputs…</button><button onClick={looks}>Looks and layers…</button></div><TestPictures s={s} />{s.ndi && <p className="error">{s.ndi}</p>}</>}
      {page === 'Audio' && <Audio s={s} set={set} />}
      {page === 'Network' && <Network s={s} />}
      {page === 'Inputs' && <Inputs s={s} say={say} />}
      {page === 'Devices' && <Devices s={s} />}
      {page === 'Bibles' && <BiblePage s={s} say={say} />}
      {page === 'Media' && <MediaPage s={s} set={set} run={run} say={say} />}
      {page === 'Import' && <><Card><Switch title="Keep ProPresenter's library folders" note="A song from the Worship library is filed in a Worship folder here." on={prefs.keepFolders !== false} set={keepFolders => set({ keepFolders })} />
        <Row title="File everything else in"><Pick label="Folder for imports" value={prefs.importFolder ?? ''} set={v => set({ importFolder: v || undefined })} options={[{ id: '', title: 'A folder for its type' }, ...az([...new Set([...(show.folders ?? []), ...s.presentations.map(M.folderOf)])]).map(id => ({ id, title: id }))]} /></Row></Card>
        <Card title="New pictures"><Row title="Fit"><Pick label="New pictures fit" value={prefs.newImage?.fit ?? 'fill'} set={fit => set({ newImage: { fit } })} options={FITS} /></Row></Card>
        <Card title="New videos"><Row title="Fit"><Pick label="New videos fit" value={video.fit ?? 'fill'} set={fit => set({ newVideo: { ...video, fit } })} options={FITS} /></Row><Row title="At the end"><Pick label="New videos end" value={video.end ?? 'loop'} set={end => set({ newVideo: { ...video, end } })} options={[{ id: 'loop', title: 'Loop' }, { id: 'hold', title: 'Stop on the last frame' }, { id: 'clear', title: 'Clear itself' }]} /></Row><Switch title="Start muted" on={!!video.muted} set={muted => set({ newVideo: { ...video, muted } })} /></Card>
        <p className="muted">You can also drop files, or a whole ProPresenter library folder, onto the main window.</p><div className="row"><button className="primary" onClick={importSongs}>Import songs…</button>{!s.web && <button onClick={importPro}>Import from ProPresenter…</button>}</div></>}
      {page === 'Integrations' && <Integrations say={say} s={s} plan={plan} bibles={() => setPage('Bibles')} />}
      {page === 'Plugins' && <PluginsPage s={s} say={say} />}
      {page === 'AI' && <AIPage s={s} />}
      {page === 'Sync' && <SyncPage s={s} run={run} set={set}><Card title="A copy of everything"><Row title={prefs.copyFolder ?? 'Nowhere chosen yet'} note={prefs.copiedAt ? `Last copied ${new Date(prefs.copiedAt).toLocaleString()}` : 'The whole library and its media, on another drive or a share.'}><button onClick={() => copyNow(true)}>Choose…</button><button className="primary" disabled={copying} onClick={() => copyNow(false)}>{copying ? 'Copying…' : 'Copy now'}</button></Row><p className="muted">This goes one way. Only new and changed files are copied, and nothing is ever deleted from the copy. To use it, open its folder with Change… in General.</p></Card></SyncPage>}
      {page === 'Groups' && <Kinds title="Group" note="Colors for new groups, by how their name starts. Groups already in your songs keep theirs. A key jumps to the group with exactly that name in the open song, and pressing it again goes to the next one." keys from={() => { const l = [...(show.sections ?? M.SECTIONS)]; for (const g of s.presentations.filter(p => p.kind === 'song').flatMap(p => p.groups)) { const n = g.name.trim(), at = l.findIndex(x => x.name.toLowerCase() === n.toLowerCase()); if (n && at < 0) l.push({ name: n, color: g.color }); } editShow({ sections: l }); }} value={show.sections ?? M.SECTIONS} set={sections => editShow({ sections })} usual={() => editShow({ sections: undefined })} />}
      {page === 'Slide labels' && <Kinds title="Label" note="Right-click a slide and choose Label to use one." from={() => { const l = [...(show.labels ?? [])]; for (const x of s.presentations.flatMap(p => p.groups.flatMap(g => g.slides))) if (x.label.trim() && !l.some(y => y.name === x.label)) l.push({ name: x.label, color: M.hex('#6B747D')! }); editShow({ labels: l }); }} value={show.labels ?? []} set={labels => editShow({ labels })} />}
    </div></div></Dialog>;
}

function SyncPage({ s, run, set, children }: { s: AppState; run: (p: Promise<unknown>) => Promise<void>; set: (p: Partial<AppState['prefs']>) => void; children: ReactNode }) {
  const y = s.prefs.sync, z = s.sync, c = z.copied, files = c && [c.up && `${c.up} media file${c.up === 1 ? '' : 's'} sent`, c.down && `${c.down} brought here`].filter(Boolean).join(', ');
  return <><Card title="Several computers"><p className="muted">Each computer keeps its own library, so a service never depends on the network. They keep in step through one shared folder: on a server, a NAS, or a drive you carry between them. Outputs, sound and other equipment settings stay with each computer.</p>
      {!y ? <Row title="No shared folder yet" note="Choose the same one on every computer."><button className="primary" onClick={() => void run(call('syncChoose'))}>Choose a folder…</button></Row>
        : <><Row title={y.folder} note={z.doing || (y.at ? `Last in step ${new Date(y.at).toLocaleString()}${files ? `. ${files[0].toUpperCase()}${files.slice(1)}.` : ''}` : 'Not in step yet')}><button disabled={!!z.doing} onClick={() => void run(call('syncChoose'))}>Change…</button><button className="primary" disabled={!!z.doing} onClick={() => void run(call('syncNow'))}>{z.doing ? 'Syncing…' : 'Sync now'}</button></Row>
          <Switch title="Sync by itself" note="Every couple of minutes, and when the app closes. It waits while something is on your outputs." on={y.auto} set={auto => set({ sync: { ...y, auto } })} />
          {z.wait && <p className="muted">{z.wait}</p>}{z.error && <p className="error" role="alert">{z.error}</p>}
          {!!z.many && z.manyHere && <div className="row"><p className="error grow" role="alert">{z.many} presentations in the shared folder aren't in this library any more. Nothing was changed there yet. Bring them back unless they were deleted here on purpose.</p><button className="primary" onClick={() => void run(call('syncKeep'))}>Bring them back</button><button className="danger" onClick={() => { if (confirm(`Delete ${z.many} presentations for every computer that uses this shared folder?`)) void run(call('syncNow', true)); }}>Delete them there too</button></div>}
          {!!z.many && !z.manyHere && <div className="row"><p className="error grow" role="alert">Another computer deleted {z.many} presentations. Nothing was changed here yet. If that was meant, take them out here too. They go to the library's Deleted folder.</p><button className="danger" onClick={() => void run(call('syncNow', true))}>Take them out</button><button onClick={() => void run(call('syncKeep'))}>Bring them back</button></div>}
          {!!z.missing && <p className="muted">{z.missing} media file{z.missing === 1 ? ' is' : 's are'} named in the library but found neither here nor in the shared folder.</p>}
          <Switch title="Let the web page change this computer's outputs" note="For the page that runs on the server with your shared folders. Anyone who may open this room there can change how the outputs here are set up. A change is taken when nothing has been showing for two minutes." on={!!y.outputs} set={outputs => set({ sync: { ...y, outputs } })} />
          <Row title="Stop syncing here" note="Both libraries stay as they are."><button onClick={() => { if (confirm('Stop keeping this computer in step?')) void run(call('syncStop')); }}>Stop</button></Row></>}</Card>
    {z.notes.length > 0 && <Card title="Worth checking">{z.notes.map((n, i) => <p key={i}><small className="muted">{new Date(n.at).toLocaleString()}</small><br />{n.text}</p>)}</Card>}
    <Card title="When two people change things"><p className="muted">Changes in different places are put together, even within one song. If the same words were changed on two computers, both versions are kept side by side for you to choose. An edit always wins over a deletion.</p></Card>{children}</>;
}

function Integrations({ s, plan, bibles, say }: { say: (t: string) => void; s: AppState; plan: () => void; bibles: () => void }) {
  const [ok, setOk] = useState(''), ready = s.keys.includes('pcoID') && s.keys.includes('pcoSecret');
  return <><Card title="Planning Center"><p className="muted">Brings a plan over as a service, with its songs, keys and order. At <span className="pickable">api.planningcenteronline.com</span>, sign in and make a Personal Access Token. It has two parts.</p><Secret s={s} id="pcoID" title="Client ID" onSaved={() => setOk('')} /><Secret s={s} id="pcoSecret" title="Secret" onSaved={() => setOk('')} />
      {ready && <Row title="Connection" note={ok}><button onClick={() => { setOk('Asking…'); void call('planTypes').then(l => setOk(`It works. Service types: ${l.map(t => t.name).join(', ') || 'none'}.`), e => setOk(message(e))); }}>Try it</button><button className="primary" onClick={plan}>Bring in a plan…</button></Row>}</Card>
    <Card title="SongSelect and MultiTracks"><p className="muted">Opens their site in a window here. Sign in with your own account, find a song and download it: lyrics as text, ChordPro or a ProPresenter file goes straight into the library, with its title, author and CCLI number. PDF charts can't be used. If the site won't let you sign in there, use your own browser and drop the file onto the main window.</p>
      <div className="row"><button onClick={() => void call('songWindow', 'songselect')}>Open SongSelect</button><button onClick={() => void call('songWindow', 'multitracks')}>Open MultiTracks</button><button className="quiet" onClick={() => void call('songSignOut').then(() => say('Signed out of the song sites on this computer.'))}>Sign out</button></div></Card>
    <Card title="Bibles"><Row title="ESV, NIV, NLT, CSB, Amplified and free ones"><button onClick={bibles}>Open Bibles</button></Row></Card></>;
}

function General({ s }: { s: AppState }) {
  const show = s.show, days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'], c = M.copyrightOf(show), copy = (x: Partial<M.Copyright>) => editShow({ copyright: { ...c, ...x } });
  const [designing, setDesigning] = useState(false), [error, setError] = useState(''), example = s.presentations.find(p => p.ccli.songNumber) ?? { name: 'Song Title', ccli: { songNumber: '1234567', author: 'The Author', publisher: 'The Publisher', copyrightYear: '2026' } };
  return <><Card title="Library"><Row title={s.library.path} note={s.web ? `You are signed in as ${s.web.person}. Songs, services, media and most settings are the room's.` : 'Songs, services, media and most settings live here.'}>{!s.web && <><button onClick={() => void call('openLibraryFolder')}>Open</button><button onClick={() => void call('chooseLibrary')}>Change…</button></>}</Row>
    <Row title="Logo" note="Shown by the Logo button."><MediaPicker show={show} kinds={['image']} value={show.logo} set={logo => editShow({ logo })} /><button onClick={() => void call('chooseLogo').then(() => setError(''), e => setError(message(e)))}>Choose a file…</button></Row>{show.logo && <div className="thumb still logo-view"><Media m={show.logo} live={false} /></div>}{error && <p className="error">{error}</p>}</Card>
    <Card title="Copyright"><Switch title="Show the copyright line on songs" note="Uses the CCLI details in each song's Details window." on={c.on} set={on => copy({ on })} />
      <Row title="Where"><Pick label="Copyright on" value={c.where} set={where => copy({ where })} options={[{ id: 'start', title: 'First slide, even with no words' }, { id: 'first', title: 'First slide with words' }, { id: 'last', title: 'Last slide with words' }, { id: 'both', title: 'First and last with words' }, { id: 'every', title: 'Every slide with words' }]} /></Row>
      <Row title="How long it shows" note={c.seconds ? 'Then it fades out. The slide stays.' : 'For as long as the slide is up.'}>{c.seconds ? <><Num label="Copyright seconds" value={c.seconds} min={1} max={600} step={1} set={seconds => copy({ seconds })} /><span className="muted">seconds</span></> : null}<Pick label="Copyright stays" value={c.seconds ? 'fade' : 'stay'} set={v => copy({ seconds: v === 'fade' ? 10 : undefined })} options={[{ id: 'stay', title: 'As long as the slide' }, { id: 'fade', title: 'Fades out after' }]} /></Row>
      <Row title="CCLI license number"><input aria-label="CCLI license number" value={c.license} onChange={e => copy({ license: e.target.value })} /></Row>
      <Row title="How it looks" note={copyrightWords(copyrightBox(c).text, example, c.license || '000000')}><button onClick={() => setDesigning(true)}>Design it…</button></Row>
      {designing && <Designer one title="Copyright line" show={show} items={[copyrightBox(c)]} words={{ note: 'These fill themselves in from each song: {title} {author} {publisher} {year} {song} and {license}. A part between dots is left out when the song has nothing for it.', drawn: t => copyrightWords(t, example, c.license || '000000') }} onSave={([e]) => copy({ words: e.text, style: e.style, box: e.box, fill: e.fill, rotation: e.rotation || undefined, bySize: e.bySize, size: e.style?.size ?? c.size })} onDelete={c.style ? () => copy({ words: undefined, style: undefined, box: undefined, fill: undefined, rotation: undefined, bySize: undefined }) : undefined} onClose={() => setDesigning(false)} />}</Card>
    <Card title="Transitions"><p className="muted">The global transitions. A presentation or a slide can have its own, which is used in place of these.</p><TransitionBox label="Global Word Transition" value={show.slideTransition} set={t => { if (t) editShow({ slideTransition: t }); }} /><TransitionBox label="Global Media Transition" value={show.mediaTransition} set={t => { if (t) editShow({ mediaTransition: t }); }} /></Card>
    <Card title="Service times"><p className="muted">Timers can count down to the next one.</p>{show.serviceTimes.map(t => { const set = (x: Partial<M.ServiceTime>) => editShow({ serviceTimes: show.serviceTimes.map(y => (y.id === t.id ? { ...y, ...x } : y)) }); return <div key={t.id} className="row"><Pick label="Day" value={String(t.weekday)} set={v => set({ weekday: Number(v) })} options={days.map((title, i) => ({ id: String(i + 1), title }))} /><ClockTime label="Time" hour={t.hour} minute={t.minute} set={(hour, minute) => set({ hour, minute })} /><button className="quiet" aria-label="Delete" onClick={() => editShow({ serviceTimes: show.serviceTimes.filter(y => y !== t) })}>✕</button></div>; })}
      <button onClick={() => editShow({ serviceTimes: [...show.serviceTimes, { id: M.uuid(), weekday: 1, hour: 10, minute: 0 }] })}>Add a service time</button></Card></>;
}

function Backups({ run, s, say }: { s: AppState; say: (t: string) => void; run: (p: Promise<unknown>, done?: string) => Promise<void> }) {
  const [list, setList] = useState<Backup[]>([]), load = () => void call('backups').then(setList);
  useEffect(load, []);
  return <><p className="muted">One is made each day before the first change, and the last 14 are kept. Those made by hand stay until you delete them. Media isn't in them.</p><button className="primary" onClick={() => void run(call('backupNow'), 'Backed up.').then(load)}>Back up now</button>
    <div className="backups">{list.map(b => <div key={b.name} className="row"><span className="grow">{b.name}</span><button onClick={() => { if (confirm(`Go back to "${b.name}"? Your songs, services and settings are replaced. They're backed up first, and Undo brings them back.`)) void run(call('restore', b.name), 'Restored.').then(load); }}>Restore</button></div>)}</div><SetupCard s={s} say={say} /></>;
}

function Updates({ s, set }: { s: AppState; set: (p: Partial<AppState['prefs']>) => void }) {
  const [news, setNews] = useState<UpdateNews>(), [busy, setBusy] = useState(false), check = () => { setBusy(true); void call('checkUpdates').then(setNews).finally(() => setBusy(false)); };
  const says = !news ? '' : { nowhere: "This app's GitHub page isn't set up yet, so there is nowhere to look.", none: 'Nothing has been published yet.', current: 'You have the newest version.', newer: 'There is a newer version, below.', failed: `GitHub couldn't be reached. ${news.why ?? ''}` }[news.state];
  return <><Card><Row title="This version"><span>{s.version}</span></Row><Row title="Look for a new version" note={says}><button disabled={busy} onClick={check}>{busy ? 'Looking…' : 'Check now'}</button></Row></Card>{s.update && <UpdateCard u={s.update} />}
    <Card><Switch title="Tell me when there is a new version" note="Asks GitHub once each time the app opens. Nothing is downloaded or installed until you say so." on={s.prefs.checkUpdates !== false} set={checkUpdates => set({ checkUpdates })} /><Switch title="Include test versions" note="They come sooner and may have faults. Don't run a service on one." on={!!s.prefs.testVersions} set={testVersions => set({ testVersions })} /></Card>
    <Card title="If something goes wrong"><Row title="Log and crash records" note="What the app did and when, kept on this computer and never sent. It has the names of your outputs and NDI sources. A crash record can hold anything the app had open, so give one only to someone you trust."><button onClick={() => void call('openLogFolder')}>Open the folder</button></Row></Card></>;
}

function Audio({ s, set }: { s: AppState; set: (p: Partial<AppState['prefs']>) => void }) {
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]), p = s.prefs;
  useEffect(() => { const f = () => void navigator.mediaDevices.enumerateDevices().then(l => setDevices(l.filter(d => d.kind === 'audiooutput'))); f(); navigator.mediaDevices.addEventListener('devicechange', f); return () => navigator.mediaDevices.removeEventListener('devicechange', f); }, []);
  const [most, setMost] = useState(2);
  useEffect(() => { const a = new AudioContext(); void Promise.resolve((a as any).setSinkId?.(p.soundDevice ?? '')).catch(() => {}).then(() => { setMost(Math.max(2, Math.min(64, a.destination.maxChannelCount))); void a.close(); }); }, [p.soundDevice]);
  const route = (kind: 'video' | 'music', name: string) => { const r = p.routes?.[kind] ?? {}, to = (x: Partial<Route>) => set({ routes: { ...p.routes, [kind]: { ...r, ...x } } }), side = (what: 'left' | 'right', usual: number) => <Pick label={`${name}: ${what}`} value={String(r[what] ?? usual)} set={v => to({ [what]: Number(v) })} options={Array.from({ length: Math.max(most, (r[what] ?? 0) + 1) }, (_, i) => ({ id: String(i), title: `${what === 'left' ? 'Left' : 'Right'} to ${i + 1}${i >= most ? ' (not on this device)' : ''}` }))} />; return <><Row title={name}>{side('left', 0)}{side('right', 1)}<Check label="Mono" on={!!r.mono} set={mono => to({ mono })} /><Num label={`${name}: delay in milliseconds`} value={r.delay ?? 0} max={5000} set={delay => to({ delay })} /><small>ms late</small></Row></>; };
  const device = (label: string, value: string | undefined, to: (v?: string) => void) => <Row title="Device"><Pick label={label} value={value ?? ''} set={v => to(v || undefined)} options={[{ id: '', title: "This computer's default output" }, ...devices.filter(d => d.deviceId !== 'default' && d.deviceId !== 'communications').map((d, i) => ({ id: d.deviceId, title: d.label || `Output ${i + 1}` }))]} /></Row>;
  return <><Card title="Main"><p className="muted">What the room hears.</p>{device('Main sound device', p.soundDevice, soundDevice => set({ soundDevice }))}
    <Slider label="Video level" value={p.videoVolume} set={videoVolume => set({ videoVolume })} min={0} max={1} reset={1} unit="%" /><Slider label="Music level" value={p.musicVolume} set={musicVolume => set({ musicVolume })} min={0} max={1} reset={1} unit="%" /></Card>
    <Card title="Preview"><p className="muted">What you hear when you play something in its media settings.</p>{device('Preview sound device', p.previewDevice, previewDevice => set({ previewDevice }))}<Slider label="Level" value={p.previewVolume ?? 1} set={previewVolume => set({ previewVolume })} min={0} max={1} reset={1} unit="%" /></Card>
    <Card title="Channels and delay"><p className="muted">Video and music can come out of different channels of the device, for a mixer that takes them apart. A delay holds the sound back until a slow projector catches up; music needs none unless something is timed to it.</p>{route('video', 'Videos')}{route('music', 'Music')}</Card>
    <Card title="NDI"><p className="muted">An NDI output can carry what the room hears. Turn on Send sound for it in Outputs.</p></Card></>;
}

function MediaPage({ s, set, run, say }: { s: AppState & { importing?: string }; set: (p: Partial<AppState['prefs']>) => void; run: (p: Promise<unknown>, done?: string) => Promise<void>; say: (t: string) => void }) {
  const [missing, setMissing] = useState<string[]>(), [spare, setSpare] = useState<{ files: string[]; bytes: number }>(), [far, setFar] = useState<string[]>(), [failed, setFailed] = useState<string[]>([]), [busy, setBusy] = useState(false), folders = s.prefs.searchFolders ?? [];
  const look = () => { lookAgain(); void call('missingMedia').then(setMissing); void call('farMedia').then(setFar); };
  const bring = () => { setBusy(true); setFailed([]); void run(call('bringMedia').then(r => { setFailed(r.failed); say(`Copied ${r.copied} file${r.copied === 1 ? '' : 's'} into the library.`); })).finally(() => { setBusy(false); look(); }); };
  useEffect(look, [folders.join('|')]);
  const ready = useReady();
  return <><Card title="Slide pictures"><div className="prep"><Row title={ready.busy ? `Preparing ${ready.done.toLocaleString()} of ${ready.total.toLocaleString()}` : 'Ready'} note="Small copies of every picture and video are made when the library opens or changes, so that any service opens at once. They are kept on this computer. It goes slower while something is live." />{ready.busy && <progress max={ready.total} value={ready.done} />}</div>
      {ready.bad.size > 0 && <><p className="muted">These are here but can't be shown:</p><div className="files">{[...ready.bad].sort().map(f => <div key={f}>{f}</div>)}</div></>}</Card>
    <Card title="Missing media"><Row title={!missing ? 'Looking…' : missing.length ? `${missing.length} file${missing.length === 1 ? " isn't" : "s aren't"} on this computer` : 'Every file is here'} note="Files you add are copied into the library, so moving the original does no harm."><button onClick={look}>Look again</button></Row>
    {!!missing?.length && <div className="files">{missing.map(f => <div key={f}>{f}</div>)}</div>}
    <Row title="Also look in" note="A file with the same name in one of these folders is used in its place." />{folders.map(f => <div key={f} className="row"><span className="grow">{f}</span><button className="quiet" aria-label={`Stop looking in ${f}`} onClick={() => set({ searchFolders: folders.filter(x => x !== f) })}>✕</button></div>)}<button onClick={() => void call('addSearchFolder')}>Add a folder…</button></Card>
    <Card title="Media outside the library"><Row title={!far ? 'Looking…' : far.length ? `${far.length} file${far.length === 1 ? ' is' : 's are'} used from somewhere else` : 'Everything in use is in the library'} note="Files used from a network share or another drive are slow to come up, and gone when it is. Copying them in leaves the originals alone.">{!!far?.length && <button disabled={busy} onClick={bring}>Copy them in</button>}</Row>
      {busy && <p role="status" className="busy">{s.importing || 'Copying…'}</p>}{failed.length > 0 && <div className="files error">{failed.map(f => <div key={f}>{f}</div>)}</div>}{!busy && !!far?.length && <div className="files">{far.map(f => <div key={f}>{f}</div>)}</div>}</Card>
    <Card title="Playing video"><Row title="Work videos out with" note={(s.prefs.decode ?? 'auto') === 'auto' ? 'The graphics card is easier on the computer. Change this only if videos show glitches or a black picture.' : 'This takes a lot more of the processor.'}><Pick label="Work videos out with" value={s.prefs.decode ?? 'auto'} set={decode => { set({ decode }); say('This counts from the next time the app starts.'); }} options={[{ id: 'auto', title: 'The graphics card' }, { id: 'processor', title: 'The processor' }]} /></Row></Card>
    <Card title="Clean up"><Row title="Media nothing uses" note={!spare ? 'Files in the library that no song, service, theme, overlay, macro or media list mentions.' : spare.files.length ? `${spare.files.length} file${spare.files.length === 1 ? '' : 's'}, ${size(spare.bytes)}` : 'There is none.'}><button onClick={() => void run(call('unusedMedia').then(setSpare))}>Look</button></Row>
      {!!spare?.files.length && <><div className="files">{spare.files.map(f => <div key={f}>{f}</div>)}</div><button className="danger" onClick={() => { if (confirm(`Move ${spare.files.length} files to the ${BIN}? A backup or another computer that still uses them won't find them.`)) void run(call('trashUnused', spare.files).then(n => { say(`Moved ${n} files to the ${BIN}.`); setSpare(undefined); })); }}>Move them to the {BIN}</button></>}</Card></>;
}

function Kinds({ title, note, value, set, usual, from, keys }: { from: () => void; keys?: boolean; title: string; note: string; value: M.NamedColor[]; set: (l: M.NamedColor[]) => void; usual?: () => void }) {
  return <><p className="muted">{note}</p><div className="set-card">{value.map((v, i) => <div key={i + v.name} className="row"><ColorBox label={`${v.name} color`} alpha={false} value={v.color} set={color => set(value.map((x, k) => (k === i ? { ...x, color } : x)))} /><Name className="grow" label={`${title} name`} value={v.name} set={name => set(value.map((x, k) => (k === i ? { ...x, name } : x)))} />{keys && <input className="key" aria-label={`Key for ${v.name}`} placeholder="key" value={v.key ?? ''} onChange={() => {}} onKeyDown={e => { if (e.key === 'Tab') return; e.preventDefault(); const k = /^[a-z0-9]$/i.test(e.key) ? e.key.toUpperCase() : e.key === 'Backspace' || e.key === 'Delete' ? undefined : v.key; if (k !== v.key) set(value.map((x, n) => (n === i ? { ...x, key: k } : x))); }} />}<button className="quiet" aria-label={`Delete ${v.name}`} onClick={() => set(value.filter((_, k) => k !== i))}>✕</button></div>)}{!value.length && <p className="muted">None yet.</p>}</div>
    <div className="row"><button onClick={() => set([...value, { name: `${title} ${value.length + 1}`, color: M.hex('#8FD0C0')! }])}>Add</button><button onClick={from}>Add the ones in my songs</button>{usual && <button onClick={usual}>Put the original ones back</button>}</div></>;
}

const PATTERNS: { id: TestPicture['pattern']; title: string; uses: string }[] = [
  { id: 'grid', title: 'Grid and circle', uses: 'cs' }, { id: 'bars', title: 'Color bars', uses: '' }, { id: 'gray', title: 'Black to white', uses: '' }, { id: 'focus', title: 'Focus', uses: '' }, { id: 'words', title: 'Words at many sizes', uses: 'cbw' },
  { id: 'solid', title: 'One color', uses: 'c' }, { id: 'lines', title: 'Moving lines', uses: 'cbv' }, { id: 'sweep', title: 'Sweep', uses: 'csbv' }, { id: 'logo', title: 'Bouncing logo', uses: 'cbv' }, { id: 'sync', title: 'Sound and picture timing', uses: 'c' },
];
function TestPictures({ s }: { s: AppState }) {
  const t = s.test, set = (x: Partial<TestPicture>) => void call('setTest', { ...t, ...x }), p = PATTERNS.find(x => x.id === t.pattern)!, has = (k: string) => p.uses.includes(k), c = s.show.screens.find(x => x.id === t.screen) ?? s.show.screens[0], color = (label: string, v: string, to: (v: string) => void) => <Field label={label}><input type="color" aria-label={label} value={v} onChange={e => to(e.target.value)} /></Field>;
  return <><h3>Test pictures</h3><div className="set-card"><div className="row top-row"><div className="test-view" style={{ aspectRatio: `${c.width} / ${c.height}` }}><Pattern t={t} w={c.width} h={c.height} logo={s.show.logo?.path} /></div><div className="grow">
    <Field label="Picture"><Pick label="Test picture" value={t.pattern} set={pattern => set({ pattern })} options={PATTERNS} /></Field><Field label="On"><Pick label="Test screen" value={t.screen} set={screen => set({ screen })} options={[{ id: '', title: 'Every output' }, ...az(s.show.screens).map(x => ({ id: x.id, title: x.name }))]} /></Field>
    <div className="row">{has('c') && color('Color', t.color, color => set({ color }))}{has('b') && color('Behind', t.back, back => set({ back }))}{has('s') && <Field label="Spacing"><Num label="Grid spacing" value={t.spacing} min={8} max={960} set={spacing => set({ spacing })} /></Field>}</div>
    {has('v') && <Slider label="Speed" value={t.speed} min={0.1} max={4} reset={1} set={speed => set({ speed })} />}{has('w') && <Field label="Words"><input value={t.words} onChange={e => set({ words: e.target.value })} /></Field>}</div></div>
    <Switch title="Show the test picture" note={t.on ? 'It covers what is live. Turn it off before the service.' : 'It will cover what is live.'} on={t.on} set={on => set({ on })} /><Switch title="Show each output's name on it" on={t.names} set={names => set({ names })} /></div></>;
}
