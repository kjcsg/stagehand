// Plays one video for everything that shows it: the screens, the operator's preview and the inspector. It keeps to
// the in and out points by the frame, goes round as often as asked, and fades the end into the start for a soft loop.
import type * as M from '../core/model.ts';
import { courseOf, where } from '../core/playing.ts';
import { bridge, mediaURL } from './bridge.ts';
import { leave, route, type Sound } from './mix.ts';
import { Steady } from '../core/steady.ts';
export type { Sound };

const NO_COURSE = { from: 0, to: Infinity, long: Infinity, speed: 1, loops: false, rounds: 1, time: Infinity, soft: 0 };

export class Deck {
  readonly v0: HTMLVideoElement;
  private v: HTMLVideoElement; private spare?: HTMLVideoElement;
  private users = new Set<HTMLCanvasElement>(); private c = NO_COURSE; private rules = '';
  private m: M.MediaRef; private on = false; private round = 0; private began = 0; private last = -1; private dt = 1 / 30; private over = false; private wanted?: number;
  private at?: { startedAt?: number; pausedAt?: number }; private sound?: Sound; private off: (() => void)[] = [];
  /** The video reached its end. */
  onEnd = () => {};
  /** The time or what it is doing changed. */
  onTime = () => {};
  onError = () => {};

  /** With a video element of its own on the page it plays there; otherwise it draws on the canvases given to it. */
  constructor(m: M.MediaRef, v?: HTMLVideoElement) { this.m = m; this.v0 = this.v = v ?? this.make(); this.wire(this.v); this.set(m); }

  private make() { const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.preload = 'auto'; v.crossOrigin = 'anonymous'; v.src = mediaURL(this.m.path); return v; }
  private wire(v: HTMLVideoElement) {
    let gone = false;
    const hear = (n: string, f: () => void) => { v.addEventListener(n, f); this.off.push(() => v.removeEventListener(n, f)); };
    const frame = (_: number, meta: VideoFrameCallbackMetadata) => { if (gone) return; if (v === this.v) { this.step(meta.mediaTime); if (v === this.v) this.keepTime(meta.mediaTime, meta.expectedDisplayTime + (this.users.size ? this.steady.wait : 0)); }
      // The one fading in is drawn along with the one that is leaving.
      if (v === this.v) this.draw(meta.expectedDisplayTime); v.requestVideoFrameCallback(frame); };
    v.requestVideoFrameCallback(frame); this.off.push(() => { gone = true; });
    hear('loadedmetadata', () => { this.course(); if (v === this.v && this.at) this.place(); else if (v !== this.v) v.currentTime = this.c.from; this.onTime(); });
    hear('ended', () => { if (v === this.v && this.on) this.next(); });
    hear('timeupdate', () => { if (v === this.v && !v.videoWidth) this.step(v.currentTime); });
    hear('error', () => this.onError()); hear('loadeddata', () => { if (v === this.v) this.draw(); });
    hear('seeked', () => { if (v === this.v && this.wanted !== undefined) { const t = this.wanted; this.wanted = undefined; v.currentTime = t; } this.draw(); });
  }

  get duration() { return Number.isFinite(this.v.duration) ? this.v.duration : 0; }
  get size() { return { w: this.v.videoWidth, h: this.v.videoHeight }; }
  get empty() { return !this.users.size; }
  get playing() { return this.on; }
  /** It has played to its end. */
  get done() { return this.over; }
  get failed() { return !!this.v.error; }
  /** The moment on show. */
  get time() { return this.last >= 0 ? this.last : this.v.currentTime; }

