// A slide and the things on it, on the 1920 by 1080 canvas.
import { createContext, memo, useContext, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react';
import * as M from '../core/model.ts';
import { afterOf } from '../core/playing.ts';
import { soundKey } from './mix.ts';
import { bridge, mediaURL } from './bridge.ts';
import { Deck, type Sound } from './deck.ts';
import { Camera, NDI } from './feeds.tsx';
import { Stenciled, stencil } from './paint.tsx';
import { momentOf, useStill, useTurned } from './stills.ts';
import { LiveOne } from './things.tsx';
import { Fit, Scrolling, V, Words, type Clock } from './words.tsx';

export { mediaURL };

const ending = (d: Deck, m: M.MediaRef) => { d.onEnd = () => { if (afterOf(m) !== 'hold') bridge.ended('media', m.id); }; };

/** On where several screens are drawn in one window: a video on more than one of them is played once and copied to each in the same frame. */
export const SharedVideo = createContext(false);
/** On inside the small slides of a list, which show small copies of their pictures. */
const Small = createContext(false);
const decks = new Map<string, Deck>();
/** A canvas, or two with the blurred copy behind, that a shared player draws on. */
function Drawn({ m, play, startedAt, pausedAt, sound, clock, bad }: { m: M.MediaRef; clock?: string; play?: string; startedAt?: number; pausedAt?: number; sound?: Sound; bad: () => void }) {
  const front = useRef<HTMLCanvasElement>(null), back = useRef<HTMLCanvasElement>(null), blur = !!m.adjust?.blurFill, key = JSON.stringify([m.id, m.path, play ?? startedAt]);
  useLayoutEffect(() => {
    let d = decks.get(key);
    if (!d) { d = new Deck(m); decks.set(key, d); }
    const mine = d, on = [front.current, back.current].filter(x => !!x);
    on.forEach(c => mine.show(c)); mine.onError = bad;
    if (mine.failed) bad();
    return () => { if (on.map(c => mine.hide(c)).pop()) queueMicrotask(() => { if (mine.empty && decks.get(key) === mine) { decks.delete(key); mine.release(); } }); };
  }, [key, blur]);
  useEffect(() => { const d = decks.get(key); if (d) { d.set(m); ending(d, m); } }, [key, m]);
  useEffect(() => decks.get(key)?.follow(startedAt, pausedAt, clock), [key, startedAt, pausedAt, clock]);
  useMoving(m, front, () => decks.get(key), [key]);
  // Only the screen with the sound changes it, and it goes quiet when that screen lets go.
  useEffect(() => { const d = decks.get(key); if (!d || !sound) return; d.hear(sound); return () => d.hear(undefined); }, [key, soundKey(sound)]);
  return <Framed m={m} back={blur ? s => <canvas ref={back} data-small="1" style={s} /> : undefined}>{s => <canvas ref={front} style={s} />}</Framed>;
}

// Blur is in the canvas's pixels, so a small preview is blurred as much as the screen.
const blurred = (n: number) => `blur(${(n / M.CANVAS.w) * 100}cqw)`;
const colored = (a: Partial<M.MediaAdjust>) => [a.brightness && `brightness(${1 + a.brightness})`, a.contrast !== undefined && `contrast(${a.contrast})`, a.saturation !== undefined && `saturate(${a.saturation})`, a.hue && `hue-rotate(${a.hue}deg)`, a.grayscale && `grayscale(${a.grayscale})`, a.sepia && `sepia(${a.sepia})`, a.invert && `invert(${a.invert})`, a.blur && blurred(a.blur)].filter(Boolean);
/** The part of the look that can change from frame to frame. */
function lookOf(a: Partial<M.MediaAdjust>) {
  const zoom = a.zoom ?? 1, moved = zoom !== 1 || a.offsetX || a.offsetY || a.flipH || a.flipV;
  return { transform: moved ? `translate(${((a.offsetX ?? 0) / M.CANVAS.w) * 100}%, ${((a.offsetY ?? 0) / M.CANVAS.h) * 100}%) scale(${zoom * (a.flipH ? -1 : 1)}, ${zoom * (a.flipV ? -1 : 1)})` : 'none', filter: colored(a).join(' ') || 'none', opacity: String(a.opacity ?? 1) };
}
/** Gives a picture the effects its markers call for, on every frame, in the same moment the frame is drawn. */
export function useMoving(m: M.MediaRef, el: RefObject<HTMLElement | null>, deck: () => Deck | undefined, deps: unknown[]) {
  useLayoutEffect(() => { if (!M.moving(m)) return; const off = deck()?.watch(t => { if (el.current) Object.assign(el.current.style, lookOf(M.adjustAt(m, t))); }); return () => { off?.(); if (el.current) Object.assign(el.current.style, lookOf(m.adjust ?? {})); }; }, [m, ...deps]);
}

/** Fits, turns, crops and colors a picture as its settings say. What is inside stays put as they change. */
export function Framed({ m, back, children }: { m: M.MediaRef; back?: (s: CSSProperties) => ReactNode; children: (s: CSSProperties) => ReactNode }) {
  const a = m.adjust ?? {}, quarter = a.rotation === 90 || a.rotation === 270, c = a.crop;
  const box = { position: 'absolute', inset: 0, width: '100%', height: '100%', ...(c ? { objectViewBox: `inset(${c.t * 100}% ${c.r * 100}% ${c.b * 100}% ${c.l * 100}%)` } : {}) } as CSSProperties;
  const style: CSSProperties = {
    ...box, objectFit: a.blurFill || a.scaling === 'fit' ? 'contain' : a.scaling === 'stretch' ? 'fill' : 'cover', objectPosition: `${a.alignX ?? 50}% ${a.alignY ?? 50}%`,
    ...lookOf(a),
  };
  // Turned a quarter, the picture fills a box with the frame's sides swapped.
  const turned: CSSProperties = a.rotation ? { position: 'absolute', left: '50%', top: '50%', width: quarter ? '100cqh' : '100cqw', height: quarter ? '100cqw' : '100cqh', transform: `translate(-50%, -50%) rotate(${a.rotation}deg)`, isolation: 'isolate' } : { position: 'absolute', inset: 0, isolation: 'isolate' };
  return <div className="fill" style={{ containerType: 'size', overflow: 'hidden' }}><div style={turned}>
    {back?.({ ...box, objectFit: 'cover', transform: `scale(${a.flipH ? -1.12 : 1.12}, ${a.flipV ? -1.12 : 1.12})`, filter: [...colored(a), blurred(50)].join(' '), opacity: a.opacity ?? 1 })}
    {children(style)}
    {a.tint && a.tint.a > 0 && <div className="fill" style={{ background: M.css(a.tint), mixBlendMode: 'multiply' }} />}
  </div></div>;
}

/** A picture, video or color filling its frame. A live video follows the clock, so every screen shows the same moment. */
export const Media = memo(function Media({ m, live, small, play, startedAt, pausedAt, sound, clock }: { m: M.MediaRef; live: boolean; /** Shown small, in a list. */ small?: boolean; clock?: string; play?: string; startedAt?: number; pausedAt?: number; sound?: Sound }) {
  const a = m.adjust ?? {}, ref = useRef<HTMLVideoElement>(null), [bad, setBad] = useState(false), deck = useRef<Deck>(undefined), src = mediaURL(m.path), at = momentOf(m);
  const tiny = (useContext(Small) || !!small) && !live && (m.kind === 'image' || m.kind === 'video'), still = useStill(m, at, tiny);
  const again = useTurned(); useEffect(() => setBad(false), [m.path, again]);
  // One screen on its own plays the video itself; copying it is only for sharing, soft loops and the blurred copy.
  const many = useContext(SharedVideo), drawn = live && m.kind === 'video' && (many || !!a.softLoop || !!a.blurFill), own = live && m.kind === 'video' && !drawn && !bad;
  useLayoutEffect(() => { if (!own || !ref.current) return; const d = (deck.current = new Deck(m, ref.current)); return () => { d.release(true); deck.current = undefined; }; }, [own, m.path]);
  useEffect(() => { const d = deck.current; if (d) { d.set(m); ending(d, m); } }, [m, own]);
  useEffect(() => deck.current?.follow(startedAt, pausedAt, clock), [m.path, own, startedAt, pausedAt, clock]);
  useMoving(m, ref, () => deck.current, [own]);
  useEffect(() => deck.current?.hear(sound), [m.path, own, soundKey(sound)]);

  if (m.kind === 'color') return <div className="fill" style={{ background: M.css(M.hex(m.path) ?? M.BLACK) }} />;
  if (live && m.kind === 'camera') return <Camera m={m} sound={sound} />;
  if (live && m.kind === 'ndi') return <NDI m={m} sound={sound} />;
  if (m.kind === 'camera' || m.kind === 'ndi') return <div className="fill input"><span>◉</span>{M.mediaName(m)}</div>;
  // A missing file is black in the room and named in the operator's previews.
  if (bad || still.missing || (m.kind !== 'image' && m.kind !== 'video')) return live ? null : (bad || still.missing ? <Gone name={M.mediaName(m)} why={still.missing ? undefined : 'Media missing or can’t be shown'} /> : <div className="fill missing">{M.mediaName(m)}</div>);
  if (drawn) return <Drawn m={m} play={play} startedAt={startedAt} pausedAt={pausedAt} clock={clock} sound={sound} bad={() => setBad(true)} />;
  if (tiny && !still.whole) return still.src ? <Framed m={m} back={a.blurFill ? s => <img src={still.src} style={s} draggable={false} /> : undefined}>{s => <img src={still.src} style={s} onError={() => setBad(true)} draggable={false} />}</Framed> : null;
  const pic = (s: CSSProperties) => (m.kind === 'image' ? <img src={src} style={s} onError={() => setBad(true)} draggable={false} />
    : <video crossOrigin="anonymous" ref={live ? ref : undefined} src={src + (live ? '' : `#t=${at}`)} style={s} muted playsInline preload={live ? 'auto' : 'metadata'} onError={() => setBad(true)} />);
  return <Framed m={m} back={a.blurFill ? pic : undefined}>{pic}</Framed>;
});

/** In place of media that isn't there: a mark to find it by, never on a screen in the room. */
const Gone = ({ name, why = 'Media missing' }: { name: string; why?: string }) => <div className="fill missing"><b>!</b><span>{why}</span><small>{name}</small></div>;

/** A picture placed on a slide. */
function Picture({ path, live }: { path: string; live: boolean }) {
  const tiny = useContext(Small) && !live, s = useStill({ id: path, path, kind: 'image', loop: false, muted: true }, 0, tiny), src = tiny && !s.whole && !s.missing ? s.src : mediaURL(path), [bad, setBad] = useState(false);
  useEffect(() => setBad(false), [path]);
  if (!live && (bad || s.missing)) return <Gone name={path.split(/[\\/]/).pop()!} why={s.missing ? undefined : 'Media missing or can’t be shown'} />;
  return src ? <img src={src} className="fill" style={{ objectFit: 'contain' }} onError={() => setBad(true)} draggable={false} /> : null;
}

function Shape({ e }: { e: M.SlideElement }) {
  const { w, h } = e.box, line = e.shape === 'line', lw = line ? Math.max(2, e.strokeWidth) : e.strokeWidth, i = lw / 2;
  const p = { fill: line ? 'none' : M.css(e.fill ?? M.rgba(1, 1, 1, 0.9)), stroke: lw ? M.css(e.stroke ?? M.WHITE) : 'none', strokeWidth: lw };
  return <svg width={w} height={h} style={{ position: 'absolute', inset: 0, overflow: 'visible' }}>
    {e.shape === 'rectangle' && <rect x={i} y={i} width={Math.max(0, w - lw)} height={Math.max(0, h - lw)} rx={Math.min(e.cornerRadius, w / 2, h / 2)} {...p} />}
    {e.shape === 'ellipse' && <ellipse cx={w / 2} cy={h / 2} rx={Math.max(0, w / 2 - i)} ry={Math.max(0, h / 2 - i)} {...p} />}
    {e.shape === 'triangle' && <polygon points={`${w / 2},0 ${w},${h} 0,${h}`} strokeLinejoin="round" {...p} />}
    {line && <line x1={0} x2={w} y1={h / 2} y2={h / 2} strokeLinecap="round" {...p} />}
  </svg>;
}

export function Element({ e, theme, themeBox = true, live, start, clicks, clock }: { e: M.SlideElement; theme: M.Theme; themeBox?: boolean; live: boolean; start?: number; clicks?: number[]; clock?: Clock }) {
  // Words in the usual box follow the theme's, so a lower third theme moves them down.
  const st = M.styleOf(e, theme.text), fit = M.fitOf(st), [high, setHigh] = useState<number>(), follows = themeBox && e.kind === 'text' && M.isSafe(e.box), set = follows ? theme.textBox : e.box, turned = e.rotation || (follows ? theme.textTurn : 0);
  const m = st.margins, pad = e.kind !== 'text' || st.scroll ? undefined : m ? `${m.t}px ${m.r}px ${m.b}px ${m.l}px` : e.fill ? '16px' : '0';
  const b = e.kind === 'text' && !st.scroll && fit === 'box' && high !== undefined ? M.tall(set, st.vAlign, high) : set, r = Math.min(e.cornerRadius, b.w / 2, b.h / 2);
  const src = e.source?.media?._0, ds = e.dropShadow, soft = e.feather * 2;
  const paint = e.kind === 'text' && !e.shows && !st.scroll && st.paint && (st.paint.kind !== 'media' || st.paint.media) ? st.paint : undefined;
  const words = (s: M.TextStyle, main = false) => <Fit fit={fit} id={main ? e.id : undefined} onHeight={main && fit === 'box' ? h => setHigh(h + (m ? m.t + m.b : e.fill ? 32 : 0)) : undefined} align={V[s.vAlign]} deps={[e.text, e.spans, st, b.w, b.h, pad]}><Words text={e.text} spans={e.spans} style={s} clock={clock} start={live && main ? start : undefined} clicks={clicks} /></Fit>;
  // Words cut out of it leave the box to be drawn by them.
  const behind = (cut?: CSSProperties) => paint?.kind === 'cut' && !cut ? null : <div className="fill" style={cut}>
    {e.fill && <div className="fill" style={{ background: M.css(e.fill), borderRadius: r }} />}
    {src && <div className="fill" style={{ borderRadius: r, overflow: 'hidden' }}><Media m={src} live={live} startedAt={start} /></div>}
    {e.stroke && e.strokeWidth > 0 && <div className="fill" style={{ border: `${e.strokeWidth}px solid ${M.css(e.stroke)}`, borderRadius: r }} />}</div>;
  const fade = (d: string) => `linear-gradient(to ${d}, transparent, #000 ${soft}px, #000 calc(100% - ${soft}px), transparent)`;
  const turn = [turned && `rotate(${turned}deg)`, (e.flipX || e.flipY) && `scale(${e.flipX ? -1 : 1}, ${e.flipY ? -1 : 1})`];
  return <div style={{
    position: 'absolute', left: b.x, top: b.y, width: b.w, height: b.h, opacity: e.opacity, transform: turn.filter(Boolean).join(' ') || undefined,
    filter: ds ? `drop-shadow(${ds.x ?? 0}px ${ds.y ?? 4}px ${ds.blur ?? 10}px ${M.css(ds.color ?? M.BLACK)})` : undefined,
    ...(soft > 0 ? { maskImage: `${fade('right')}, ${fade('bottom')}`, maskComposite: 'intersect' } : {}),
  }}>
    {e.kind === 'shape' ? <Shape e={e} /> : behind()}
    {e.shows && <div className="fill" style={{ padding: pad }}><div style={{ position: 'relative', width: '100%', height: '100%' }}><LiveOne e={e} style={st} live={live} clock={clock} /></div></div>}
    {e.kind === 'text' && !e.shows && (st.scroll ? <Scrolling text={e.text} style={st} w={b.w} h={b.h} live={live} />
      : <><div className="fill" style={{ padding: pad, visibility: paint && paint.kind !== 'media' ? 'hidden' : undefined }}>{words(paint ? { ...st, color: M.CLEAR, gradient: undefined, underline: undefined, strike: undefined } : st, true)}</div>
        {paint && <Stenciled deps={[e.text, e.spans, st, b.w, b.h, pad]} words={<div className="fill" style={{ padding: pad }}>{words({ ...st, color: M.WHITE, shadow: false, glow: undefined, gradient: undefined, lineBox: undefined, outline: 0, animation: undefined })}</div>}>
          {url => (!url ? null : paint.kind === 'cut' ? behind(stencil(url, true)) : paint.kind === 'media' ? <div className="fill" style={stencil(url)}><Media m={paint.media!} live={live} startedAt={start} /></div>
            : <div className="fill" style={{ ...stencil(url), backdropFilter: paint.kind === 'invert' ? 'invert(1)' : `blur(${paint.amount ?? 20}px)` }} />)}</Stenciled>}</>)}
    {e.kind === 'image' && e.imagePath && <Picture path={e.imagePath} live={live} />}
    {e.kind === 'media' && e.media && <div className="fill" style={{ borderRadius: r, overflow: 'hidden' }}><Media m={e.media} live={live} startedAt={start} /></div>}
  </div>;
}

/** Goes at a set moment, the same on every screen whenever each of them began drawing it. */
function FadesOut({ at, children }: { at: number; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => { const a = ref.current!.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 800, delay: at - Date.now(), fill: 'both' }); return () => a.cancel(); }, [at]);
  return <div ref={ref} className="fill" data-fades>{children}</div>;
}

