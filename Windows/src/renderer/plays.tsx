// The mark on slides and media that says whether a video or sound loops or plays once.
import * as M from '../core/model.ts';
import { playsAs } from '../core/playing.ts';

const LOOP = 'M4.5 8.5V8a3.5 3.5 0 0 1 3.5-3.5h9M14 1.5l3 3-3 3M17.5 11.5v.5a3.5 3.5 0 0 1-3.5 3.5H5M8 18.5l-3-3 3-3', ONCE = 'M3 10h11M10.5 6l4 4-4 4M18 4.5v11';
export function PlayMark({ l }: { l: M.MediaRef[] }) {
  const all = l.flatMap(m => { const p = playsAs(m); return p ? [{ m, p }] : []; });
  return all.length ? <span className="plays" title={all.map(({ m, p }) => `${M.mediaName(m)} ${p.text}`).join('\n')}>{all.map(({ m, p }, i) => <span key={i} data-plays={p.kind}>{m.kind === 'audio' && '♪'}<svg viewBox="0 0 21 20" width="15" height="14" aria-label={p.text}><path d={p.kind === 'stop' ? ONCE : LOOP} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>{p.mark}</span>)}</span> : null;
}
/** Everything a slide starts: its own media, what it puts on other layers, its music, and media among its actions. */
export const Plays = ({ s }: { s: M.Slide }) => <PlayMark l={[s.media, ...Object.values(s.layerMedia ?? {}), s.audio, ...s.actions.map(a => a.playMedia?._0 as M.MediaRef | undefined)].filter((m): m is M.MediaRef => !!m)} />;
