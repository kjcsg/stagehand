// Words on a slide: styled, formatted, shrunk to fit, filled in when live, and built on as the slide goes live.
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import * as M from '../core/model.ts';
import { parts } from '../core/builds.ts';
import { fillWords, formatTime, hasLiveWords, timerColor, timerValue } from '../core/live.ts';
import type { TimerInfo } from '../core/view.ts';

/** What live words need to fill themselves in. */
export interface Clock { timers: TimerInfo[]; serviceTimes: M.ServiceTime[] }
const NO_CLOCK: Clock = { timers: [], serviceTimes: [] };

export function useNow(on: boolean, every = 250): number {
  const [now, set] = useState(Date.now);
  useEffect(() => { if (!on) return; set(Date.now()); const t = setInterval(() => set(Date.now()), every); return () => clearInterval(t); }, [on, every]);
  return now;
}
const timerNamed = (c: Clock, now: number) => (name: string) => {
  const t = c.timers.find(x => x.def.name.toLowerCase() === name.toLowerCase());
  return t ? formatTime(timerValue(t.def, t.run, now, c.serviceTimes)) : '--:--';
};

/** Goes up when a font finishes loading, so words are measured again. */
let fontLoads = 0;
const fontWaiters = new Set<() => void>();
document.fonts.addEventListener('loadingdone', () => { fontLoads++; fontWaiters.forEach(f => f()); });
export function useFonts(): number {
  const [n, set] = useState(fontLoads);
  useEffect(() => { const f = () => set(fontLoads); f(); fontWaiters.add(f); return () => { fontWaiters.delete(f); }; }, []);
  return n;
}

/** In an editor: told how much bigger or smaller than set the words of a thing came out, and how high they are. */
export const Measure = createContext<((id: string, k: number, h: number) => void) | undefined>(undefined);
export type Measured = Record<string, { k: number; h: number } | undefined>;
export function useMeasured(): [Measured, (id: string, k: number, h: number) => void] {
  const [m, set] = useState<Measured>({});
  return [m, useCallback((id, k, h) => set(o => (o[id] && Math.abs(o[id].k - k) < 0.001 && o[id].h === h ? o : { ...o, [id]: { k, h } })), [])];
}

/** Makes its words smaller (to a quarter at most) or larger until they suit the box. Sizes inside use --k. */
export function Fit({ fit, min = 0.25, align, style, children, deps, id, onHeight }: { fit: M.TextFit; min?: number; align: string; style?: CSSProperties; children: ReactNode; deps: unknown[]; id?: string; onHeight?: (h: number) => void }) {
  const outer = useRef<HTMLDivElement>(null), inner = useRef<HTMLDivElement>(null), fonts = useFonts(), told = useContext(Measure);
  useLayoutEffect(() => {
    const o = outer.current!, i = inner.current!, less = fit === 'down' || fit === 'both', more = fit === 'up' || fit === 'both'; let k = 1;
    const wrap = (inWords: boolean) => i.style.setProperty('--wrap', inWords ? 'break-word' : 'normal');
    const fits = (n: number) => { k = n; i.style.setProperty('--k', String(n)); return i.offsetHeight <= o.clientHeight + 1 && i.scrollWidth <= o.clientWidth + 1; };
    const between = (lo: number, hi: number) => { for (let n = 0; n < 9; n++) { const mid = (lo + hi) / 2; if (fits(mid)) lo = mid; else hi = mid; } fits(lo); };
    // A long word gets smaller before it is broken in two.
    wrap(!less && !more);
    if (fits(1)) { if (more && i.textContent?.trim()) { let hi = 1; while (hi < 32 && fits(hi * 2)) hi *= 2; between(hi, hi * 2); } }
    else if (less) { if (!fits(min)) wrap(true); between(min, 1); }
    else wrap(true);
    onHeight?.(i.offsetHeight); if (id) told?.(id, k, i.offsetHeight);
  }, [fit, min, fonts, told, id, ...deps]);
  return <div ref={outer} style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', justifyContent: align, overflow: fit === 'clip' || fit === 'up' ? 'hidden' : undefined, ...style }}><div ref={inner} style={{ width: '100%', flexShrink: 0 }}>{children}</div></div>;
}
export const V = { top: 'flex-start', middle: 'center', bottom: 'flex-end' }, H = { leading: 'left', center: 'center', trailing: 'right' } as const;

