// Everything one screen shows, layer by layer, each changing with its own transition; and the stage display.
import type { Sound } from './mix.ts';
import { useContext, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import * as M from '../core/model.ts';
import { About } from './things.tsx';
import { formatTime, seconds, timerColor, timerValue } from '../core/live.ts';
import { leftOf } from '../core/playing.ts';
import { stageChords } from '../core/chords.ts';
import type { ScreenView, ShownSlide, StageView, ViewLayer, ViewMedia } from '../core/view.ts';
import { Canvas, Element, Media, mediaURL, SharedVideo, Slide } from './slide.tsx';
import { dark } from '../core/sizes.ts';
import { Fit, textCSS, useNow, V, type Clock } from './words.tsx';

const CUT: M.Transition = { kind: 'cut', duration: 0, direction: 'left' };
interface Entry<T> { key: string; item: T; enter: M.Transition; exit?: M.Transition; covered?: boolean }
const VEC = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] } as const;
// Which sides are cut off before a wipe has uncovered a picture, and after the next has wiped it away.
const WIPE = { left: ['0 0 0 100%', '0 100% 0 0'], right: ['0 100% 0 0', '0 0 0 100%'], up: ['100% 0 0 0', '0 0 100% 0'], down: ['0 0 100% 0', '100% 0 0 0'] } as const;
const REST: Keyframe = { opacity: 1, transform: 'none', clipPath: 'inset(0)' };

function moves(t: M.Transition, leaving: boolean): Keyframe[] {
  const path = (f: Keyframe) => (leaving ? [REST, { ...REST, ...f }] : [{ ...REST, ...f }, REST]), [x, y] = VEC[t.direction] ?? VEC.left, k = leaving ? 100 : -100;
  if (t.kind === 'dip') return leaving ? [REST, { ...REST, opacity: 0, offset: 0.5 }, { ...REST, opacity: 0 }] : [{ ...REST, opacity: 0 }, { ...REST, opacity: 0, offset: 0.5 }, REST];
  if (t.kind === 'push' || (t.kind === 'cover' && !leaving)) return path({ transform: `translate(${x * k}%, ${y * k}%)` });
  if (t.kind === 'wipe') return path({ clipPath: `inset(${(WIPE[t.direction] ?? WIPE.left)[leaving ? 1 : 0]})` });
  if (t.kind === 'zoom' && !leaving) return path({ opacity: 0, transform: 'scale(1.12)' });
  return path({ opacity: 0 });
}

function LayerItem<T>({ e, opaque, done, children }: { e: Entry<T>; opaque: boolean; done: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => { const s = seconds(e.enter); if (s > 0.01 && !e.exit) ref.current!.animate(moves(e.enter, false), { duration: s * 1000, easing: 'ease-in-out' }); }, []);
  useLayoutEffect(() => {
    if (!e.exit) return;
    const ms = seconds(e.exit) * 1000;
    if (ms < 10) { done(); return; }
    // On the media layer the old picture stays whole while the new one comes in over it, so there is no dark dip.
    const under = opaque && e.covered && e.exit.kind !== 'push' && e.exit.kind !== 'dip';
    if (!under) ref.current!.animate(moves(e.exit, true), { duration: ms, easing: 'ease-in-out', fill: 'forwards' });
    const h = setTimeout(done, ms + 30);
    return () => clearTimeout(h);
  }, [e.exit]);
  return <div ref={ref} className="fill">{children}</div>;
}

