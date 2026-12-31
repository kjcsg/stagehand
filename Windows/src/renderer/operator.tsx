// The operator's window: services and library on the left, slides in the middle, what is live on the right.
import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent, type MouseEvent } from 'react';
import { createRoot } from 'react-dom/client';
import './canvas.css';
import './operator.css';
import * as M from '../core/model.ts';
import { themeFor } from '../core/view.ts';
import type { AppState } from '../core/api.ts';
import { bridge, call } from './bridge.ts';
import { Canvas, Slide } from './slide.tsx';
import { apply, Menu, perform, type MenuItem } from './kit.tsx';
import { Details, EditSlide, EditWords, NewSong, Screens, Scripture, Themes } from './dialogs.tsx';
import { Clears, Looks, Monitor, Music, Tools } from './panels.tsx';

type Modal = 'new' | 'bible' | 'words' | 'details' | 'themes' | 'screens' | { slide: string };
/** What is open in the middle, and its place in a service when it was opened from one. */
interface Sel { pid: string; playlist?: string; item?: string }

const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement || (t instanceof HTMLInputElement && !['checkbox', 'range', 'button', 'color'].includes(t.type)));

function App() {
  const [s, setS] = useState<AppState>(), [playlistID, setPlaylist] = useState<string>(), [sel, setSel] = useState<Sel>(), [modal, setModal] = useState<Modal>(), [find, setFind] = useState('');
  const [menu, setMenu] = useState<{ at: { x: number; y: number }; items: MenuItem[] }>(), [toast, setToast] = useState(''), [size, setSize] = useState(() => Number(localStorage.getItem('thumb')) || 230);
  const state = useRef(s), said = useRef<ReturnType<typeof setTimeout>>(undefined), findBox = useRef<HTMLInputElement>(null);
  state.current = s;
  const say = useCallback((t: string) => { setToast(t); clearTimeout(said.current); said.current = setTimeout(() => setToast(''), 9000); }, []);
  const doMenu = useRef((_: string) => {});

  useEffect(() => {
    const off = bridge.onPatch(p => { if (p.menu) doMenu.current(p.menu); else setS(x => (x ? apply(x, p) : x)); });
    void call('state').then(x => {
      setS(x);
      // Opens on the next service coming up, else the latest.
      const day = new Date(); day.setHours(0, 0, 0, 0);
      const dated = x.show.playlists.filter(p => p.date).sort((a, b) => a.date!.localeCompare(b.date!));
      setPlaylist((dated.find(p => new Date(p.date!) >= day) ?? dated.at(-1) ?? x.show.playlists.at(-1))?.id);
    });
    return off;
  }, []);
  useEffect(() => localStorage.setItem('thumb', String(size)), [size]);

  const pl = s?.show.playlists.find(p => p.id === playlistID), p = s?.presentations.find(x => x.id === sel?.pid), live = s?.live.slide, ann = s?.live.announcement;

  /** Opens a presentation in the middle; Next starts it when nothing is live. */
  const open = useCallback((next?: Sel) => {
    setSel(next);
    const x = state.current, list = x?.show.playlists.find(q => q.id === next?.playlist), i = list?.items.findIndex(q => q.id === next?.item) ?? -1;
    void call('focus', next && { presentationID: next.pid, index: 0, ...(i >= 0 ? { playlistID: next.playlist, itemIndex: i } : {}) });
  }, []);

  // When the live song moves on to the next one and the middle was showing the live one, the middle follows.
  const wasLive = useRef<string>(undefined);
  useEffect(() => {
    if (!s) return;
    const before = wasLive.current;
    wasLive.current = live?.presentationID;
    if (!live || live.presentationID === before || (sel && sel.pid !== before)) return;
    const list = s.show.playlists.find(q => q.id === live.playlistID);
    setSel({ pid: live.presentationID, playlist: list?.id, item: list?.items[live.itemIndex ?? -1]?.id });
  }, [live?.presentationID]);

  const importSongs = async () => {
    const r = await call('importSongs').catch(e => { say(String(e)); return undefined; });
    if (r) report(r);
  };
  const report = (r: { added: string[]; failed: string[] }) => {
    if (r.added.length) open({ pid: r.added[0] });
    const n = r.added.length, parts = [n && `Added ${n} presentation${n === 1 ? '' : 's'}.`, r.failed.length && `${r.failed.length} couldn't be added: ${r.failed.slice(0, 3).join('; ')}`];
    if (parts.some(Boolean)) say(parts.filter(Boolean).join(' '));
  };
  doMenu.current = what => {
    if (what === 'import') void importSongs();
    else if (what === 'undo' || what === 'redo') { if (typing(document.activeElement)) document.execCommand(what); else void call(what); }
    else setModal(what as Modal);
  };

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (/^F[1-6]$/.test(e.key)) {
        // Clearing works from anywhere, even in a dialog.
        e.preventDefault();
        return perform(e.key === 'F1' ? { clearAll: {} } : { clear: { _0: M.LAYERS[6 - Number(e.key[1])].id } });
      }
      if (document.querySelector('dialog[open], .menu')) return;
      if (e.ctrlKey && !e.altKey) {
        const k = e.key.toLowerCase();
        if (k === 'f') { e.preventDefault(); findBox.current?.select(); }
        if (!typing(e.target) && (k === 'z' || k === 'y')) { e.preventDefault(); void call(k === 'y' || e.shiftKey ? 'redo' : 'undo'); }
        if (!typing(e.target) && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { e.preventDefault(); perform(e.key === 'ArrowDown' ? { nextItem: {} } : { previousItem: {} }); }
        return;
      }
      if (typing(e.target) || e.altKey) return;
      if (['ArrowRight', 'ArrowDown', 'PageDown', ' '].includes(e.key)) { e.preventDefault(); if (!e.repeat) perform({ next: {} }); }
      if (['ArrowLeft', 'ArrowUp', 'PageUp'].includes(e.key)) { e.preventDefault(); if (!e.repeat) perform({ previous: {} }); }
    };
    // A button that was clicked would take the space bar for itself.
    const up = (e: globalThis.MouseEvent) => { const b = (e.target as HTMLElement).closest?.('button'); if (b && !b.closest('dialog, .menu')) b.blur(); };
    addEventListener('keydown', down); addEventListener('mouseup', up);
    return () => { removeEventListener('keydown', down); removeEventListener('mouseup', up); };
  }, []);

  const shown = useMemo(() => {
    const words = find.toLowerCase().trim().split(/\s+/).filter(Boolean);
    if (!s || !words.length) return s?.presentations ?? [];
    const hit = (t: string) => words.every(w => t.includes(w));
    const byName = s.presentations.filter(x => hit(x.name.toLowerCase()));
    return [...byName, ...s.presentations.filter(x => !byName.includes(x) && hit(`${x.name} ${x.ccli.author} ${x.groups.flatMap(g => g.slides.map(M.plainText)).join(' ')}`.toLowerCase()))];
  }, [s?.presentations, find]);

  if (!s) return null;
  const popup = (e: MouseEvent, items: MenuItem[]) => { e.preventDefault(); e.stopPropagation(); setMenu({ at: { x: e.clientX, y: e.clientY }, items }); };
  const setPlaylists = (playlists: M.Playlist[]) => call('editShow', { playlists });
  const editItems = (f: (i: M.PlaylistItem[]) => M.PlaylistItem[]) => pl && void setPlaylists(s.show.playlists.map(x => (x.id === pl.id ? { ...x, items: f(x.items) } : x)));
  const addTo = (pid: string, at?: number) => editItems(i => { const n = [...i]; n.splice(at ?? n.length, 0, M.itemFor(pid)); return n; });
  const drop = (e: DragEvent, at: number) => {
    const from = e.dataTransfer.getData('text/item'), pid = e.dataTransfer.getData('text/pid');
    if (!from && !pid) return;
    e.preventDefault(); e.stopPropagation();
    if (pid) return addTo(pid, at);
    editItems(items => { const i = items.findIndex(x => x.id === from); if (i < 0) return items; const n = [...items], [m] = n.splice(i, 1); n.splice(at > i ? at - 1 : at, 0, m); return n; });
  };
  const fire = (index: number) => {
    const item = pl && sel?.playlist === pl.id ? pl.items.findIndex(x => x.id === sel.item) : -1;
    perform(item >= 0 ? { triggerPlaylistItem: { playlist: pl!.id, item, slide: index } } : { triggerSlide: { presentation: sel!.pid, index } });
  };
  const newPlaylist = () => {
    const d = new Date(); d.setDate(d.getDate() + ((7 - d.getDay()) % 7 || 7)); d.setHours(10, 0, 0, 0);
    const n: M.Playlist = { id: M.uuid(), name: d.toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' }), date: M.isoDate(d), items: ['Pre-service', 'Worship', 'Message', 'Response'].map(M.header) };
    void setPlaylists([...s.show.playlists, n]); setPlaylist(n.id);
  };
  const editSlides = (f: (slides: M.Slide[]) => M.Slide[], groupID: string) => p && void call('update', { ...p, groups: p.groups.map(g => (g.id === groupID ? { ...g, slides: f(g.slides) } : g)) });
  const remove = (x: M.Presentation) => { if (confirm(`Delete "${x.name}" from the library? It also comes out of every service.`)) { void call('remove', x.id); if (sel?.pid === x.id) setSel(undefined); } };
  const slides = p ? M.ordered(p) : [], theme = p && themeFor(s.show, p), problem = s.library.problems.at(-1);
  const isLive = (i: number) => (live?.presentationID === p?.id && live?.index === i) || (ann?.presentationID === p?.id && ann?.index === i);

  return <div className="app" onDragOver={e => { if (e.dataTransfer.types.includes('Files')) e.preventDefault(); }} onDrop={e => {
    if (!e.dataTransfer.files.length) return;
    e.preventDefault();
    void call('addFiles', [...e.dataTransfer.files].map(f => bridge.pathFor(f))).then(report, x => say(String(x)));
  }}>
    <header className="top"><strong>Church Screens</strong>
      <button onClick={() => setModal('new')}>New song</button><button onClick={importSongs}>Import</button><button onClick={() => setModal('bible')}>Scripture</button><button onClick={() => setModal('themes')}>Themes</button>
      <span className="grow" />
      <button disabled={!s.canUndo} onClick={() => void call('undo')}>Undo</button><button disabled={!s.canRedo} onClick={() => void call('redo')}>Redo</button>
      <button className={s.outputs.some(o => o.open) ? 'on-air' : ''} onClick={() => setModal('screens')}>{s.outputs.some(o => o.open) ? `Screens: ${s.outputs.filter(o => o.open).length} on` : 'Screens'}</button></header>
    {(s.library.readOnly || problem) && <div className={s.library.readOnly ? 'banner bad' : 'banner'} role="status">{s.library.readOnly && 'Changes are not being saved: this library was opened without saving. '}{problem}</div>}

    <aside className="left"><section className="service"><div className="row bar"><select aria-label="Service" value={pl?.id ?? ''} onChange={e => setPlaylist(e.target.value)}>{!pl && <option value="">No service</option>}{[...s.show.playlists].reverse().map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
      <button onClick={newPlaylist} title="New service">+</button>
      <button disabled={!pl} aria-label="Service options" onClick={e => popup(e, [
        { title: 'Add a heading', run: () => editItems(i => [...i, M.header('New heading')]) },
        { title: 'Copy to a new service', run: () => { const n = { ...structuredClone(pl!), id: M.uuid(), name: pl!.name + ' copy' }; n.items.forEach(i => { i.id = M.uuid(); }); void setPlaylists([...s.show.playlists, n]); setPlaylist(n.id); } },
        { title: 'Delete this service', danger: true, run: () => { if (confirm(`Delete the service "${pl!.name}"? Its songs stay in the library.`)) { const left = s.show.playlists.filter(x => x.id !== pl!.id); void setPlaylists(left); setPlaylist(left.at(-1)?.id); } } }])}>⋯</button></div>
      {pl && <input className="plain service-name" aria-label="Service name" key={pl.id + pl.name} defaultValue={pl.name} onBlur={e => { const name = e.target.value.trim(); if (name && name !== pl.name) void setPlaylists(s.show.playlists.map(x => (x.id === pl.id ? { ...x, name } : x))); }} />}
      <ol className="list" data-testid="service" onDragOver={e => e.preventDefault()} onDrop={e => drop(e, pl?.items.length ?? 0)}>{pl?.items.map((i, n) => {
        const pid = i.kind.presentation?._0, x = s.presentations.find(y => y.id === pid), title = i.kind.header?._0 ?? i.kind.placeholder?._0;
        const onAir = (live?.playlistID === pl.id && live.itemIndex === n) || (ann?.playlistID === pl.id && ann.itemIndex === n), out = { title: 'Take out of the service', danger: true, run: () => editItems(l => l.filter(y => y.id !== i.id)) };
        const drag = { draggable: true, onDragStart: (e: DragEvent) => e.dataTransfer.setData('text/item', i.id), onDragOver: (e: DragEvent) => e.preventDefault(), onDrop: (e: DragEvent) => drop(e, n) };
        if (title !== undefined) return <li key={i.id} {...drag} className="heading" onContextMenu={e => popup(e, [out])}><input className="plain" aria-label="Heading" defaultValue={title} key={title} onBlur={e => { const v = e.target.value.trim(); if (v && v !== title) editItems(l => l.map(y => (y.id === i.id ? { ...y, kind: i.kind.header ? { header: { _0: v } } : { placeholder: { _0: v } } } : y))); }} /></li>;
        if (i.kind.media) return <li key={i.id} {...drag} onContextMenu={e => popup(e, [out])}><button onClick={() => perform({ triggerPlaylistItem: { playlist: pl.id, item: n, slide: 0 } })}>▶ {M.mediaName(i.kind.media._0)}</button></li>;
        return <li key={i.id} {...drag} onContextMenu={e => popup(e, [out])}><button className={`${sel?.item === i.id ? 'picked' : ''} ${onAir ? 'live' : ''}`} disabled={!x} onClick={() => open({ pid: pid!, playlist: pl.id, item: i.id })}>{i.label ?? x?.name ?? 'Missing presentation'}</button></li>;
      })}</ol></section>
      <section className="library"><input ref={findBox} type="search" placeholder="Find a song or its words (Ctrl+F)" aria-label="Find" value={find} onChange={e => setFind(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && shown[0]) { open({ pid: shown[0].id }); e.currentTarget.blur(); } if (e.key === 'Escape') { setFind(''); e.currentTarget.blur(); } }} />
        <div className="list" data-testid="library">{(find ? [{ id: 'all', plural: `${shown.length} found` }] : M.KINDS).map(k => { const of = find ? shown : shown.filter(x => x.kind === k.id); return of.length > 0 && <div key={k.id}><h3>{k.plural}</h3>{of.map(x => <button key={x.id} draggable onDragStart={e => e.dataTransfer.setData('text/pid', x.id)}
          className={`${sel?.pid === x.id && !sel.item ? 'picked' : ''} ${live?.presentationID === x.id || ann?.presentationID === x.id ? 'live' : ''}`} onClick={() => open({ pid: x.id })} onDoubleClick={() => addTo(x.id)} title="Double-click to add to the service"
          onContextMenu={e => popup(e, [{ title: 'Add to the service', run: () => addTo(x.id), off: !pl }, { title: 'Duplicate', run: () => { const c = M.presentation({ ...structuredClone(x), id: M.uuid(), name: x.name + ' copy' }); void call('update', c).then(() => open({ pid: c.id })); } }, { title: 'Delete', danger: true, run: () => remove(x) }])}>{x.name}</button>)}</div>; })}</div></section></aside>

    <main>{p && theme ? <><div className="row bar"><h1>{p.name}</h1><button onClick={() => setModal('words')}>Edit words</button><button onClick={() => setModal('details')}>Details</button>
      {p.arrangements.length > 0 && <select aria-label="Arrangement" value={p.arrangementID ?? ''} onChange={e => void call('update', { ...p, arrangementID: e.target.value || undefined })}><option value="">Sections as written</option>{p.arrangements.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}</select>}
      <span className="grow" /><input type="range" aria-label="Slide size" min={150} max={420} value={size} onChange={e => setSize(Number(e.target.value))} /></div>
      <div className="grid" data-testid="slides" style={{ gridTemplateColumns: `repeat(auto-fill, minmax(${size}px, 1fr))` }}>{slides.map(x => <Thumb key={`${x.index}-${x.slide.id}`} x={x} theme={theme} live={isLive(x.index)} fire={fire} edit={() => setModal({ slide: x.slide.id })} menu={e => popup(e, [
        { title: 'Edit slide…', run: () => setModal({ slide: x.slide.id }) }, { title: x.slide.enabled ? 'Skip this slide' : 'Use this slide', run: () => editSlides(l => l.map(y => (y.id === x.slide.id ? { ...y, enabled: !y.enabled } : y)), x.group.id) },
        { title: 'Add a blank slide after', run: () => editSlides(l => l.flatMap(y => (y.id === x.slide.id ? [y, M.slide({ label: 'Blank' })] : [y])), x.group.id) },
        { title: 'Duplicate', run: () => editSlides(l => l.flatMap(y => (y.id === x.slide.id ? [y, { ...structuredClone(y), id: M.uuid() }] : [y])), x.group.id) },
        { title: 'Delete slide', danger: true, run: () => editSlides(l => l.filter(y => y.id !== x.slide.id), x.group.id) }])} />)}</div></>
      : <div className="empty"><h1>Pick a song or service item</h1><p>Click a slide to put it live. Space or the right arrow goes to the next slide, F3 clears the slide, F1 clears everything.</p></div>}</main>

    <aside className="right"><Monitor s={s} /><Clears s={s} /><Looks s={s} /><Tools s={s} menu={popup} toast={say} /></aside>
    <Music m={s.live.audio} paused={s.live.audioPaused} />
    {modal === 'new' && <NewSong onClose={() => setModal(undefined)} onMade={pid => { setModal(undefined); open({ pid }); }} />}
    {modal === 'bible' && <Scripture s={s} onClose={() => setModal(undefined)} onMade={pid => { setModal(undefined); open({ pid }); }} />}
    {modal === 'themes' && <Themes s={s} onClose={() => setModal(undefined)} />}
    {modal === 'screens' && <Screens s={s} onClose={() => setModal(undefined)} />}
    {modal === 'words' && p && <EditWords p={p} onClose={() => setModal(undefined)} />}
    {modal === 'details' && p && <Details s={s} p={p} onClose={() => setModal(undefined)} />}
    {typeof modal === 'object' && p && <EditSlide s={s} p={p} slideID={modal.slide} onClose={() => setModal(undefined)} />}
    {menu && <Menu {...menu} close={() => setMenu(undefined)} />}
    {toast && <div className="toast" role="status">{toast}<button className="quiet" aria-label="Dismiss" onClick={() => setToast('')}>✕</button></div>}
  </div>;
}

function Thumb({ x, theme, live, fire, edit, menu }: { x: M.PlaySlide; theme: M.Theme; live: boolean; fire: (i: number) => void; edit: () => void; menu: (e: MouseEvent) => void }) {
  const ref = useRef<HTMLButtonElement>(null), s = x.slide;
  useEffect(() => { if (live) ref.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, [live]);
  return <button ref={ref} className={`slide ${live ? 'live' : ''} ${s.enabled ? '' : 'off'}`} aria-label={`${x.group.name}, slide ${x.index + 1}`} onClick={e => { if (e.ctrlKey) edit(); else fire(x.index); }} onContextMenu={menu}>
    <span className="thumb"><Canvas><Slide slide={s} theme={theme} slideMedia /></Canvas></span>
    <span className="slide-foot" style={{ background: M.css(x.group.color) }}><b>{x.index + 1}</b> {x.slideIndex === 0 ? x.group.name : ''}<span className="grow" />{s.label}{s.media ? ' ▣' : ''}{s.actions.length ? ' ⚡' : ''}{s.autoAdvance !== undefined ? ` ${s.autoAdvance}s` : ''}</span></button>;
}

createRoot(document.getElementById('root')!).render(<App />);