const EFFECTS: Record<string, Keyframe> = {
  fade: { opacity: 0 }, rise: { opacity: 0, transform: 'translateY(0.6em)' }, drop: { opacity: 0, transform: 'translateY(-0.6em)' },
  slideLeft: { opacity: 0, transform: 'translateX(0.9em)' }, slideRight: { opacity: 0, transform: 'translateX(-0.9em)' }, zoom: { opacity: 0, transform: 'scale(0.6)' },
  pop: { opacity: 0, transform: 'scale(0.3)' }, blur: { opacity: 0, filter: 'blur(0.25em)' }, typewriter: { opacity: 0 },
  maskReveal: { clipPath: 'inset(-20% 100% -20% 0)' }, zoomBlur: { opacity: 0, transform: 'scale(1.4)', filter: 'blur(0.25em)' },
};

/** One piece of a build, placed by the clock, so a screen opened late shows it where it should be by now. */
function Built({ a, order, start, children, block }: { a: M.TextAnimation; order: number; start: number; children: ReactNode; block?: boolean }) {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const from = EFFECTS[a.effect] ?? EFFECTS.fade;
    const to: Keyframe = Object.fromEntries(Object.keys(from).map(k => [k, k === 'opacity' ? 1 : k === 'clipPath' ? 'inset(-20% -5% -20% -5%)' : 'none']));
    const an = ref.current!.animate([from, to], {
      duration: a.effect === 'typewriter' ? 1 : Math.max(1, a.duration * 1000), delay: (a.delay + order * a.stagger) * 1000 - (Date.now() - start),
      fill: 'backwards', easing: a.effect === 'pop' ? 'cubic-bezier(.3,1.6,.5,1)' : 'cubic-bezier(.2,.7,.2,1)',
    });
    return () => an.cancel();
  }, [start]);
  return <span ref={ref} style={{ display: block ? 'block' : 'inline-block', whiteSpace: 'pre-wrap' }}>{children}</span>;
}
/** Whole lines fade in where they are: moving one that wraps would break it differently for a moment. */
function Arrives({ a, at, plain, children }: { a: M.TextAnimation; at: number; plain: boolean; children: ReactNode }) {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => { if (plain) return; const an = ref.current!.animate([{ opacity: 0 }, { opacity: 1 }], { duration: a.effect === 'typewriter' ? 1 : Math.max(1, a.duration * 1000), delay: at - Date.now(), fill: 'backwards', easing: 'ease-out' }); return () => an.cancel(); }, [at]);
  return <span ref={ref}>{children}</span>;
}
function place(i: number, total: number, order: string): number {
  if (order === 'reverse') return total - 1 - i;
  if (order === 'center') return Math.abs(i - (total - 1) / 2);
  if (order === 'random') return (((i * 7919 + 13) % 101) / 101) * total;
  return i;
}

export const family = (f: string) => `"${f.replace(/["\\]/g, '')}", "Figtree", "Segoe UI", sans-serif`;
const spanCSS = (s: M.TextSpan, st: M.TextStyle): CSSProperties => ({
  ...(s.bold === true ? { fontWeight: st.weight >= 700 ? 900 : 700 } : s.bold === false ? { fontWeight: 400 } : {}),
  ...(s.italic === undefined ? {} : { fontStyle: s.italic ? 'italic' : 'normal' }), ...(s.color ? { color: M.css(s.color) } : {}), ...(s.highlight ? { background: M.css(s.highlight) } : {}),
  ...(s.underline || s.strike ? { textDecoration: [s.underline && 'underline', s.strike && 'line-through'].filter(Boolean).join(' ') } : {}),
  ...(s.scale || s.raise ? { fontSize: `${(s.scale ?? 1) * (s.raise ? 0.6 : 1)}em` } : {}), ...(s.raise ? { position: 'relative', top: s.raise === 'up' ? '-0.6em' : '0.25em', lineHeight: 0 } : {}), ...(s.font ? { fontFamily: family(s.font) } : {}),
});