/** Shows one thing at a time and goes from one to the next with its transition. */
export function LayerOf<T>({ id, item, transition, opaque = false, children }: { id?: string; item?: T; transition: M.Transition; opaque?: boolean; children: (item: T, leaving: boolean) => ReactNode }) {
  const shown = id !== undefined && item !== undefined;
  const [list, setList] = useState<Entry<T>[]>(() => (shown ? [{ key: '0', item, enter: CUT }] : [])), [last, setLast] = useState(id), [count, setCount] = useState(1);
  let entries = list;
  if (last !== id) {
    // A burst of changes keeps only the last few on their way out.
    entries = [...list.map(e => (e.exit ? e : { ...e, exit: transition, covered: shown })), ...(shown ? [{ key: String(count), item, enter: transition }] : [])].slice(-4);
    setList(entries); setLast(id); setCount(count + 1);
  }
  // What is leaving keeps the picture it had when it was last live.
  const front = useRef<T | undefined>(item);
  const leaving = useRef(new Map<string, T>());
  for (const e of entries) if (!e.exit && item !== undefined) { front.current = item; leaving.current.set(e.key, item); }
  for (const k of leaving.current.keys()) if (!entries.some(e => e.key === k)) leaving.current.delete(k);
  return <>{entries.map(e => <LayerItem key={e.key} e={e} opaque={opaque} done={() => setList(l => l.filter(x => x.key !== e.key))}>{children(leaving.current.get(e.key) ?? e.item, !!e.exit)}</LayerItem>)}</>;
}

function LowerThird({ d, words, start }: { d: M.LowerThird; words: string; start: number }) {
  const all = words.split('\n').map(s => s.trim()).filter(Boolean), split = d.split === 'firstLine' && all.length > 1, ref = useRef<HTMLDivElement>(null);
  const l1 = split ? all[0] : all.join('\n'), l2 = split ? all.slice(1).join('\n') : '', side = d.accent && d.accentSide === 'left';
  useLayoutEffect(() => {
    const from: Partial<Record<M.LowerThird['motion'], Keyframe>> = {
      slide: { transform: d.position === 'center' ? `translateY(${d.height + d.bottom}px)` : `translateX(${d.position === 'left' ? -d.width - d.margin : d.width + d.margin}px)` },
      wipe: { clipPath: d.position === 'right' ? 'inset(0 0 0 100%)' : 'inset(0 100% 0 0)' }, rise: { transform: 'translateY(50px)', opacity: 0 }, fade: { opacity: 0 },
    };
    const f = from[d.motion];
    if (f) { const an = ref.current!.animate([{ ...REST, ...f }, REST], { duration: d.duration * 1000, delay: start - Date.now(), easing: 'cubic-bezier(.2,.7,.2,1)', fill: 'backwards' }); return () => an.cancel(); }
  }, [start]);
  const line = (s: string, st: M.TextStyle) => <div style={textCSS(st)}>{M.cased(st, s)}</div>;
  return <div className="canvas" style={{ display: 'flex', alignItems: 'flex-end', justifyContent: { left: 'flex-start', center: 'center', right: 'flex-end' }[d.position], padding: `0 ${d.position === 'center' ? 0 : d.margin}px ${d.bottom}px` }}>
    <div ref={ref} style={{
      position: 'relative', height: d.height, width: d.growsWithText ? 'max-content' : d.width, maxWidth: d.width, minWidth: Math.min(d.width, d.height * 1.5), borderRadius: d.corner, overflow: 'hidden',
      background: d.barGradient ? `linear-gradient(90deg, ${M.css(d.bar)}, ${M.css(d.barGradient)})` : M.css(d.bar), display: 'flex', alignItems: 'center', gap: d.padding * 0.6,
      padding: `${d.padding * 0.35}px ${d.padding}px ${d.padding * 0.35}px ${d.padding + (side ? d.accentSize : 0)}px`,
    }}>
      {d.accent && <div style={{ position: 'absolute', background: M.css(d.accent), ...(side ? { left: 0, top: 0, bottom: 0, width: d.accentSize } : { left: 0, right: 0, height: d.accentSize, [d.accentSide]: 0 }) }} />}
      {d.logoPath && <img src={mediaURL(d.logoPath)} style={{ height: d.height * 0.62 }} />}
      <Fit fit={M.fitOf(d.line1)} align="center" deps={[words, d]} style={{ flex: 1, minWidth: 0 }}>{line(l1, d.line1)}{l2 && <div style={{ marginTop: d.lineGap }}>{line(l2, d.line2)}</div>}</Fit>
    </div>
  </div>;
}

