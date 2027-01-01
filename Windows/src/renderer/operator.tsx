// The operator's window: services and library on the left, slides in the middle, what is live on the right.
import { usePlugins } from '../core/plugins.ts';
import { command, copies, CTRL, MAC } from '../core/platform.ts';
import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent, type MouseEvent } from 'react';
import { createRoot } from 'react-dom/client';
import './canvas.css';
import './operator.css';
import { ClockOf } from './things.tsx';
import * as M from '../core/model.ts';
import type { AppState, Patch } from '../core/api.ts';
import { actionMenu, describe } from './actions.tsx';
import { typesItself, undoHere } from './undo.tsx';
import { stepsOf } from '../core/view.ts';
import { mixOf } from '../core/mix.ts';
import { bridge, call, turnedNow } from './bridge.ts';
import { moved, pasted, taken, type SlideRef, type Spot } from '../core/slides.ts';
import { AgainBanner, CheckWindow } from './check.tsx';
import { TrialBanner } from './setup.tsx';
import { UpdateNotice } from './update.tsx';
import { easeOff, lookAgain, prepare, useReady } from './ready.ts';
import { Block, dark, LostMark, sideOf, type BlockActions } from './block.tsx';
import { ChordsTab } from './chords.tsx';
import { Details, NewSong, Scripture, Themes } from './dialogs.tsx';
import { Editor } from './editor.tsx';
import { AIWindow } from './ai.tsx';
import { WordsTab } from './flow.tsx';
import { apply, Ask, editShow, Menu, message, Name, perform, Tabs, themeFolders, type MenuItem } from './kit.tsx';
import { Clears, Looks, Monitor, Clicks, Music, OutputsMenu, Tools } from './panels.tsx';
import { PlanImport } from './planimport.tsx';
import { ProImport } from './proimport.tsx';
import { folderOrder, useSort } from './sort.tsx';
import { az, ordered } from '../core/sort.ts';
import { nextName } from '../core/names.ts';
import { Divider, useSizes } from './divider.tsx';
import { StageEditor } from './stage.tsx';
import { OutputsAway } from './away.tsx';
import { Looks as LooksWindow, Outputs } from './windows.tsx';
import { openMIDI } from './midi.ts';
import { Settings } from './settings.tsx';
import { TransitionBar } from './transitions.tsx';
import { slideForKey } from '../core/keys.ts';

type Modal = 'check' | 'new' | 'plan' | 'bible' | 'details' | 'themes' | 'pro' | { slide: string } | { stage?: string };
type Loose = 'screens' | 'looks' | 'settings' | 'ai';
/** What the lower left lists: a folder of the library or a service. */
type Place = { folder: string } | { service: string };
const lastPlace = (): Place | undefined => { try { return (JSON.parse(localStorage.getItem('place') ?? 'null') as Place | null) ?? undefined; } catch { return undefined; } };
const VIEWS = ['Slides', 'Words', 'Chords'] as const;
const COLORS = ['#7D93AB', '#5B8DB8', '#4FA3A5', '#6FA96B', '#A9A24C', '#C98B4A', '#B9605B', '#A8628F', '#7F6BB0', '#8B939C'];
const colors = (set: (c?: M.RGBA) => void, now?: M.RGBA): MenuItem[] => [{ title: 'None', on: !now, run: () => set(undefined) }, ...['Slate', 'Blue', 'Teal', 'Green', 'Olive', 'Orange', 'Red', 'Plum', 'Purple', 'Gray'].map((title, i) => ({ title, color: M.hex(COLORS[i])!, on: !!now && M.toHex(now) === COLORS[i], run: () => set(M.hex(COLORS[i])!) }))];

/** What is open in the middle, and its place in a service when it was opened from one. */
interface Sel { pid: string; playlist?: string; item?: string }

const ViewButtons = ({ set }: { set: (v: 'Words' | 'Chords') => void }) => <><button className="quiet" onClick={() => set('Words')}>Words</button><button className="quiet" onClick={() => set('Chords')}>Chords</button></>;

const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement || (t instanceof HTMLInputElement && !['checkbox', 'range', 'button', 'color'].includes(t.type)));