export function textCSS(st: M.TextStyle): CSSProperties {
  const sh = st.shadowStyle ?? { color: M.rgba(0, 0, 0, 0.65), blur: 10, x: 0, y: 4 }, falls: string[] = [];
  // The library's blur is a radius, half of what CSS calls blur.
  if (st.shadow) falls.push(`${sh.x}px ${sh.y}px ${sh.blur * 2}px ${M.css(sh.color)}`);
  if (st.glow) falls.push(`0 0 ${st.glow.radius}px ${M.css(st.glow.color)}`, `0 0 ${st.glow.radius * 2}px ${M.css(st.glow.color)}`);
  return {
    fontFamily: family(st.font), fontWeight: st.weight, fontStyle: st.italic ? 'italic' : undefined, fontSize: `calc(${st.size}px * var(--k, 1))`,
    lineHeight: `calc(${1.2 * (st.lineHeight ?? 1)}em + ${st.lineSpacing}px * var(--k, 1))`, letterSpacing: st.tracking ? `calc(${st.tracking}px * var(--k, 1))` : undefined,
    ...(st.underline || st.strike ? { textDecoration: [st.underline && 'underline', st.strike && 'line-through'].filter(Boolean).join(' '), textDecorationSkipInk: 'none' } : {}),
    textAlign: st.justify ? 'justify' : H[st.hAlign], whiteSpace: 'pre-wrap', overflowWrap: 'var(--wrap, break-word)' as 'break-word',
    ...(st.outline > 0 ? { WebkitTextStroke: `calc(${st.outline * 2}px * var(--k, 1)) ${M.css(st.outlineColor)}`, paintOrder: 'stroke fill', strokeLinejoin: 'round' } : {}),
    ...(st.gradient
      ? { backgroundImage: `linear-gradient(${st.gradient.angle + 90}deg, ${M.css(st.color)}, ${M.css(st.gradient.color)})`, WebkitBackgroundClip: 'text', color: 'transparent', filter: falls.map(f => `drop-shadow(${f})`).join(' ') || undefined }
      : { color: M.css(st.color), textShadow: falls.join(', ') || undefined }),
  };
}

const MARKER: Record<string, (i: number) => string> = { bullet: () => '•  ', dash: () => '–  ', number: i => `${i + 1}.  `, letter: i => `${String.fromCharCode(97 + (i % 26))}.  ` };

interface Run extends M.TextSpan { /** The first of a paragraph after another. */ gap?: boolean; /** The number or dot of a list. */ mark?: boolean }
/** `start` is when the words went live; without it they are drawn finished. */
export function Words({ text, spans, style, clock = NO_CLOCK, start, clicks }: { text: string; spans?: M.TextSpan[]; style: M.TextStyle; clock?: Clock; start?: number; /** When each press of Next came, for words that wait for them. */ clicks?: number[] }) {
  const live = hasLiveWords(text), now = useNow(live && clock !== NO_CLOCK);
  // Formatting belongs to the words it was made for; when they were changed elsewhere it is left off.
  let runs: Run[] = spans?.length && spans.map(s => s.text).join('') === text ? spans : [{ text }];
  // A timer that has turned a color stands out from the words around it.
  if (live) runs = runs.flatMap(r => r.text.split(/(\{timer:[^}]+\})/i).filter(Boolean).map(t => {
    const name = /^\{timer:([^}]+)\}$/i.exec(t)?.[1].trim().toLowerCase(), d = name ? clock.timers.find(x => x.def.name.toLowerCase() === name) : undefined, color = d && timerColor(d.def, timerValue(d.def, d.run, now, clock.serviceTimes));
    return { ...r, text: t, ...(color ? { color } : {}) };
  }));
  runs = live ? runs.map(r => ({ ...r, text: fillWords(r.text, now, timerNamed(clock, now)) })) : runs;
  // Capitals go by the words as a whole: a piece may start in the middle of one.
  const whole = runs.map(r => r.text).join(''), capitals = M.cased(style, whole); let at = 0;
  runs = capitals.length === whole.length ? runs.map(r => ({ ...r, text: capitals.slice(at, (at += r.text.length)) })) : runs.map(r => ({ ...r, text: M.cased(style, r.text) }));
  runs = M.lined(style, runs);
  const mark = MARKER[style.list];
  if (mark) {
    let atStart = true, n = 0;
    runs = runs.flatMap(r => r.text.split(/(?<=\n)/).flatMap(line => {
      const out = atStart && line.trim() ? [{ ...r, text: mark(n++), mark: true }, { ...r, text: line }] : [{ ...r, text: line }];
      atStart = line.endsWith('\n');
      return out;
    }));
  }
  const space = style.paragraphGap;
  if (space) { let after = false; runs = runs.flatMap(r => r.text.split(/(?<=\n)/).map(t => { const gap = after; after = t.endsWith('\n'); return { ...r, text: t, gap }; })); }
  // Something with no width, as high as the line and the space above it.
  const above = <i style={{ display: 'inline-block', width: 0, verticalAlign: 'bottom', height: `calc(${1.2 * (style.lineHeight ?? 1)}em + ${style.lineSpacing + (space ?? 0)}px * var(--k, 1))` }} />;
  const a = style.animation, plain = () => runs.map((r, i) => <span key={i} style={spanCSS(r, style)}>{r.gap && above}{r.text}</span>);
  let body: ReactNode = plain();
  if (a && start && !live && a.start === 'withSlide') {
    const unit = style.gradient ? 'all' : a.unit;
    if (unit === 'all') body = <Built a={a} order={0} start={start} block>{plain()}</Built>;
    else {
      const pieces = runs.flatMap(r => r.text.split(unit === 'line' ? /(?<=\n)/ : /(\s+)/).filter(Boolean).map((t, k) => ({ r, t, gap: r.gap && !k })));
      const moving = pieces.filter(p => p.t.trim()), total = unit === 'character' ? moving.reduce((n, p) => n + [...p.t].length, 0) : moving.length;
      let n = 0;
      const next = () => place(n++, total, a.order);
      body = pieces.map((p, i) => {
        if (!p.t.trim()) return <span key={i}>{p.gap && above}{p.t}</span>;
        if (unit === 'character') return <span key={i} style={{ ...spanCSS(p.r, style), whiteSpace: 'nowrap' }}>{p.gap && above}{[...p.t].map((c, k) => <Built key={k} a={a} order={next()} start={start}>{c}</Built>)}</span>;
        return <Built key={i} a={a} order={next()} start={start} block={unit === 'line'}><span style={spanCSS(p.r, style)}>{p.gap && above}{p.t.replace(/\n$/, '')}</span></Built>;
      });
    }
  }
  // Words that wait for Next keep their place while they are out of sight, so the ones that are there never move.
  if (a && start && a.start === 'onClick') {
    // `n` is the unit being drawn, and `open` whether it has begun. A line in two colors or a half bold word is one unit, and a list's mark comes with what it marks.
    let n = 0, open = false;
    body = runs.flatMap((r, i) => parts(r.text, a.unit).map((t, k) => {
      const some = !!t.trim();
      if (a.unit === 'word' && !some && open) { n++; open = false; }
      const rank = some || open || r.mark ? n : n - 1, at = clicks?.[Math.max(0, rank)], inside = <span style={spanCSS(r, style)}>{r.gap && !k && above}{t}</span>, key = `${i} ${k}`;
      if (!r.mark && a.unit !== 'all') { if (some) { if (a.unit === 'character') n++; else open = true; } if (a.unit === 'line' && open && t.endsWith('\n')) { n++; open = false; } }
      if (at === undefined) return <span key={key} style={{ visibility: 'hidden' }}>{inside}</span>;
      return style.gradient || a.unit === 'line' || a.unit === 'all' || !some ? <Arrives key={key} a={a} at={at} plain={!!style.gradient}>{inside}</Arrives> : <Built key={key} a={{ ...a, delay: 0 }} order={0} start={at}>{inside}</Built>;
    }));
  }
  const box = style.lineBox;
  return <div style={textCSS(style)}>{box
    ? <span style={{ background: M.css(box.color), padding: `${box.padding / 2}px ${box.padding}px`, borderRadius: box.radius, WebkitBoxDecorationBreak: 'clone' }}>{body}</span> : body}</div>;
}