/** `slideMedia` draws the media a slide fires under its words, for thumbnails. */
/** How far back one of the usual layers is. */
const depth = (e: M.SlideElement) => M.LAYERS.findIndex(l => l.id === e.layerID);
export const Slide = memo(function Slide({ slide, theme, themeBackground = true, live = false, slideMedia = false, start, clicks, themeStart, fades, clock }: {
  slide: M.Slide; theme: M.Theme; themeBackground?: boolean; live?: boolean; slideMedia?: boolean; start?: number; /** When each press of Next came, for words that wait for them. */ clicks?: number[]; /** When its theme went up, for the theme's own video. */ themeStart?: number; fades?: number; clock?: Clock;
}) {
  const own = slideMedia ? [slide.media, ...Object.values(slide.layerMedia ?? {})].find(m => m && m.kind !== 'audio') : undefined;
  // An output is given one layer's things at a time. A small picture of a slide has them all, those on other layers in front.
  const things = (front: boolean) => theme.elements?.filter(e => front === (!live && !!e.layerID && e.layerID !== 'media')).sort((a, b) => (front ? depth(b) - depth(a) : 0)).map(e => <Element key={e.id} e={e} theme={theme} themeBox={false} live={live} clock={clock} />);
  return <div className="canvas">
    {own ? <Media m={own} live={false} /> : themeBackground && <>
      {theme.background.a > 0 && <div className="fill" style={{ background: M.css(theme.background) }} />}
      {theme.media && <Media m={theme.media} live={live} startedAt={themeStart ?? start} />}
    </>}
    {slide.background && <div className="fill" style={{ background: M.css(slide.background) }} />}
    {things(false)}
    {slide.elements.map(e => { const x = <Element key={e.id} e={e} theme={theme} live={live} start={start} clicks={clicks} clock={clock} />; return fades && start && e.id === 'copyright' ? <FadesOut key={`${e.id} ${start} ${fades}`} at={start + fades * 1000}>{x}</FadesOut> : x; })}
    {things(true)}
  </div>;
});

/** Fits the 1920 by 1080 canvas in its frame. */
export function Canvas({ children, background, small = false, top = false }: { children: ReactNode; background?: string; /** One of the small slides in a list. */ small?: boolean; /** Shows what reaches past the canvas, on a screen of another shape. */ top?: boolean }) {
  const ref = useRef<HTMLDivElement>(null), [s, set] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current!, size = () => set(Math.min(el.clientWidth / M.CANVAS.w, el.clientHeight / M.CANVAS.h));
    size();
    const o = new ResizeObserver(size);
    o.observe(el);
    return () => o.disconnect();
  }, []);
  return <div ref={ref} className="fill" style={{ background, overflow: top ? 'visible' : 'hidden' }}>
    <div style={{ position: 'absolute', left: '50%', top: '50%', width: M.CANVAS.w, height: M.CANVAS.h, transform: `translate(-50%, -50%) scale(${s})` }}>{s > 0 && <Small.Provider value={small}>{children}</Small.Provider>}</div>
  </div>;
}