/** Media covers the whole screen whatever its shape; words and overlays stay on the fitted canvas. */
export function Screen({ v, sound, transparent = false }: { v: ScreenView; sound?: Sound; transparent?: boolean }) {
  const clock = useMemo(() => ({ timers: v.timers, serviceTimes: v.serviceTimes }), [v.timers, v.serviceTimes]);
  // A layer switched off by a look stays long enough to leave with its transition.
  const [seen, setSeen] = useState<string[]>([]), here = v.layers.map(l => l.id);
  const all = here.concat(seen.filter(x => !here.includes(x)));
  if (all.length !== seen.length || all.some((x, i) => x !== seen[i])) setSeen(all);
  if (v.role === 'stage') return v.stage ? <Stage s={v.stage} clock={clock} sound={sound} /> : null;
  return <About value={v.about}><div className="fill" style={{ background: transparent ? undefined : '#000', overflow: 'hidden' }}>
    {all.map((id, i) => <div key={id} className="fill" style={{ zIndex: here.includes(id) ? here.indexOf(id) : i, isolation: 'isolate' }}><DrawLayer l={v.layers.find(l => l.id === id) ?? { id }} v={v} clock={clock} sound={sound} /></div>)}
  </div></About>;
}

function DrawLayer({ l, v, clock, sound }: { l: ViewLayer; v: ScreenView; clock: Clock; sound?: Sound }) {
  const slide = (s: ShownSlide) => (s.lowerThird ? <LowerThird d={s.lowerThird} words={M.plainText(s.slide)} start={s.start} />
    : <Slide slide={s.slide} theme={s.theme} themeBackground={s.themeBackground} live start={s.start} themeStart={s.themeStart} clock={clock} />);
  const fade: M.Transition = { kind: 'dissolve', duration: Math.max(0.2, seconds(v.slideTransition)), direction: 'left' }, m = l.media;
  return <>
    <LayerOf<ViewMedia> id={m && [m.ref.id, m.ref.path, m.play].join('|')} item={m} transition={v.mediaTransition} opaque>
      {(x, leaving) => <Media m={x.ref} live play={x.play} startedAt={x.startedAt} pausedAt={x.pausedAt} clock={x.clock} sound={leaving ? undefined : sound} />}
    </LayerOf>
    <Canvas top>
      <LayerOf id={l.themed?.key} item={l.themed} transition={v.slideTransition}>{slide}</LayerOf>
      <LayerOf id={l.slide?.key} item={l.slide} transition={v.slideTransition}>{slide}</LayerOf>
      <LayerOf id={l.extra?.key} item={l.extra} transition={v.slideTransition}>{slide}</LayerOf>
      <LayerOf id={l.announcement?.key} item={l.announcement} transition={v.announceTransition}>{slide}</LayerOf>
      <Overlays items={l.props ?? []} theme={v.defaultTheme} transition={fade} clock={clock} />
      <LayerOf id={l.message && l.message.id + l.message.text} item={l.message} transition={fade}>{e => <Element e={e} theme={v.defaultTheme} themeBox={false} live clock={clock} />}</LayerOf>
    </Canvas>
  </>;
}

function Overlays({ items, theme, transition, clock }: { items: M.Prop[]; theme: M.Theme; transition: M.Transition; clock: Clock }) {
  const [seen, setSeen] = useState<string[]>([]), fresh = items.filter(p => !seen.includes(p.id)).map(p => p.id);
  if (fresh.length) setSeen([...seen, ...fresh]);
  return <>{seen.map(id => {
    const p = items.find(x => x.id === id);
    return <LayerOf key={id} id={p?.id} item={p} transition={transition}>{q => <div className="canvas">{q.elements.map(e => <Element key={e.id} e={e} theme={theme} themeBox={false} live clock={clock} />)}</div>}</LayerOf>;
  })}</>;
}

// MARK: Stage