  private course() {
    this.c = courseOf(this.m, this.duration);
    const c = this.c;
    if (c.soft > 0 && !this.spare) { this.spare = this.make(); this.wire(this.spare); this.hear(this.sound); }
    if (!c.soft && this.spare) { this.drop(this.spare); this.spare = undefined; }
    // The player's own loop has no gap, but it only knows whole files.
    this.v.loop = c.rounds === Infinity && c.loops && !c.soft && !c.from && this.m.adjust?.outPoint === undefined;
    for (const v of [this.v, this.spare]) if (v) v.playbackRate = c.speed; this.nudge = 0; this.recent = [];
  }
  /** Takes what was edited, without starting over. */
  set(m: M.MediaRef) {
    this.m = m; this.course(); this.hear(this.sound);
    const a = m.adjust ?? {}, rules = JSON.stringify([a.inPoint, a.outPoint, a.speed, a.playback, a.playCount, a.playTime, a.softLoop, a.end, m.loop]), changed = !!this.rules && rules !== this.rules;
    this.rules = rules;
    if (changed && this.at?.startedAt) this.place(); else if (changed && this.on && this.time >= this.c.to) this.seek(this.c.from);
  }
  /** Follows the clock, so every screen shows the same moment. */
  follow(startedAt?: number, pausedAt?: number, clock?: string) {
    const going = this.on && this.led && !!startedAt && !pausedAt && !this.v.seeking && this.v.readyState >= 1;
    this.at = { startedAt, pausedAt }; this.led = !!startedAt; this.clock = clock; this.recent = []; this.told = 0;
    // A small correction to the clock is for keepTime to see to; placing it anew would show.
    if (going) { const w = where(this.m, Math.max(0, Date.now() - startedAt!) / 1000, this.duration); if (!w.done && Math.abs(this.behind(w.at, this.v.currentTime)) < 0.35) return; }
    if (this.v.readyState >= 1) this.place();
  }
  /** How far it is behind where it should be, the short way round when it loops. */
  private behind(should: number, is: number) { const c = this.c, period = c.long - c.soft, late = should - is; return c.loops && period > 0.5 ? late - Math.round(late / period) * period : late; }
  private place() {
    const { startedAt, pausedAt } = this.at!, gone = startedAt ? Math.max(0, (pausedAt ?? Date.now()) - startedAt) / 1000 : 0, w = where(this.m, gone, this.duration);
    this.round = w.round; this.began = startedAt ?? Date.now(); this.over = w.done;
    const to = w.done ? Math.max(this.c.from, Math.min(w.at, this.c.to - this.dt / 2)) : w.at;
    this.rest();
    if (Math.abs(this.v.currentTime - to) > (pausedAt || w.done ? 0.02 : 0.35)) this.jump(to);
    if (pausedAt || w.done) { this.on = false; this.v.pause(); } else { this.on = true; void this.v.play().catch(() => {}); }
  }

  // Every window plays a copy of its own, and each starts, seeks and goes round in its own time. So each keeps checking
  // itself against the clock they share. The one that is heard is never sped up, slowed or moved, since any of that is
  // heard too: it says how far off the clock is, and the clock is set by it. The silent ones run a touch fast or slow
  // until they are right.
  private clock?: string; private told = 0;
  private get leads() { return !!this.sound && !this.m.muted; }
  private led = false; private nudge = 0; private retry = 0; private patience = 2500; private recent: number[] = [];
  private keepTime(t: number, shownAt: number) {
    if (!this.led || !this.on || this.v.seeking || !this.at?.startedAt || this.at.pausedAt) return;
    const c = this.c, now = Date.now() + (shownAt - performance.now()), w = where(this.m, Math.max(0, now - this.at.startedAt) / 1000, this.duration), period = c.long - c.soft;
    if (w.done || !(period > 0.5)) return;
    const late = this.behind(w.at, t);
    // One odd frame says little; the middle of five says where it is.
    this.recent.push(late / c.speed); if (this.recent.length < 5) return;
    const by = this.recent.sort((a, b) => a - b)[2]; this.recent = [];
    if (this.leads) {
      if (this.nudge) this.pace(0);
      // Told once, then the clock's answer is waited for.
      if (this.clock && Math.abs(by) > 0.012 && now - this.told > 1500) { this.told = now; bridge.clock(this.clock, by * 1000); }
      return;
    }
    // Near the end of a round a jump would land in the next one, so it waits.
    if (Math.abs(by) > 0.4 && Date.now() > this.retry) {
      const to = w.at + 0.12 * c.speed;
      if (to < c.to - 0.3 && !(this.spare && !this.spare.paused)) {
        // A computer that can't keep up would only stutter more, so each try waits longer than the last.
        this.retry = Date.now() + this.patience; this.patience = Math.min(60_000, this.patience * 2);
        this.pace(0); this.jump(to); return;
      }
    }
    if (Math.abs(by) < 0.1) this.patience = 2500;
    if (Math.abs(by) < 0.006) this.pace(0);
    else if (this.nudge || Math.abs(by) > 0.02) this.pace(Math.sign(by) * Math.min(0.1, Math.max(0.005, Math.abs(by) * 0.8)));
  }
  private pace(nudge: number) { if (Math.abs(nudge - this.nudge) < 0.004 && (nudge || !this.nudge)) return; this.nudge = nudge; this.v.playbackRate = this.c.speed * (1 + nudge); }