function App() {
  const [s, setS] = useState<AppState>(), [place, setPlace] = useState<Place>({ folder: 'Songs' }), [sel, setSel] = useState<Sel>(), [modal, setModal] = useState<Modal>(), [find, setFind] = useState('');
  const [menu, setMenu] = useState<{ at: { x: number; y: number }; items: MenuItem[] }>(), [toast, setToast] = useState(''), [size, setSize] = useState(() => Number(localStorage.getItem('thumb')) || 230);
  const [page, setPage] = useState<string>(), [loose, setLoose] = useState<Loose[]>([]), [preview, setPreview] = useState(() => localStorage.getItem('preview') ?? undefined), [view, setView] = useState<(typeof VIEWS)[number]>('Slides'), [ask, setAsk] = useState<{ title: string; start?: string; label?: string; ok: (v: string) => void }>(), [shut, setShut] = useState<string[]>([]);
  const [pane, setPane] = useState<'left' | 'middle' | 'right'>('left'), show = (w: Loose) => setLoose(l => (l.includes(w) ? l : [...l, w])), hide = (w: Loose) => setLoose(l => l.filter(x => x !== w));
  const folderSort = useSort('folders'), songSort = useSort('songs', { usual: 'az', date: 'by last change' }), serviceSort = useSort('services', { date: 'by its date' });
  const state = useRef(s), said = useRef<ReturnType<typeof setTimeout>>(undefined), findBox = useRef<HTMLInputElement>(null);
  state.current = s;
  const say = useCallback((t: string) => { setToast(t); clearTimeout(said.current); said.current = setTimeout(() => setToast(''), 9000); }, []);
  /** The item to bring into view, when it was picked somewhere other than in the middle. */
  const goTo = useRef<string>(undefined), middle = useRef<HTMLDivElement>(null);
  const sizes = useSizes(), doMenu = useRef((_: string) => {}), jump = useRef((_: string): boolean => false), clip = useRef((_: 'c' | 'v'): boolean => false), copied = useRef<M.PlaylistItem>(undefined), copiedSlides = useRef<M.Slide[]>(undefined), [chosen, setChosen] = useState<SlideRef[]>([]), lastPick = useRef<SlideRef>(undefined);

  useEffect(() => {
    const off = bridge.onPatch(p => { if (p.say) say(p.say); if (p.menu) doMenu.current(p.menu); else setS(x => (x ? apply(x, p) : x)); if (p.plugins) usePlugins(p.plugins); });
    void call('state').then(x => {
      setS(x); usePlugins(x.plugins);
      // Opens where it was left. The first time, on the next service coming up, else the latest.
      const was = lastPlace(); if (was && ('service' in was ? x.show.playlists.some(p => p.id === was.service) : x.presentations.some(p => M.folderOf(p) === was.folder) || x.show.folders?.includes(was.folder))) return setPlace(was);
      const day = new Date(); day.setHours(0, 0, 0, 0);
      const dated = x.show.playlists.filter(p => p.date).sort((a, b) => a.date!.localeCompare(b.date!));
      const next = dated.find(p => new Date(p.date!) >= day) ?? dated.at(-1) ?? x.show.playlists.at(-1);
      if (next) setPlace({ service: next.id });
    });
    return off;
  }, []);
  const clock = useMemo(() => ({ timers: s?.show.timers.map(def => ({ def, run: s.live.timers[def.id] })) ?? [], serviceTimes: s?.show.serviceTimes ?? [] }), [s?.show.timers, s?.live.timers, s?.show.serviceTimes]);
  const midi = s?.prefs.control?.midi;
  useEffect(() => void openMIDI(!!midi?.on, midi?.skip ?? []), [!!midi?.on, midi?.skip?.join('|')]);
  useEffect(() => localStorage.setItem('thumb', String(size)), [size]);
  useEffect(() => { if (s) { localStorage.setItem('place', JSON.stringify(place)); document.querySelector('.tree .picked')?.scrollIntoView({ block: 'nearest' }); } }, [place, !s]);
  useEffect(() => { if (preview) localStorage.setItem('preview', preview); }, [preview]);

  const pl = 'service' in place ? s?.show.playlists.find(p => p.id === place.service) : undefined, p = s?.presentations.find(x => x.id === sel?.pid), live = s?.live.slide, ann = s?.live.announcement;

  /** Opens a presentation in the middle; Next starts it when nothing is live. */
  const open = useCallback((next?: Sel, here = false) => {
    if (!here) { goTo.current = next?.item ?? next?.pid; setChosen([]); }
    setSel(next); if (next) setPane('middle');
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
    goTo.current = list?.items[live.itemIndex ?? -1]?.id;
    setSel({ pid: live.presentationID, playlist: list?.id, item: list?.items[live.itemIndex ?? -1]?.id });
  }, [live?.presentationID]);

  useEffect(() => { const id = goTo.current; goTo.current = undefined; if (id) middle.current?.querySelector(`[data-item="${id}"]`)?.scrollIntoView({ block: 'start' }); });

  // A part of the window that was hidden couldn't be moved to its place.
  useEffect(() => { if (pane !== 'middle' || !sel || !s?.web) return; const t = setTimeout(() => middle.current?.querySelector(`[data-item="${sel.item ?? sel.pid}"]`)?.scrollIntoView({ block: 'start' }), 60); return () => clearTimeout(t); }, [pane]);

  const importSongs = async () => {
    const r = await call('importSongs').catch(e => { say(message(e)); return undefined; });
    if (r) report(r);
  };
  const report = (r: { added: string[]; failed: string[] }) => {
    if (r.added.length) open({ pid: r.added[0] });
    const n = r.added.length, parts = [n && `Added ${n} presentation${n === 1 ? '' : 's'}.`, r.failed.length && `${r.failed.length} couldn't be added: ${r.failed.slice(0, 3).join('; ')}`];
    if (parts.some(Boolean)) say(parts.filter(Boolean).join(' '));
  };
  const came = (s as Patch | undefined)?.arrived; useEffect(() => { if (came) report(came); }, [came]);
  // Everything's small pictures are made ahead of time, a moment after the library opens or changes.
  const openList = s && 'service' in place ? s.show.playlists.find(q => q.id === place.service) : undefined;
  // On a web page that would fetch the whole library over the network, so there they are made as they come into view.
  useEffect(() => { if (!s || s.web) return; const t = setTimeout(() => prepare(s.show, s.presentations, openList), 1500); return () => clearTimeout(t); }, [s?.show, s?.presentations, openList?.id]);
  const playing = !!s && ([s.live.media, s.live.slide, s.live.announcement].some(Boolean)); useEffect(() => easeOff(playing), [playing]);
  useEffect(() => { if (s?.turning?.made.length) { turnedNow(s.turning.made); lookAgain(); } }, [s?.turning?.made.length]);
  useEffect(() => { let last = 0; const f = () => { if (Date.now() - last > 10_000) { last = Date.now(); lookAgain(); } }; addEventListener('focus', f); return () => removeEventListener('focus', f); }, []);
  // A question from the AI is never left behind a closed window.
  const asked = s?.ai.ask?.id; useEffect(() => { if (asked) show('ai'); }, [asked]);
  doMenu.current = what => {
    if (what === 'close') dispatchEvent(new Event('close-menus'));
    else if (what === 'stage') setModal({ stage: undefined });
    else if (what === 'import') void importSongs();
    else if (what === 'undo' || what === 'redo') { const el = document.activeElement; if (typesItself(el) || (typing(el) && !el?.closest('dialog'))) document.execCommand(what); else undoHere(what, el); }
    else if (what === 'rooms') { setPage('Rooms'); show('settings'); }
    else if (what === 'screens' || what === 'looks' || what === 'settings' || what === 'ai') show(what);
    else setModal(what as Modal);
  };

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (/^F[1-6]$/.test(e.key)) {
        // Clearing works from anywhere, even in a dialog.
        e.preventDefault();
        return perform(e.key === 'F1' ? { clearAll: {} } : { clear: { _0: M.LAYERS[6 - Number(e.key[1])].id } });
      }
      const el = e.target as HTMLElement, z = command(e) && !e.altKey && { z: e.shiftKey ? 'redo' as const : 'undo' as const, y: 'redo' as const }[e.key.toLowerCase()];
      if (z && el.closest?.('dialog') && !typesItself(el)) { e.preventDefault(); return undoHere(z, el); }
      if (document.querySelector('dialog:modal, .menu, .popover') || (e.target as HTMLElement).closest?.('dialog')) return;
      if (command(e) && !e.altKey) {
        const k = e.key.toLowerCase();
        if (k === 'f') { e.preventDefault(); findBox.current?.select(); }
        if (!typing(e.target) && (k === 'z' || k === 'y')) { e.preventDefault(); void call(k === 'y' || e.shiftKey ? 'redo' : 'undo'); }
        // Words picked with the mouse are still copied as words.
        if (!typing(e.target) && !e.shiftKey && (k === 'c' || k === 'v') && !String(getSelection()) && clip.current(k)) e.preventDefault();
        if (!typing(e.target) && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { e.preventDefault(); perform(e.key === 'ArrowDown' ? { nextItem: {} } : { previousItem: {} }); }
        return;
      }
      if (typing(e.target) || e.altKey || (MAC && e.ctrlKey)) return;
      if (e.key === 'Escape') setChosen([]);
      if (!e.repeat && !e.metaKey && /^[a-z0-9]$/i.test(e.key) && jump.current(e.key)) return e.preventDefault();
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
  const lib = s.show, popup = (e: MouseEvent, items: MenuItem[]) => { e.preventDefault(); e.stopPropagation(); setMenu({ at: { x: e.clientX, y: e.clientY }, items }); };
  const setPlaylists = (playlists: M.Playlist[]) => editShow({ playlists }), onService = (id: string, x: Partial<M.Playlist>) => setPlaylists(lib.playlists.map(q => (q.id === id ? { ...q, ...x } : q)));
  const editItems = (f: (i: M.PlaylistItem[]) => M.PlaylistItem[], id = pl?.id) => { const q = lib.playlists.find(x => x.id === id); if (q) onService(q.id, { items: f(q.items) }); };
  const addTo = (pid: string, at?: number, id?: string) => editItems(i => { const n = [...i]; n.splice(at ?? n.length, 0, M.itemFor(pid)); return n; }, id);
  // The same thing a second time in a service. Both are the one presentation, so its words stay the same in both.
  const again = (i: M.PlaylistItem): M.PlaylistItem => ({ ...structuredClone(i), id: M.uuid() });
  const repeat = (i: M.PlaylistItem) => { const n = again(i); editItems(l => l.flatMap(y => (y.id === i.id ? [y, n] : [y]))); };
  const copyOf = (x: M.Presentation, folder = x.folder): M.Presentation => ({ ...structuredClone(x), id: M.uuid(), folder, name: nextName(x.name.replace(/ \(\d+\)$/, ''), s.presentations.map(y => y.name)) });
  const apart = (i: M.PlaylistItem, x: M.Presentation) => { const c = copyOf(x); void call('update', c).then(() => editItems(l => l.flatMap(y => (y.id === i.id ? [y, { ...again(i), kind: { presentation: { _0: c.id } }, label: undefined }] : [y])))); };
  // Only slides that are still there count.
  const held = taken(s.presentations, chosen);
  const copySlides = (l: { slide: M.Slide }[]) => { copiedSlides.current = l.map(x => structuredClone(x.slide)); copied.current = undefined; say(l.length === 1 ? 'Copied the slide' : `Copied ${l.length} slides`); };
  const pasteSlides = (to: Spot) => { const q = s.presentations.find(y => y.id === to.pid); if (!q || !copiedSlides.current?.length) return; const r = pasted(q, copiedSlides.current, to); void call('update', r.p); setChosen(r.ids.map(id => ({ pid: q.id, id }))); };
  const putSlides = (e: DragEvent, to: Spot) => {
    const data = e.dataTransfer.getData('text/slide'); if (!data) return;
    e.preventDefault(); e.stopPropagation();
    const refs = JSON.parse(data) as SlideRef[], q = s.presentations.find(y => y.id === to.pid);
    if (copies(e) && q) { const r = pasted(q, taken(s.presentations, refs).map(x => x.slide), to); void call('update', r.p); return setChosen(r.ids.map(id => ({ pid: q.id, id }))); }
    const r = moved(s.presentations, refs, to); if (!r.changed.length) return;
    void call('moveSlides', r.changed, r.moves); setChosen(refs.length > 1 ? r.ids.map(id => ({ pid: to.pid, id })) : []);
  };
  const pickSlide = (q: M.Presentation, id: string, range: boolean) => {
    const me = { pid: q.id, id }, was = lastPick.current, order = [...new Set(M.ordered(q).map(x => x.slide.id))], a = was?.pid === q.id ? order.indexOf(was.id) : -1, b = order.indexOf(id);
    if (range && a >= 0) { const l = order.slice(Math.min(a, b), Math.max(a, b) + 1).map(x => ({ pid: q.id, id: x })); return setChosen(c => [...c.filter(x => x.pid !== q.id || !l.some(y => y.id === x.id)), ...l]); }
    lastPick.current = me; setChosen(c => (c.some(x => x.pid === q.id && x.id === id) ? c.filter(x => x.pid !== q.id || x.id !== id) : [...c, me]));
  };
  clip.current = k => {
    if (k === 'c' && held.length) { copySlides(held); return true; }
    if (k === 'v' && copiedSlides.current && !copied.current) {
      // After the slides that are picked, or else at the end of the presentation in the middle.
      const last = held.at(-1), pid = last?.pid ?? sel?.pid; if (!pid) return false;
      pasteSlides(last ? { pid, id: last.id, after: true } : { pid }); return true;
    }
    if (k === 'c') {
      const i = pl?.items.find(x => x.id === sel?.item) ?? (sel?.pid && !sel.item ? M.itemFor(sel.pid) : undefined);
      if (!i) return false;
      copied.current = i; copiedSlides.current = undefined; const n = i.label ?? s.presentations.find(x => x.id === i.kind.presentation?._0)?.name; say(n ? `Copied “${n}”` : 'Copied'); return true;
    }
    const i = copied.current, x = s.presentations.find(y => y.id === i?.kind.presentation?._0);
    if (!i) return false;
    if (pl) { const n = again(i); editItems(l => { const at = l.findIndex(y => y.id === sel?.item); const m = [...l]; m.splice(at < 0 ? m.length : at + 1, 0, n); return m; }); if (x) setSel({ pid: x.id, playlist: pl.id, item: n.id }); }
    else if (x && 'folder' in place) { const c = copyOf(x, place.folder); void call('update', c); setSel({ pid: c.id }); }
    return true;
  };
  const drop = (e: DragEvent, at: number) => {
    const from = e.dataTransfer.getData('text/item'), pid = e.dataTransfer.getData('text/pid');
    if (!from && !pid) return;
    e.preventDefault(); e.stopPropagation();
    if (pid) return addTo(pid, at);
    editItems(items => { const i = items.findIndex(x => x.id === from); if (i < 0) return items; const n = [...items]; if (copies(e)) { n.splice(at, 0, again(items[i])); return n; } const [m] = n.splice(i, 1); n.splice(at > i ? at - 1 : at, 0, m); return n; });
  };
  const fire = (index: number, at = sel!) => {
    if (chosen.length) setChosen([]);
    const q = lib.playlists.find(x => x.id === at.playlist), item = q ? q.items.findIndex(x => x.id === at.item) : -1;
    perform(item >= 0 ? { triggerPlaylistItem: { playlist: q!.id, item, slide: index } } : { triggerSlide: { presentation: at.pid, index } });
  };
  // The middle shows a whole service, one item after another, or the one presentation picked from the library.
  const run = sel ? lib.playlists.find(q => q.id === sel.playlist) : pl;
  const newService = (folder?: string) => {
    const d = new Date(); d.setDate(d.getDate() + ((7 - d.getDay()) % 7 || 7)); d.setHours(10, 0, 0, 0);
    const n: M.Playlist = { id: M.uuid(), name: d.toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' }), date: M.isoDate(d), folder, items: ['Pre-service', 'Worship', 'Message', 'Response'].map((h, i) => ({ ...M.header(h), color: M.hex(COLORS[[0, 7, 4, 3][i]]) })) };
    setPlaylists([...lib.playlists, n]); setPlace({ service: n.id });
  };
  const editSlides = (p: M.Presentation, f: (slides: M.Slide[]) => M.Slide[], groupID: string) => void call('update', { ...p, groups: p.groups.map(g => (g.id === groupID ? { ...g, slides: f(g.slides) } : g)) });
  const oneSlide = (p: M.Presentation, x: M.PlaySlide, y: Partial<M.Slide>) => editSlides(p, l => l.map(z => (z.id === x.slide.id ? { ...z, ...y } : z)), x.group.id), editGroup = (p: M.Presentation, id: string, y: Partial<M.SlideGroup>) => void call('update', { ...p, groups: p.groups.map(g => (g.id === id ? { ...g, ...y } : g)) });
  const remove = (x: M.Presentation) => { if (confirm(`Delete "${x.name}" from the library? It also comes out of every service.`)) { void call('remove', x.id); if (sel?.pid === x.id) setSel(undefined); } };
  const slides = p ? M.ordered(p) : [], problem = s.library.problems.at(-1);
  jump.current = key => { const i = slideForKey(slides, lib.sections ?? [], key, live?.presentationID === p?.id ? live?.index : undefined); if (i !== undefined) fire(i); return i !== undefined; };
  /** The slide of a presentation that is up. The same one twice in a service is only live where it was started. */
  const liveIn = (pid: string, item?: number) => [live, ann].find(c => c?.presentationID === pid && (item === undefined || !run || c.playlistID !== run.id || c.itemIndex === item))?.index;
  const act: BlockActions = { update: x => void call('update', x), details: () => setModal('details'), edit: slide => setModal({ slide }), menu: (e, q, x) => popup(e, slideMenu(q, x)), drop: (e, q, x) => slideDrop(e, q, x), chosen, pick: pickSlide, drag: (q, id) => (chosen.some(c => c.pid === q.id && c.id === id) ? held.map(({ pid, id: i }) => ({ pid, id: i })) : [{ pid: q.id, id }]), dropEnd: (e, q) => putSlides(e, { pid: q.id }) };

  const folders = [...new Set([...(lib.folders ?? []), 'Songs', ...s.presentations.map(M.folderOf)])], makeFolder = (then?: (f: string) => void) => setAsk({ title: 'New library folder', ok: f => { editShow({ folders: [...new Set([...(lib.folders ?? []), f])] }); then?.(f); } });
  const file = (x: M.Presentation, folder: string) => void call('update', { ...x, folder });
  const renameFolder = (f: string) => setAsk({ title: 'Rename folder', start: f, ok: async v => { editShow({ folders: [...new Set([...(lib.folders ?? []).map(x => (x === f ? v : x)), v])] }); for (const x of s.presentations.filter(y => M.folderOf(y) === f)) await call('update', { ...x, folder: v }); if ('folder' in place && place.folder === f) setPlace({ folder: v }); } });
  const groups = [...new Set([...(lib.serviceFolders ?? []), ...lib.playlists.map(q => q.folder ?? '')])].sort((a, b) => Number(!a) - Number(!b)), makeGroup = (then?: (f: string) => void) => setAsk({ title: 'New folder for services', ok: f => { editShow({ serviceFolders: [...new Set([...(lib.serviceFolders ?? []), f])] }); then?.(f); } });
  const serviceMenu = (q: M.Playlist): MenuItem[] => [
    { title: 'Rename…', run: () => setAsk({ title: 'Rename service', start: q.name, ok: name => onService(q.id, { name }) }) },
    { title: 'Move to', items: [{ title: 'No folder', on: !q.folder, run: () => onService(q.id, { folder: undefined }) }, ...az(groups.filter(Boolean)).map(f => ({ title: f, on: q.folder === f, run: () => onService(q.id, { folder: f }) })), { title: 'New folder…', run: () => makeGroup(f => editShow({ serviceFolders: [...new Set([...(lib.serviceFolders ?? []), f])], playlists: lib.playlists.map(x => (x.id === q.id ? { ...x, folder: f } : x)) })) }] },
    { title: 'Duplicate', run: () => { const n = { ...structuredClone(q), id: M.uuid(), name: q.name + ' copy' }; n.items.forEach(i => { i.id = M.uuid(); }); setPlaylists([...lib.playlists, n]); setPlace({ service: n.id }); } },
    { title: 'Delete', danger: true, run: () => { if (confirm(`Delete the service "${q.name}"? Its songs stay in the library.`)) { setPlaylists(lib.playlists.filter(x => x.id !== q.id)); if (pl?.id === q.id) setPlace({ folder: 'Songs' }); } } }];
  const songMenu = (x: M.Presentation): MenuItem[] => [
    { title: 'Add to', items: serviceSort.sort(lib.playlists, q => q.name, q => q.date).map(q => ({ title: q.name, run: () => addTo(x.id, undefined, q.id) })) },
    { title: 'Move to', items: [...az(folders).map(f => ({ title: f, on: M.folderOf(x) === f, run: () => file(x, f) })), { title: 'New folder…', run: () => makeFolder(f => file(x, f)) }] },
    { title: 'Theme', items: themeMenu(x.themeID, themeID => void call('update', { ...x, themeID })) },
    { title: 'Rename…', run: () => setAsk({ title: 'Rename', start: x.name, ok: name => void call('update', { ...x, name }) }) },
    { title: 'Duplicate', run: () => { const c = copyOf(x); void call('update', c).then(() => open({ pid: c.id })); } }, { title: 'Delete', danger: true, run: () => remove(x) }];
  const more = live ? Math.max(0, stepsOf({ show: lib, presentations: s.presentations }, live) - (s.live.clicks?.length ?? 0)) : 0;
  const themeMenu = (now: string | undefined, set: (id?: string) => void, none = 'Follow the Theme for Its Type'): MenuItem[] => { const f = az(themeFolders(lib).filter(y => lib.themes.some(t => (t.folder ?? '') === y))), of = (y: string) => az(lib.themes.filter(t => (t.folder ?? '') === y)).map(t => ({ title: t.name, on: t.id === now, run: () => set(t.id) })); return [{ title: none, on: !now, run: () => set(undefined) }, ...(f.length < 2 ? of(f[0] ?? '') : f.map(y => (y ? { title: y, items: of(y) } : { title: 'No folder', items: of('') })))]; };
  const slideMenu = (p: M.Presentation, x: M.PlaySlide): MenuItem[] => { const sl = x.slide; return [
    { title: 'Edit slide…', run: () => setModal({ slide: sl.id }) },
    { title: held.length > 1 && held.some(c => c.pid === p.id && c.id === sl.id) ? `Copy ${held.length} slides` : 'Copy', run: () => copySlides(held.some(c => c.pid === p.id && c.id === sl.id) ? held : [{ slide: sl }]) },
    { title: 'Paste after this one', off: !copiedSlides.current, run: () => pasteSlides({ pid: p.id, id: sl.id, after: true }) },
    { title: 'Theme', items: themeMenu(sl.themeID, themeID => oneSlide(p, x, { themeID }), 'Follow Presentation Theme') },
    { title: 'Go to next slide', items: [{ title: 'When I click', on: !sl.afterMedia && sl.autoAdvance === undefined, run: () => oneSlide(p, x, { autoAdvance: undefined, afterMedia: undefined }) },
      ...[...new Set([5, 8, 10, 15, 20, 30, 60, ...(sl.autoAdvance !== undefined ? [sl.autoAdvance] : [])])].sort((a, b) => a - b).map(n => ({ title: `After ${n} seconds`, on: !sl.afterMedia && sl.autoAdvance === n, run: () => oneSlide(p, x, { autoAdvance: n, afterMedia: undefined }) })),
      { title: 'After another time…', run: () => setAsk({ title: 'Seconds before the next slide', start: String(sl.autoAdvance ?? 8), label: 'Seconds', ok: v => { const n = Number(v.replace(',', '.')); if (n > 0) oneSlide(p, x, { autoAdvance: Math.max(0.5, n), afterMedia: undefined }); else say('Type a number of seconds, like 12.'); } }) },
      { title: sl.media?.kind === 'video' ? 'When its video ends' : sl.audio ? 'When its audio ends' : 'When its video or audio ends (none on it)', on: !!sl.afterMedia, off: !sl.afterMedia && sl.media?.kind !== 'video' && !sl.audio, run: () => oneSlide(p, x, { afterMedia: true, autoAdvance: undefined }) }] },
    { title: 'Add an action', items: actionMenu(lib, a => oneSlide(p, x, { actions: [...sl.actions, a] })) },
    ...(sl.actions.length ? [{ title: `Actions here (${sl.actions.length})`, items: [...sl.actions.map((a, i) => ({ title: describe(a, lib), color: a.macro && lib.macros.find(m => m.id === a.macro._0)?.color, items: [{ title: 'Remove', danger: true, run: () => oneSlide(p, x, { actions: sl.actions.filter((_, k) => k !== i) }) }] })), { title: 'Edit them…', run: () => setModal({ slide: sl.id }) }, { title: 'Remove all', danger: true, run: () => oneSlide(p, x, { actions: [] }) }] }] : []),
    { title: 'Label', items: [{ title: 'None', on: !sl.label, run: () => oneSlide(p, x, { label: '' }) }, ...az(lib.labels ?? []).map(l => ({ title: l.name, color: l.color, on: sl.label === l.name, run: () => oneSlide(p, x, { label: l.name }) })), { title: 'Other…', run: () => setAsk({ title: 'Label this slide', start: sl.label, ok: label => oneSlide(p, x, { label }) }) }] },
    { title: 'Group', items: [{ title: 'Rename…', run: () => setAsk({ title: 'Rename group', start: x.group.name, ok: name => editGroup(p, x.group.id, { name }) }) }, { title: 'Color', items: colors(c => editGroup(p, x.group.id, { color: c ?? M.groupColor(x.group.name) }), x.group.color).slice(1) }] },
    ...(sl.media || sl.layerMedia ? [{ title: 'Take its media off', run: () => oneSlide(p, x, { media: undefined, layerMedia: undefined }) }] : []),
    { title: sl.enabled ? 'Skip this slide' : "Don't skip this slide", run: () => oneSlide(p, x, { enabled: !sl.enabled }) },
    { title: 'Add a blank slide after', run: () => editSlides(p, l => l.flatMap(y => (y.id === sl.id ? [y, M.slide({ label: 'Blank' })] : [y])), x.group.id) },
    { title: 'Duplicate', run: () => editSlides(p, l => l.flatMap(y => (y.id === sl.id ? [y, { ...structuredClone(y), id: M.uuid() }] : [y])), x.group.id) },
    { title: 'Delete slide', danger: true, run: () => editSlides(p, l => l.filter(y => y.id !== sl.id), x.group.id) }]; };
  const slideDrop = (e: DragEvent, p: M.Presentation, x: M.PlaySlide) => {
    const m = lib.media.find(y => y.id === e.dataTransfer.getData('text/media'));
    if (m) { e.preventDefault(); oneSlide(p, x, m.kind === 'audio' ? { audio: { ...m, id: M.uuid() } } : { media: { ...m, id: M.uuid() } }); }
    // A macro or an overlay dropped on a slide happens when that slide goes live.
    const macro = e.dataTransfer.getData('text/macro'), prop = e.dataTransfer.getData('text/overlay'), act = macro ? { macro: { _0: macro } } : prop ? { toggleProp: { _0: prop, on: true } } : undefined;
    if (act) { e.preventDefault(); if (!x.slide.actions.some(a => JSON.stringify(a) === JSON.stringify(act))) oneSlide(p, x, { actions: [...x.slide.actions, act] }); return; }
    putSlides(e, { pid: p.id, id: x.slide.id, after: sideOf(e) });
  };
  const inFolder = 'folder' in place ? songSort.sort(s.presentations.filter(x => M.folderOf(x) === place.folder), x => x.name, x => x.modified) : [];
  const song = (x: M.Presentation) => <button key={x.id} draggable onDragStart={e => e.dataTransfer.setData('text/pid', x.id)} className={`${sel?.pid === x.id && !sel.item ? 'picked' : ''} ${live?.presentationID === x.id || ann?.presentationID === x.id ? 'live' : ''}`} onClick={() => open({ pid: x.id })} onContextMenu={e => popup(e, songMenu(x))}>{x.name}<LostMark x={x} />{find && <small>{M.folderOf(x)}</small>}</button>;
  const over = (e: DragEvent) => { if (['text/pid', 'text/item'].some(t => e.dataTransfer.types.includes(t))) { e.preventDefault(); if (e.dataTransfer.types.includes('text/item')) e.dataTransfer.dropEffect = copies(e) ? 'copy' : 'move'; } };
  const toggle = (k: string) => setShut(l => (l.includes(k) ? l.filter(x => x !== k) : [...l, k]));

  return <ClockOf value={clock}><div className="app" data-pane={pane} style={sizes.style} onDragOver={e => { if (e.dataTransfer.types.includes('Files')) e.preventDefault(); }} onDrop={e => {
    if (!e.dataTransfer.files.length) return;
    e.preventDefault();
    void call('addFiles', [...e.dataTransfer.files].map(f => bridge.pathFor(f))).then(report, x => say(message(x)));
  }}>
    <header className="top"><strong>Stagehand</strong>
      {s.rooms.list.length > 0 && <button className="room" title="Room" onClick={e => popup(e, [...s.rooms.list.map(r => ({ title: r.name, on: r.id === s.rooms.now, run: () => { if (r.id !== s.rooms.now) { say(`Opening ${r.name}…`); void call('roomOpen', r.id); } } })), { title: s.web ? 'All rooms and people…' : 'Rooms…', run: () => { if (s.web) location.href = '/'; else { setPage('Rooms'); show('settings'); } } }])}>{s.rooms.list.find(r => r.id === s.rooms.now)?.name} ▾</button>}
      <button onClick={() => setModal('new')}>New</button><button onClick={e => popup(e, s.web ? [{ title: 'Songs and slides…', run: () => void importSongs() }, { title: 'Pictures, video or music…', run: () => void call('addMedia').catch(x => say(message(x))) }] : [{ title: 'Songs and slides…', run: () => void importSongs() }, { title: 'From ProPresenter…', run: () => setModal('pro') }, { title: 'From Planning Center…', run: () => setModal('plan') }, { title: 'From SongSelect…', run: () => void call('songWindow', 'songselect') }, { title: 'From MultiTracks…', run: () => void call('songWindow', 'multitracks') }])}>Import ▾</button><button onClick={() => setModal('bible')}>Scripture</button><button onClick={() => setModal('themes')}>Themes</button><button onClick={() => setModal({ stage: undefined })}>Stage</button>{!s.web && <button className={s.ai.busy ? 'busy' : ''} onClick={() => show('ai')}>AI</button>}
      <span className="grow" /><Prepared turning={s.turning} open={() => { setPage('Media'); show('settings'); }} />
      <button disabled={!s.canUndo} onClick={() => void call('undo')}>Undo</button><button disabled={!s.canRedo} onClick={() => void call('redo')}>Redo</button>{!s.web && <button title="Outputs, missing files, syncing and plugins, in one list" onClick={() => setModal('check')}>Check</button>}<button onClick={() => show('settings')}>Settings</button>
      {s.web ? <><button onClick={() => show('looks')}>Looks</button><button onClick={() => show('screens')}>Outputs</button></> : <OutputsMenu s={s} outputs={() => show('screens')} looks={() => show('looks')} stage={() => setModal({ stage: undefined })} />}</header>
    <div className="banners">{s.web && <div className="banner web-note">Changes here go to the room's computer. What you put live shows only in your own preview.</div>}<AgainBanner s={s} /><TrialBanner s={s} />{(s.library.readOnly || problem) && <div className={s.library.readOnly ? 'banner bad' : 'banner'} role="status">{s.library.readOnly && 'Changes are not being saved: this library was opened without saving. '}{problem}</div>}</div>

    {s.web && <nav className="panes" aria-label="Parts of the window">{([['left', 'Library'], ['middle', 'Slides'], ['right', 'More']] as const).map(([id, title]) => <button key={id} aria-pressed={pane === id} onClick={() => setPane(id)}>{title}</button>)}</nav>}
    <aside className="left"><section className="tree list" data-testid="tree">
      <div className="tree-head library"><button className="quiet" onClick={() => toggle('lib')}>{shut.includes('lib') ? '▸' : '▾'} Library</button>{folderSort.button}<button className="quiet" title="New library folder" onClick={() => makeFolder()}>+</button></div>
      {!shut.includes('lib') && folderSort.sort(folders, f => f).map(f => <button key={f} className={'folder' in place && place.folder === f ? 'picked' : ''} onClick={() => setPlace({ folder: f })} onDragOver={over} onDrop={e => { const x = s.presentations.find(y => y.id === e.dataTransfer.getData('text/pid')); if (x) { e.preventDefault(); file(x, f); } }}
        onContextMenu={e => popup(e, [{ title: 'Rename…', run: () => renameFolder(f) }, { title: 'Delete folder', danger: true, off: s.presentations.some(x => M.folderOf(x) === f), run: () => editShow({ folders: (lib.folders ?? []).filter(x => x !== f) }) }])}>{f}<small>{s.presentations.filter(x => M.folderOf(x) === f).length}</small></button>)}
      <div className="tree-head services"><button className="quiet" onClick={() => toggle('svc')}>{shut.includes('svc') ? '▸' : '▾'} Services</button>{serviceSort.button}<button className="quiet" title="New service or folder" onClick={e => popup(e, [{ title: 'New service', run: () => newService() }, { title: 'New folder for services…', run: () => makeGroup() }])}>+</button></div>
      {!shut.includes('svc') && ordered(groups.filter(Boolean), folderOrder(serviceSort.order), g => g).concat(groups.filter(g => !g)).map(g => <div key={g || '-'}>{g && <button className="group" onClick={() => toggle('g:' + g)} onContextMenu={e => popup(e, [{ title: 'New service here', run: () => newService(g) }, { title: 'Rename…', run: () => setAsk({ title: 'Rename folder', start: g, ok: v => editShow({ serviceFolders: (lib.serviceFolders ?? []).map(x => (x === g ? v : x)), playlists: lib.playlists.map(q => (q.folder === g ? { ...q, folder: v } : q)) }) }) }, { title: 'Remove the folder, keep its services', danger: true, run: () => editShow({ serviceFolders: (lib.serviceFolders ?? []).filter(x => x !== g), playlists: lib.playlists.map(q => (q.folder === g ? { ...q, folder: undefined } : q)) }) }])}>{shut.includes('g:' + g) ? '▸' : '▾'} {g}</button>}
        {!shut.includes('g:' + g) && serviceSort.sort(lib.playlists.filter(q => (q.folder ?? '') === g), q => q.name, q => q.date).map(q => <button key={q.id} className={`${g ? 'in' : ''} ${pl?.id === q.id ? 'picked' : ''} ${live?.playlistID === q.id ? 'live' : ''}`} onClick={() => { setPlace({ service: q.id }); if (sel?.playlist !== q.id) setSel(undefined); }} onContextMenu={e => popup(e, serviceMenu(q))} onDragOver={over} onDrop={e => { const pid = e.dataTransfer.getData('text/pid'); const it = pl?.items.find(y => y.id === e.dataTransfer.getData('text/item')); if (pid) { e.preventDefault(); addTo(pid, undefined, q.id); } else if (it && q.id !== pl!.id) { e.preventDefault(); setPlaylists(lib.playlists.map(y => (y.id === q.id ? { ...y, items: [...y.items, again(it)] } : y.id === pl!.id && !copies(e) ? { ...y, items: y.items.filter(z => z.id !== it.id) } : y))); } }}>{q.name}</button>)}</div>)}</section>
      <Divider of="tree" name="Library and services height" measure=".tree" set={sizes.set} />
      <section className="items"><input ref={findBox} type="search" placeholder={`Find a song or its words (${CTRL}+F)`} aria-label="Find" value={find} onChange={e => setFind(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && shown[0]) { open({ pid: shown[0].id }); e.currentTarget.blur(); } if (e.key === 'Escape') { setFind(''); e.currentTarget.blur(); } }} />
        {find ? <div className="list" data-testid="library"><div className="row"><h3 className="grow">{shown.length} found</h3>{songSort.button}</div>{songSort.sort(shown, x => x.name, x => x.modified).map(song)}</div>
          : !pl ? <><div className="row items-head library"><b className="grow">{'folder' in place ? place.folder : ''}</b>{songSort.button}<button className="quiet" title="New here" onClick={() => setModal('new')}>+</button></div><div className="list" data-testid="library">{inFolder.map(song)}{!inFolder.length && <p className="muted pad">Nothing here yet. Drag things in, or import them.</p>}</div></>
          : <><div className="row items-head services"><Name className="plain grow" label="Service name" value={pl.name} set={name => onService(pl.id, { name })} /><button className="quiet" title="Add to this service" onClick={e => popup(e, [{ title: 'Heading', run: () => editItems(i => [...i, M.header('New heading')]) }, ...az(folders).map(f => ({ title: f, items: az(s.presentations.filter(x => M.folderOf(x) === f)).map(x => ({ title: x.name, run: () => addTo(x.id) })) }))])}>+</button></div>
            <ol className="list" data-testid="service" onDragOver={over} onDrop={e => drop(e, pl.items.length)}>{pl.items.map((i, n) => {
              const pid = i.kind.presentation?._0, x = s.presentations.find(y => y.id === pid), title = i.kind.header?._0 ?? i.kind.placeholder?._0, on = (y: Partial<M.PlaylistItem>) => editItems(l => l.map(z => (z.id === i.id ? { ...z, ...y } : z)));
              const onAir = (live?.playlistID === pl.id && live.itemIndex === n) || (ann?.playlistID === pl.id && ann.itemIndex === n), twice: MenuItem = { title: 'Duplicate', run: () => repeat(i) }, out: MenuItem = { title: 'Take out of the service', danger: true, run: () => editItems(l => l.filter(y => y.id !== i.id)) };
              const drag = { draggable: true, onDragStart: (e: DragEvent) => { e.dataTransfer.setData('text/item', i.id); e.dataTransfer.effectAllowed = 'copyMove'; }, onDragOver: over, onDrop: (e: DragEvent) => drop(e, n) }, color: MenuItem = { title: 'Color', items: colors(c => on({ color: c }), i.color) };
              if (title !== undefined) return <li key={i.id} {...drag} className="heading" style={i.color && { background: M.css({ ...i.color, a: 0.42 }), borderLeftColor: M.css(i.color) }} onContextMenu={e => popup(e, [color, ...(i.kind.placeholder ? [{ title: 'Put a presentation here', items: az(folders).map(f => ({ title: f, items: az(s.presentations.filter(x => M.folderOf(x) === f)).map(x => ({ title: x.name, run: () => on({ kind: { presentation: { _0: x.id } } }) })) })) }] : []), { title: 'Add a heading after', run: () => editItems(l => l.flatMap(y => (y.id === i.id ? [y, M.header('New heading')] : [y]))) }, twice, out])}><Name className="plain" label="Heading" value={title} set={v => on({ kind: i.kind.header ? { header: { _0: v } } : { placeholder: { _0: v } } })} /></li>;
              if (i.kind.media) return <li key={i.id} {...drag} onContextMenu={e => popup(e, [twice, out])}><button onClick={() => perform({ triggerPlaylistItem: { playlist: pl.id, item: n, slide: 0 } })}>▶ {M.mediaName(i.kind.media._0)}</button></li>;
              return <li key={i.id} {...drag} onContextMenu={e => popup(e, [...(x ? [{ title: 'Go live from the top', run: () => perform({ triggerPlaylistItem: { playlist: pl.id, item: n, slide: 0 } }) }, { title: 'This item is called…', run: () => setAsk({ title: 'Name in this service', start: i.label ?? x.name, ok: v => on({ label: v === x.name ? undefined : v }) }) }, twice, { title: 'Duplicate as a separate presentation', run: () => apart(i, x) }] : [twice]), color, out])}><button style={i.color && { background: M.css({ ...i.color, a: 0.22 }) }} className={`${sel?.item === i.id ? 'picked' : ''} ${onAir ? 'live' : ''}`} disabled={!x} onClick={() => open({ pid: pid!, playlist: pl.id, item: i.id })}>{i.label ?? x?.name ?? 'Missing presentation'}{x && <LostMark x={x} />}</button></li>;
            })}</ol></>}</section><Divider of="left" name="Library width" measure=".left" set={sizes.set} /></aside>

    <main>{view !== 'Slides' && p ? <><div className="row bar"><h1>{p.name}</h1><Tabs value={view} set={setView} options={VIEWS} /><span className="grow" /></div>{view === 'Words' ? <WordsTab key={p.id} p={p} show={lib} edit={slide => setModal({ slide })} /> : <ChordsTab key={p.id} p={p} />}</>
      : run || p ? <><div ref={middle} className="flow-list" data-testid="middle">{run ? <>{run.items.map((i, n) => {
          const title = i.kind.header?._0 ?? i.kind.placeholder?._0, x = s.presentations.find(y => y.id === i.kind.presentation?._0), at = x && { pid: x.id, playlist: run.id, item: i.id };
          if (title !== undefined) return <h2 key={i.id} data-item={i.id} className="flow-head" style={{ background: i.color ? M.css(i.color) : undefined, color: i.color && dark(i.color) ? '#14171a' : '#fff' }}>{title}</h2>;
          if (i.kind.media) return <button key={i.id} data-item={i.id} className="flow-media" onClick={() => perform({ triggerPlaylistItem: { playlist: run.id, item: n, slide: 0 } })}>▶ {M.mediaName(i.kind.media._0)}</button>;
          if (!x || !at) return <p key={i.id} data-item={i.id} className="muted pad">{i.label ?? 'Missing presentation'}: this isn't in the library.</p>;
          const own = i.arrangementID && x.arrangements.some(a => a.id === i.arrangementID) ? { ...x, arrangementID: i.arrangementID } : x, picked = sel?.item === i.id;
          return <div key={i.id} data-item={i.id} onMouseDownCapture={() => { if (!picked) open(at, true); }}><Block p={own} title={i.label ?? x.name} show={lib} picked={picked} lone={false} liveAt={liveIn(x.id, n)} more={live?.presentationID === x.id ? more : 0} turn={live?.presentationID === x.id ? s.live.slideTurn : s.live.announceTurn} size={size} fire={k => fire(k, at)} tools={<ViewButtons set={setView} />}
            act={{ ...act, update: y => { if (i.arrangementID && y.arrangementID !== own.arrangementID) onService(run.id, { items: run.items.map(z => (z.id === i.id ? { ...z, arrangementID: y.arrangementID } : z)) }); act.update(y); } }} /></div>;
        })}{!run.items.length && <p className="muted pad">This service is empty. Drag presentations into it on the left.</p>}</>
        : <div data-item={p!.id}><Block key={p!.id} p={p!} show={lib} picked lone liveAt={liveIn(p!.id)} more={live?.presentationID === p!.id ? more : 0} turn={live?.presentationID === p!.id ? s.live.slideTurn : s.live.announceTurn} size={size} fire={fire} act={act} tools={<ViewButtons set={setView} />} /></div>}</div>
      <div className="row bottom"><TransitionBar show={lib} p={p} /><span className="grow" /><input type="range" aria-label="Slide size" title="Slide size" min={150} max={520} value={size} onChange={e => setSize(Number(e.target.value))} /></div></>
      : <div className="empty"><h1>Pick a song or service item</h1><p>Click a slide to put it live. Space or the right arrow goes to the next slide, F3 clears the slide, F1 clears everything. Right-click almost anything for more{s.web && ', or hold a finger on it'}.</p></div>}</main>

    <aside className="right"><Monitor s={s} shows={preview} setShows={setPreview} edit={stage => setModal({ stage })} /><Clears s={s} /><Looks s={s} /><Divider of="picture" name="Preview height" measure=".monitor-picture" set={sizes.set} /><Tools s={s} menu={popup} toast={say} inputs={() => { setPage('Inputs'); show('settings'); }} /><Divider of="right" name="Preview and media width" measure=".right" back set={sizes.set} /></aside>
    {s.test.on && s.test.pattern === 'sync' && <Clicks device={s.prefs.soundDevice} />}<Music m={s.live.audio} paused={s.live.audioPaused} level={s.prefs.musicVolume} device={s.prefs.soundDevice} mix={mixOf(s.prefs, s.surfaces, s.outputsOn, 'music')} />
    {loose.includes('ai') && <AIWindow s={s} seeing={{ presentation: sel?.pid, service: sel?.playlist ?? ('service' in place ? place.service : undefined) }} settings={() => { setPage('AI'); show('settings'); }} onClose={() => hide('ai')} />}
    {loose.includes('screens') && s.web && <OutputsAway s={s} onClose={() => hide('screens')} looks={() => show('looks')} stage={stage => setModal({ stage })} />}
    {loose.includes('screens') && !s.web && <Outputs s={s} onClose={() => hide('screens')} looks={() => show('looks')} stage={stage => setModal({ stage })} />}
    {loose.includes('looks') && <LooksWindow s={s} onClose={() => hide('looks')} stage={stage => setModal({ stage })} />}
    {loose.includes('settings') && <Settings key={page} start={page} s={s} say={say} importSongs={importSongs} importPro={() => setModal('pro')} plan={() => setModal('plan')} onClose={() => hide('settings')} screens={() => show('screens')} looks={() => show('looks')} />}
    {modal === 'new' && <NewSong folder={'folder' in place ? place.folder : undefined} onClose={() => setModal(undefined)} onMade={pid => { setModal(undefined); open({ pid }); }} />}
    {modal === 'plan' && <PlanImport s={s} settings={() => { setModal(undefined); setPage('Integrations'); show('settings'); }} onClose={() => setModal(undefined)} />}
    {modal === 'check' && <CheckWindow s={s} service={pl} go={to => { if (to === 'outputs') show('screens'); else { setPage(to as 'Media'); show('settings'); } }} onClose={() => setModal(undefined)} />}
    {modal === 'bible' && <Scripture s={s} more={() => { setPage('Bibles'); show('settings'); }} onClose={() => setModal(undefined)} onMade={pid => { setModal(undefined); open({ pid }); }} />}
    {modal === 'themes' && <Themes s={s} onClose={() => setModal(undefined)} />}
    {modal === 'details' && p && <Details s={s} p={p} folders={folders} onClose={() => setModal(undefined)} />}
    {typeof modal === 'object' && 'stage' in modal && <StageEditor s={s} start={modal.stage} onClose={() => setModal(undefined)} />}{modal === 'pro' && <ProImport s={s} onClose={() => setModal(undefined)} />}
    {typeof modal === 'object' && 'slide' in modal && p && <Editor s={s} p={p} slideID={modal.slide} onClose={() => setModal(undefined)} />}
    {ask && <Ask {...ask} onClose={() => setAsk(undefined)} />}
    {menu && <Menu key={`${menu.at.x},${menu.at.y}`} {...menu} close={() => setMenu(undefined)} />}
    <UpdateNotice s={s} />
    {toast && <div className="toast" role="status">{toast}<button className="quiet" aria-label="Dismiss" onClick={() => setToast('')}>✕</button></div>}
  </div></ClockOf>;
}

/** How far the slide pictures have got, as they are made ready, and afterwards what is missing. */
function Prepared({ open, turning: t }: { open: () => void; turning: AppState['turning'] }) {
  const r = useReady(), gone = r.missing.size, n = gone + r.bad.size, [done, setDone] = useState(false), was = useRef(false);
  useEffect(() => { if (r.busy) { was.current = true; return; } if (!was.current) return; was.current = false; setDone(true); const t = setTimeout(() => setDone(false), 5000); return () => clearTimeout(t); }, [r.busy]);
  if (r.busy) return <button className="quiet ready" role="status" title="Small copies of every picture and video are being made, so that any service opens at once" onClick={open}><progress max={r.total} value={r.done} />Preparing slides {r.done.toLocaleString()} of {r.total.toLocaleString()}</button>;
  if (t?.left) return <button className="quiet ready" role="status" title="Some videos are in a format that can't be played here, such as QuickTime Animation or ProRes. Copies that can be are being made on this computer, and the files stay as they are" onClick={open}><progress max={t.of} value={t.done} />Making videos playable {t.done + 1} of {t.of}</button>;
  return <>{done && !n && <span className="ready" role="status">✓ All slides ready</span>}{n > 0 && <button className="quiet ready gone" title="Show which" onClick={open}><span className="lost-mark">!</span>{n} media file{n === 1 ? '' : 's'} {!gone ? "can't be shown" : r.bad.size ? "missing or can't be shown" : 'missing'}</button>}</>;
}
createRoot(document.getElementById('root')!).render(<App />);