/** Words that run through their box, right to left or bottom to top. Timed from the clock, so every screen agrees. */
export function Scrolling({ text, style, w, h, live }: { text: string; style: M.TextStyle; w: number; h: number; live: boolean }) {
  const { direction, speed = 120, gap = 200 } = style.scroll ?? {}, up = direction === 'up';
  const track = useRef<HTMLDivElement>(null), one = useRef<HTMLDivElement>(null), fonts = useFonts(), [copies, setCopies] = useState(2);
  useLayoutEffect(() => {
    const period = (up ? one.current!.offsetHeight : one.current!.offsetWidth) + gap, ms = (period / speed) * 1000;
    setCopies(Math.min(40, Math.ceil((up ? h : w) / period) + 1));
    if (!live || speed <= 0) return;
    const an = track.current!.animate([{ transform: 'none' }, { transform: up ? `translateY(${-period}px)` : `translateX(${-period}px)` }], { duration: ms, iterations: Infinity });
    an.currentTime = Date.now() % ms;
    return () => an.cancel();
  }, [text, style, w, h, live, fonts]);
  return <div style={{ width: w, height: h, overflow: 'hidden', display: 'flex', alignItems: up ? 'flex-start' : 'center' }}>
    <div ref={track} style={{ display: 'flex', flexDirection: up ? 'column' : 'row', gap, width: up ? '100%' : 'max-content' }}>
      {Array.from({ length: copies }, (_, i) => <div key={i} ref={i ? undefined : one} style={up ? undefined : { whiteSpace: 'nowrap', flexShrink: 0 }}><Words text={up ? text : text.replace(/\n/g, '   ')} style={style} /></div>)}
    </div>
  </div>;
}