  // Controls, for the inspector.
  play() {
    const t = this.time;
    if (this.over || t < this.c.from - 0.001 || t >= this.c.to - this.dt * 1.5) this.seek(this.c.from);
    this.led = false; this.over = false; this.round = 0; this.began = Date.now(); this.on = true; void this.v.play().catch(() => {}); this.onTime();
  }
  pause() { this.on = false; this.v.pause(); this.spare?.pause(); this.onTime(); }
  seek(t: number) { this.led = false; this.over = false; this.rest(); this.jump(Math.max(0, Math.min(t, this.duration || t))); this.onTime(); }
  private jump(t: number) { this.flush(); this.last = t; if (this.v.seeking) this.wanted = t; else this.v.currentTime = t; }
  private rest() { if (this.spare) { this.spare.pause(); if (this.spare.readyState >= 1) this.spare.currentTime = this.c.from; } }

  private step(t: number) {
    // A frame from before a jump says nothing about where it is now.
    if (this.v.seeking) return;
    const d = t - this.last;
    if (d > 0.001 && d < 0.2) this.dt = d;
    this.last = t;
    if (this.on) {
      const c = this.c, more = c.loops && this.round + 1 < c.rounds;
      if (Date.now() - this.began >= c.time * 1000) this.finish();
      else {
        if (c.soft && more && t >= c.to - c.soft && this.spare?.paused) { this.spare.playbackRate = c.speed; void this.spare.play().catch(() => {}); }
        // This is the last frame before the end point; the next would be one too many.
        if ((c.soft && more || this.m.adjust?.outPoint !== undefined) && t + this.dt * 1.25 >= c.to) this.next();
      }
    }
    this.onTime();
  }
  private next() {
    const c = this.c;
    if (!c.loops || this.round + 1 >= c.rounds) return this.finish();
    this.round++;
    if (c.soft && this.spare) {
      const old = this.v; this.v = this.spare; this.spare = old; this.last = this.v.currentTime;
      if (this.v.paused) void this.v.play().catch(() => {});
      this.v.loop = false; this.rest(); this.v.playbackRate = this.spare.playbackRate = c.speed; this.nudge = 0; this.recent = [];
    } else { this.v.currentTime = c.from; this.last = c.from; void this.v.play().catch(() => {}); }
    this.level(1);
  }
  private finish() { this.on = false; this.over = true; this.v.pause(); this.spare?.pause(); this.onTime(); this.onEnd(); }

  /** How far the next time round has faded in. */
  private get mix() { const { soft, to } = this.c, s = this.spare; return s && soft && this.round + 1 < this.c.rounds && this.last >= to - soft && s.readyState >= 2 && (!s.paused || !this.on) && s.currentTime > this.c.from ? Math.min(1, (this.last - to + soft) / soft) : 0; }
  private watchers = new Set<(t: number) => void>();
  /** Told the time of every frame as it's drawn, for effects that move with the picture. */
  watch(f: (t: number) => void) { this.watchers.add(f); f(this.time); return () => { this.watchers.delete(f); }; }
  private tell(t: number) { this.watchers.forEach(f => f(t)); }
  private draw(due?: number) {
    const v = this.v, k = this.mix, t = this.time;
    this.level(1 - k);
    if (v.readyState < 2 || !v.videoWidth || !this.users.size) return this.tell(t);
    if (this.on && due !== undefined) return this.keep(v, k, t, due);
    // While it plays, its frames come by themselves and in their turn.
    if (this.on && this.waiting.size) return;
    this.flush(); this.tell(t);
    for (const c of this.users) this.paint(c, v, k);
  }

