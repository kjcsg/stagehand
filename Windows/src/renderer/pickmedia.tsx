// Choosing a picture or video by looking at it: a small picture of what is there now, and a browser of the whole library behind it.
import { useEffect, useRef, useState, type DragEvent, type HTMLAttributes, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import * as M from '../core/model.ts';
import { MAC } from '../core/platform.ts';
import { byName, ordered } from '../core/sort.ts';
import { bridge, call } from './bridge.ts';
import { cameras } from './feeds.tsx';
import { MediaInspector } from './inspector.tsx';
import { Dialog, message, Tabs } from './kit.tsx';
import { PlayMark } from './plays.tsx';
import { Media, mediaURL } from './slide.tsx';
import { useSort } from './sort.tsx';

type Kinds = readonly M.MediaKind[];
const ALL: Kinds = ['image', 'video', 'camera', 'ndi'], TABS = ['All', 'Pictures', 'Videos', 'Cameras'] as const, IN: Record<string, Kinds> = { All: ALL, Pictures: ['image', 'color'], Videos: ['video'], Cameras: ['camera', 'ndi'] };
const own = ({ folder, ...m }: M.MediaRef): M.MediaRef => ({ ...m, ...(folder && folder !== OTHER && folder !== PLUGGED ? { folder } : {}), id: M.uuid() });
const files = (e: DragEvent) => e.dataTransfer.types.includes('Files');
/** Brings dropped files into the library and gives back those that can be used here. Songs and other files are left alone. */
async function bringIn(e: DragEvent, kinds: Kinds): Promise<M.MediaRef[]> {
  const paths = [...e.dataTransfer.files].map(f => bridge.pathFor(f)).filter(p => kinds.includes(M.kindOfFile(p) as M.MediaKind));
  if (!paths.length) throw new Error(kinds.includes('video') ? 'Drop a picture or a video here.' : 'Drop a picture here.');
  const r = await call('addFiles', paths); if (!r.media.length) throw new Error(r.failed[0] ?? "That file couldn't be added.");
  return r.media;
}

/** Drawn once it has come near the part of the list on show: a library can have hundreds. A video plays while the pointer is on it. */
function Tile({ m, picked, choose }: { m: M.MediaRef; picked: boolean; choose: () => void }) {
  const ref = useRef<HTMLButtonElement>(null), [near, setNear] = useState(false), [over, setOver] = useState(false);
  useEffect(() => { const o = new IntersectionObserver(l => setNear(l.at(-1)!.isIntersecting), { root: ref.current!.closest('.browse-grid'), rootMargin: '300px 0px' }); o.observe(ref.current!); if (picked) ref.current!.scrollIntoView({ block: 'center' }); return () => o.disconnect(); }, []);
  return <button ref={ref} className="media-item" aria-pressed={picked} title={m.path} onClick={choose} onPointerEnter={() => setOver(true)} onPointerLeave={() => setOver(false)}>
    <span className="media-thumb">{near && <Media m={m} small live={false} />}{near && over && m.kind === 'video' && <video className="fill" src={mediaURL(m.path)} muted autoPlay loop playsInline />}<PlayMark l={[m]} /></span><span className="media-name">{M.mediaName(m)}</span></button>;
}

/** Pictures and videos the library has that aren't in the media list, looked for once wanted. */
export function useOther(show: M.ShowConfig, wanted = true): M.MediaRef[] {
  const [l, set] = useState<M.MediaRef[]>([]), n = show.media.length;
  useEffect(() => { if (!wanted) return; let live = true; void call('otherMedia').then(x => { if (live) set(x); }, () => {}); return () => { live = false; }; }, [wanted, n]);
  return l;
}
const OTHER = 'Not in the media list', PLUGGED = 'Plugged in now';
/** Cameras and capture cards on this computer that aren't in the media list yet. */
function usePlugged(show: M.ShowConfig, wanted: boolean): M.MediaRef[] {
  const [l, set] = useState<M.MediaRef[]>([]);
  useEffect(() => { if (!wanted) return; let live = true; const look = () => void cameras().then(c => { if (live) set(c.map(({ id, name }) => ({ id: `camera:${id}`, path: `camera:${id}`, kind: 'camera', name, device: name, loop: true, muted: true }))); }, () => {}); look(); navigator.mediaDevices.addEventListener('devicechange', look); return () => { live = false; navigator.mediaDevices.removeEventListener('devicechange', look); }; }, [wanted]);
  return l.filter(c => !show.media.some(m => m.path === c.path || (m.kind === 'camera' && m.device === c.device)));
}
/** The folder that was open last, for the next time. */
let last: string | undefined;
function Browser({ show, value, kinds, none, title, set, onClose }: { show: M.ShowConfig; value?: M.MediaRef; kinds: Kinds; none: string; title: string; set: (m: M.MediaRef | undefined) => void; onClose: () => void }) {
  const other = useOther(show), plugged = usePlugged(show, kinds.includes('camera')), all = [...show.media, ...plugged.map(m => ({ ...m, folder: PLUGGED })), ...other.map(m => ({ ...m, folder: OTHER }))].filter(m => kinds.includes(m.kind)), now = all.find(m => M.showsSame(m, value)) ?? all.find(m => m.path === value?.path);
  const by = useSort('media browser', { usual: 'az' }), folders = [...new Set(all.map(m => m.folder ?? ''))].sort((a, b) => Number(a === OTHER) - Number(b === OTHER) || Number(b === PLUGGED) - Number(a === PLUGGED) || Number(!a) - Number(!b) || byName(a, b));
  const [folder, setFolder] = useState<string | undefined>(now ? now.folder ?? '' : value?.path ? undefined : last !== undefined && folders.includes(last) ? last : undefined), [find, setFind] = useState(''), [tab, setTab] = useState<(typeof TABS)[number]>('All'), [error, setError] = useState(''), [over, setOver] = useState(false);
  const words = find.toLowerCase().split(/\s+/).filter(Boolean), open = (f?: string) => { last = f; setFolder(f); setFind(''); };
  const shown = by.sort(all.filter(m => IN[tab].includes(m.kind) && (words.length ? words.every(w => `${M.mediaName(m)} ${m.path.split(/[\\/]/).pop()} ${m.folder ?? ''}`.toLowerCase().includes(w)) : folder === undefined || (m.folder ?? '') === folder)), M.mediaName);
  const take = (m?: M.MediaRef) => { set(m && own(m)); onClose(); };
  const came = (l: M.MediaRef[]) => { const m = l.find(x => kinds.includes(x.kind)); if (l.length === 1 && m) return take(m); if (l.length) { setTab('All'); by.set('new'); open(undefined); } };
  const tabs = TABS.filter(t => t === 'All' || all.some(m => IN[t].includes(m.kind)));
  return createPortal(<div onKeyDown={e => e.stopPropagation()} onDragOver={e => { if (files(e)) { e.preventDefault(); e.stopPropagation(); setOver(true); } }} onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false); }} onDrop={e => { e.preventDefault(); e.stopPropagation(); setOver(false); setError(''); void bringIn(e, kinds).then(came, x => setError(message(x))); }}>
    <Dialog title={title} size="wide" onClose={onClose} footer={<><button onClick={() => void call('addMedia').then(came, x => setError(message(x)))}>Add from this computer…</button><span className="grow muted">{error ? <span className="error">{error}</span> : 'Click one to use it, or drop files here.'}</span><button onClick={() => take()}>{none}</button><button onClick={onClose}>Cancel</button></>}>
      <div className={`browse ${over ? 'takes' : ''}`}>
        <div className="browse-folders list"><button className={folder === undefined && !words.length ? 'picked' : ''} onClick={() => open(undefined)}>Everything<small>{all.length}</small></button>{folders.map(f => <button key={f} className={folder === f && !words.length ? 'picked' : ''} onClick={() => open(f)}><span className="name" title={f}>{f || 'No folder'}</span><small>{all.filter(m => (m.folder ?? '') === f).length}</small></button>)}</div>
        <div className="browse-main"><div className="row"><input autoFocus data-first type="search" className="grow" placeholder="Find in every folder" aria-label="Find media" value={find} onChange={e => setFind(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && words.length && shown[0]) { e.preventDefault(); take(shown[0]); } }} />{tabs.length > 2 && <Tabs value={tab} set={setTab} options={tabs} />}{by.button}</div>
          <div className="browse-grid">{shown.map(m => <Tile key={m.id} m={m} picked={m === now} choose={() => take(m)} />)}{!shown.length && <p className="muted">{words.length ? 'Nothing found.' : 'Nothing here yet. Add files, or drop them here.'}</p>}</div></div>
      </div></Dialog></div>, document.body);
}