function clockText(format: string, now: number): string {
  const d = new Date(now), p = (n: number) => String(n).padStart(2, '0'), h = d.getHours();
  const part: Record<string, string> = { HH: p(h), H: String(h), hh: p(h % 12 || 12), h: String(h % 12 || 12), mm: p(d.getMinutes()), ss: p(d.getSeconds()), a: h < 12 ? 'AM' : 'PM' };
  return format.replace(/HH|H|hh|h|mm|ss|a/g, k => part[k]);
}

/** Outputs shown on it share their videos, and the first of them has the sound. */
function Stage({ s, clock, sound }: { s: StageView; clock: Clock; sound?: Sound }) {
  const now = useNow(true, 200), bg = M.css(s.layout.background), first = s.layout.items.find(i => i.kind === 'screen' && s.screens?.[i.screenID ?? '']?.role === 'audience')?.id, own = useContext(SharedVideo);
  return <SharedVideo value={own || !!first}><Canvas background={bg} top><div className="canvas">
    {s.layout.extras?.map(e => <Element key={e.id} e={e} theme={PLAIN} themeBox={false} live clock={clock} />)}
    {s.layout.items.map(i => <div key={i.id} style={{ position: 'absolute', left: i.box.x, top: i.box.y, width: i.box.w, height: i.box.h, transform: i.rotation ? `rotate(${i.rotation}deg)` : undefined }}><StageItem i={i} s={s} clock={clock} now={now} sound={i.id === first ? sound : undefined} /></div>)}
  </div></Canvas></SharedVideo>;
}

const MID = new Set(['clock', 'timer', 'stageMessage', 'videoCountdown']);
export const PLAIN: M.Theme = { id: 'plain', name: '', text: M.textStyle({ shadow: false }), textBox: M.SAFE, background: M.CLEAR };
const digits = (t: string) => t.replace(/\d/g, '0');

