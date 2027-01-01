// The strip above SongSelect or MultiTracks: which site, its address, and what came of a download.
import './songbar.css';
import { SONG_SITES, type SongBar, type SongBarAsk, type SongWindowSite } from '../core/sites.ts';

const songs = (window as unknown as { songs: { ask(w: SongBarAsk): void; on(f: (b: SongBar) => void): void } }).songs;
const make = (text: string, title: string, ask: SongBarAsk) => { const b = document.createElement('button'); b.textContent = text; b.title = title; if (title !== text) b.setAttribute('aria-label', title); b.onclick = () => songs.ask(ask); return b; };
const row = document.createElement('div'), note = document.createElement('p'), address = document.createElement('span'), back = make('‹', 'Back', 'back'), forward = make('›', 'Forward', 'forward');
const sites = (Object.keys(SONG_SITES) as SongWindowSite[]).map(s => [s, make(SONG_SITES[s].name, SONG_SITES[s].name, s)] as const);
address.className = 'address'; note.setAttribute('role', 'status'); row.className = 'row';
row.append(back, forward, make('⟳', 'Load again', 'reload'), ...sites.map(x => x[1]), address, make('Open in my browser', 'Open in my browser', 'browser'), make('Sign out', 'Forget the sign-ins of both sites on this computer', 'signOut'));
document.getElementById('root')!.append(row, note);
songs.on(b => {
  back.disabled = !b.back; forward.disabled = !b.forward; for (const [s, e] of sites) e.setAttribute('aria-pressed', String(s === b.site));
  address.textContent = b.url.replace(/^https:\/\//, ''); address.title = b.url; row.classList.toggle('busy', b.busy);
  note.textContent = b.note || 'Sign in, find a song and download it: lyrics as text, ChordPro or a ProPresenter file. It goes straight into the library.'; note.className = b.bad ? 'bad' : b.note ? 'good' : '';
});