/** `settings` says where the media is, and gives it a button for how it fits, plays and looks there. */
const DRAG = 'text/layer-media';
/** What a layer needs so its media can be dropped on it from another one. They trade places when both have some; with Ctrl (Option on a Mac) it is copied. */
export function useLayerDrag(media: (layer: string) => M.MediaRef | undefined, put: (changes: Record<string, M.MediaRef | undefined>) => void) {
  const [from, setFrom] = useState<string>(), [over, setOver] = useState<string>(), copies = (e: DragEvent) => (MAC ? e.altKey : e.ctrlKey), ours = (e: DragEvent) => !!from && e.dataTransfer.types.includes(DRAG);
  return {
    onto: (id: string) => ({ 'data-takes': (over === id && from !== id) || undefined,
      onDragOver: (e: DragEvent) => { if (!ours(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = copies(e) ? 'copy' : 'move'; setOver(id); },
      onDragLeave: (e: DragEvent<HTMLElement>) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(o => (o === id ? undefined : o)); },
      onDrop: (e: DragEvent) => { if (!ours(e)) return; e.preventDefault(); const m = media(from!); setOver(undefined); setFrom(undefined); if (m && from !== id) put(copies(e) ? { [id]: { ...structuredClone(m), id: M.uuid() } } : { [from!]: media(id), [id]: m }); } }),
    lift: (id: string) => ({ draggable: true, onDragStart: (e: DragEvent<HTMLElement>) => { e.dataTransfer.setData(DRAG, id); e.dataTransfer.effectAllowed = 'copyMove'; e.dataTransfer.setDragImage(e.currentTarget, 20, 20); setFrom(id); }, onDragEnd: () => { setFrom(undefined); setOver(undefined); } }),
  };
}
export function MediaPicker({ lift, show, value, set, none = 'None', kinds = ALL, title = 'Choose a picture or video', settings, children }: { /** Makes it something that can be dragged to another layer. */ lift?: HTMLAttributes<HTMLDivElement>; show: M.ShowConfig; value?: M.MediaRef; set: (m: M.MediaRef | undefined) => void; none?: string; kinds?: Kinds; title?: string; settings?: string; children?: ReactNode }) {
  const [open, setOpen] = useState(false), [look, setLook] = useState(false), [over, setOver] = useState(false), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  return <div className="slot-box"><div {...(value && lift)} className={`slot ${over ? 'takes' : ''}`} onDragOver={e => { if (files(e)) { e.preventDefault(); e.stopPropagation(); setOver(true); } }} onDragLeave={() => setOver(false)}
    onDrop={e => { if (!files(e)) return; e.preventDefault(); e.stopPropagation(); setOver(false); setError(''); setBusy(true); void bringIn(e, kinds).then(l => set(own(l[0])), x => setError(message(x))).finally(() => setBusy(false)); }}>
    <button type="button" className="slot-pick" title={value ? `${M.mediaName(value)}: click to change it, or drop a file here${lift ? '. Drag it to move it to another layer' : ''}` : 'Click to choose, or drop a file here'} aria-label={value ? M.mediaName(value) : none} onClick={() => setOpen(true)}><span className="media-thumb">{value ? <Media m={value} small live={false} /> : <i>+</i>}</span><span className="slot-name">{busy ? 'Adding…' : value ? M.mediaName(value) : none}</span></button>
    {value && settings && <button type="button" className="quiet" title="How it fits, plays and looks" onClick={() => setLook(true)}>⚙</button>}{children}{value && <button type="button" className="quiet" title="Take it off" aria-label="Take it off" onClick={() => set(undefined)}>✕</button>}</div>
    {error && <small className="error">{error}</small>}
    {open && <Browser show={show} value={value} kinds={kinds} none={none} title={title} set={set} onClose={() => setOpen(false)} />}
    {look && value && settings && createPortal(<div onKeyDown={e => e.stopPropagation()}><MediaInspector m={value} show={show} where={settings} set={set} onClose={() => setLook(false)} /></div>, document.body)}</div>;
}