/** `sample` stands in for a countdown with nothing to count, in the editor. */
export function StageItem({ i, s, clock, now, sound, sample }: { sample?: string; i: M.StageItem; s: StageView; clock: Clock; now: number; sound?: Sound }) {
  const of = i.kind === 'groupName' ? s.current?.group : i.kind === 'nextGroup' && s.next?.group.id !== s.current?.group.id ? s.next?.group : undefined, tied = (i.kind === 'groupName' || i.kind === 'nextGroup') && (i.groupColor ?? !!i.fill), tint = tied ? of?.color : undefined;
  const mid = MID.has(i.kind), plain = M.stageStyle(i), st = tint && dark(tint) === dark(plain.color) ? { ...plain, color: dark(tint) ? M.BLACK : M.WHITE } : plain, cased = (t: string) => M.cased(st, t);
  const box: CSSProperties = { position: 'absolute', inset: 0, background: tint ? M.css({ ...tint, a: i.fill?.a ?? 1 }) : i.fill && M.css(i.fill), borderRadius: i.cornerRadius ?? 0, padding: i.padding ?? 8, ...(i.borderColor ? { border: `${i.borderWidth ?? 2}px solid ${M.css(i.borderColor)}` } : {}) };
  const font: CSSProperties = { ...textCSS(st), ...(mid ? { fontVariantNumeric: 'tabular-nums' } : {}) };
  const fit = (body: ReactNode, deps: unknown[], extra?: CSSProperties) => <div style={{ ...box, ...extra }}><Fit fit={M.fitOf(st)} id={i.id} min={0.3} align={V[st.vAlign]} deps={[...deps, i, tint]}><div style={font}>{body}</div></Fit></div>;
  const around = (t: string) => M.wordsOf(i).split(M.VALUE).join(t);
  const words = (t: string) => fit(cased(t), [mid ? digits(t) : t]);
  const lyrics = (ps?: M.PlaySlide) => {
    const c = i.showChords ? ps?.slide.chords : undefined;
    if (!c) return words(M.plainText(ps?.slide));
    return fit(stageChords(c, s.chartKey, s.key, i.numbers).map((row, n) => <div key={n} style={{ marginBottom: '0.18em' }}>
      {row.map((g, k) => <span key={k} style={{ display: 'inline-block', verticalAlign: 'bottom', whiteSpace: 'pre' }}>
        <span style={{ display: 'block', fontSize: `${i.chordScale ?? 0.7}em`, fontWeight: 800, color: M.css(i.chordColor ?? M.REFRESH), minHeight: '1.2em', paddingRight: '0.25em' }}>{g.chord}</span>{cased(g.text) || ' '}
      </span>)}
    </div>), [c, s.key]);
  };
  const picture = (ps?: M.PlaySlide, theme?: M.Theme) => <div style={{ position: 'absolute', inset: 0, background: '#000', border: `${i.borderWidth ?? 1}px solid ${M.css(i.borderColor ?? M.rgba(0.5, 0.5, 0.5, 0.5))}`, borderRadius: i.cornerRadius ?? 4, overflow: 'hidden' }}>
    {ps && theme && <Canvas><Slide slide={ps.slide} theme={theme} slideMedia clock={clock} /></Canvas>}
  </div>;
  switch (i.kind) {
    case 'currentSlide': return picture(s.current, s.currentTheme);
    case 'nextSlide': return picture(s.next, s.nextTheme);
    case 'currentText': return lyrics(s.current);
    case 'nextText': return lyrics(s.next);
    case 'notes': return words(s.current?.slide.notes ?? '');
    case 'clock': return words(around(clockText(i.clockFormat ?? 'h:mm:ss', now)));
    case 'timer': {
      const t = clock.timers.find(x => x.def.id === i.timerID);
      if (!t) return null;
      const n = timerValue(t.def, t.run, now, clock.serviceTimes), text = formatTime(n), turned = timerColor(t.def, n);
      return fit(<>
        {(i.showLabel ?? true) && <div style={{ fontSize: '0.3em', color: M.css(i.labelColor ?? M.rgba(0.55, 0.55, 0.55)) }}>{t.def.name.toUpperCase()}</div>}
        <div style={{ color: turned ? M.css(turned) : n < 0 ? M.css(i.overrunColor ?? M.rgba(1, 0.27, 0.23)) : undefined }}>{text}</div>
      </>, [digits(text)]);
    }
    case 'videoCountdown': {
      if (i.of === 'music') {
        const a = s.music;
        if (!a?.long && !sample) return null;
        const text = !a?.long ? sample! : formatTime(Math.ceil(Math.max(0, a.long - a.at - (a.since ? (now - a.since) / 1000 : 0))));
        return fit(cased(around(text)), [digits(text)]);
      }
      const m = s.media, left = m && leftOf(m.ref, ((m.pausedAt ?? now) - m.startedAt) / 1000, m.ref.duration ?? 0), text = left === undefined ? sample : formatTime(Math.ceil(left));
      return text === undefined ? null : fit(cased(around(text)), [digits(text)]);
    }
    case 'screen': {
      const v = i.screenID ? s.screens?.[i.screenID] : undefined, k = v ? v.width / v.height / (i.box.w / i.box.h) : 1;
      return <div style={{ ...box, padding: 0, background: i.fill ? M.css(i.fill) : '#000', overflow: 'hidden' }}>{v && <div style={{ position: 'absolute', left: '50%', top: '50%', transform: 'translate(-50%, -50%)', width: k >= 1 ? '100%' : `${k * 100}%`, height: k >= 1 ? `${100 / k}%` : '100%', overflow: 'hidden' }}><Screen v={v} sound={sound} /></div>}</div>;
    }
    case 'stageMessage': return s.message ? fit(cased(s.message), [s.message], i.borderColor || i.fill ? undefined : { border: `${i.borderWidth ?? 4}px solid ${M.css(i.color)}`, borderRadius: i.cornerRadius ?? 16 }) : null;
    case 'groupName': return words(around((s.current?.group.name ?? '') + ((i.showKey ?? true) && s.current?.slide.chords && s.key ? `  ·  Key ${s.key}` : '')));
    // With nothing next there is no color to take, and no box.
    case 'nextGroup': return tied && !of ? null : words(of ? around(of.name) : '');
    case 'playlistItem': return words(around(s.itemName));
    default: return null;
  }
}
