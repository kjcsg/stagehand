// How a video plays: where it is after some time, how often it goes round, and what happens at the end.
import type * as M from './model.ts';

export type Playback = 'stop' | 'loop' | 'count' | 'time';
export type After = 'hold' | 'black' | 'clear' | 'fadeBlack' | 'fadeClear';
export const playbackOf = (m: M.MediaRef): Playback => m.adjust?.playback ?? ((m.adjust?.end ? m.adjust.end === 'loop' : m.loop) ? 'loop' : 'stop');
/** What follows the last frame. "clear" on its own is from before there were more choices, and has always faded. */
export const afterOf = (m: M.MediaRef): After => m.adjust?.after ?? (m.adjust?.end === 'clear' ? 'fadeClear' : 'hold');
/** The same choice in the words the original app knows, so a library opened there still plays sensibly. */
export const plainEnd = (playback: Playback, after: After): Pick<M.MediaRef, 'loop'> & { end: 'loop' | 'hold' | 'clear' } => ({ loop: playback !== 'stop', end: playback !== 'stop' ? 'loop' : after === 'clear' || after === 'fadeClear' ? 'clear' : 'hold' });

export interface Course { from: number; to: number; long: number; speed: number; loops: boolean; /** Times round, if it stops. */ rounds: number; /** Real seconds, if it stops. */ time: number; soft: number }
export function courseOf(m: M.MediaRef, duration: number): Course {
  const a = m.adjust ?? {}, kind = playbackOf(m), from = a.inPoint ?? 0, to = Math.min(a.outPoint ?? Infinity, duration > 0 ? duration : Infinity), long = Math.max(0, to - from), loops = kind !== 'stop' && !(kind === 'count' && (a.playCount ?? 2) <= 1);
  return { from, to, long, speed: Math.min(8, Math.max(0.1, a.speed ?? 1)), loops, rounds: kind === 'count' ? Math.max(1, a.playCount ?? 2) : loops ? Infinity : 1, time: kind === 'time' ? Math.max(0.1, a.playTime ?? 60) : Infinity, soft: loops && Number.isFinite(long) ? Math.min(a.softLoop ?? 0, long / 2) : 0 };
}

/** Seconds until the end, for a countdown. One that loops counts to the end of this time round, and starts again with the next. */
export function leftOf(m: M.MediaRef, gone: number, duration: number): number | undefined {
  const c = courseOf(m, duration); if (!Number.isFinite(c.long) || c.long <= 0) return undefined;
  const w = where(m, gone, duration); if (w.done) return 0;
  return Math.max(0, Math.min((c.to - (w.round < c.rounds - 1 ? c.soft : 0) - w.at) / c.speed, c.time - Math.max(0, gone)));
}
/** How a video or sound plays, in a few words, and in a mark small enough for a slide. */
export function playsAs(m: M.MediaRef): { kind: Playback; mark: string; text: string } | undefined {
  if (m.kind !== 'video' && m.kind !== 'audio') return undefined;
  const kind = playbackOf(m), a = m.adjust ?? {}, then = { hold: 'holds the last frame', black: 'cuts to black', clear: 'clears', fadeBlack: 'fades to black', fadeClear: 'fades out' }[afterOf(m)], end = m.kind === 'video' ? `, then ${then}` : '';
  if (kind === 'loop') return { kind, mark: '', text: 'loops' };
  if (kind === 'count') return { kind, mark: `×${Math.max(1, a.playCount ?? 2)}`, text: `plays ${Math.max(1, a.playCount ?? 2)} times${end}` };
  if (kind === 'time') return { kind, mark: `${Math.round(a.playTime ?? 60)}s`, text: `loops for ${Math.round(a.playTime ?? 60)} seconds${end}` };
  return { kind, mark: '', text: `plays once${end}` };
}

/** Where a video is some seconds after it started. In a soft loop each time round starts while the last one is still fading. */
export function where(m: M.MediaRef, gone: number, duration: number): { at: number; round: number; done: boolean } {
  const c = courseOf(m, duration), over = gone >= c.time, g = Math.max(0, Math.min(gone, c.time)) * c.speed;
  if (!Number.isFinite(c.long) || c.long <= 0) return { at: c.from + g, round: 0, done: over };
  const period = c.long - c.soft, whole = period * (c.rounds - 1) + c.long;
  if (g >= whole) return { at: c.to, round: c.rounds - 1, done: true };
  const round = Math.min(Math.floor(g / period), c.rounds - 1);
  return { at: c.from + g - round * period, round, done: over };
}