  // The page hears of a new frame sometimes early and sometimes a moment late. Drawn at once, some frames would stay up
  // for three refreshes of the display and others for one, which shows as a stutter, and a slower display misses some of
  // them altogether. So each is copied aside when it comes and drawn at the refresh it is due, one later than it could be.
  private steady = new Steady(); private waiting = new Map<number, { c: HTMLCanvasElement; t: number }>(); private spares: HTMLCanvasElement[] = []; private tick?: number;
  private keep(v: HTMLVideoElement, k: number, t: number, due: number) {
    const c = this.spares.pop() ?? document.createElement('canvas'); this.paint(c, v, k);
    const n = this.steady.add(due); this.waiting.set(n, { c, t });
    this.tick ??= requestAnimationFrame(this.turn);
  }
  private turn = (now: number) => {
    this.tick = this.on || this.waiting.size ? requestAnimationFrame(this.turn) : undefined;
    const { show, drop } = this.steady.at(now), x = show === undefined ? undefined : this.waiting.get(show);
    if (x) { this.tell(x.t); for (const c of this.users) this.paint(c, x.c, 0); }
    for (const n of show === undefined ? drop : [...drop, show]) { const y = this.waiting.get(n); if (y) this.spares.push(y.c); this.waiting.delete(n); }
  };
  private flush() { this.steady.clear(); for (const x of this.waiting.values()) this.spares.push(x.c); this.waiting.clear(); }
  private paint(c: HTMLCanvasElement, v: HTMLVideoElement | HTMLCanvasElement, k: number) {
    // The blurred copy behind a picture needs few pixels.
    const W = v instanceof HTMLVideoElement ? v.videoWidth : v.width, H = v instanceof HTMLVideoElement ? v.videoHeight : v.height, small = c.dataset.small ? Math.min(1, 240 / W) : 1, w = Math.round(W * small), h = Math.round(H * small);
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    const g = c.getContext('2d')!;
    g.globalAlpha = 1; g.globalCompositeOperation = 'copy'; g.drawImage(v, 0, 0, w, h); g.globalCompositeOperation = 'source-over';
    if (k > 0) { g.globalAlpha = k; g.drawImage(this.spare!, 0, 0, w, h); }
  }
  show(c: HTMLCanvasElement) { this.users.add(c); if (this.v.readyState >= 2 && this.v.videoWidth) this.paint(c, this.v, this.mix); }
  /** Stops drawing there. When nothing is left it lets go of the video. */
  hide(c: HTMLCanvasElement) { this.users.delete(c); return !this.users.size; }

  hear(sound?: Sound) {
    this.sound = sound; if (this.leads && this.nudge) this.pace(0);
    for (const v of [this.v, this.spare]) if (v) {
      const quiet = !sound || this.m.muted; if (v.muted !== quiet) v.muted = quiet;
      if (sound) route(v, sound);
    }
    this.level(1 - this.mix);
  }
  private level(k: number) { const full = Math.min(1, Math.max(0, (this.m.adjust?.volume ?? 1) * (this.sound?.volume ?? 1))); const set = (v: HTMLVideoElement, to: number) => { if (Math.abs(v.volume - to) > 0.0005) v.volume = to; }; set(this.v, full * k); if (this.spare) set(this.spare, full * (1 - k)); }

  private drop(v: HTMLVideoElement) { v.pause(); leave(v); v.removeAttribute('src'); v.load(); }
  release(keep = false) { this.off.forEach(f => f()); this.on = false; if (this.tick !== undefined) cancelAnimationFrame(this.tick); this.flush(); this.spares = []; this.onEnd = this.onTime = this.onError = () => {}; if (this.spare) this.drop(this.spare); if (!keep) this.drop(this.v); }
}
