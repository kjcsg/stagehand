// A slide and the things on it, on the 1920 by 1080 canvas.
import { memo, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import * as M from '../core/model.ts';
import { endOf } from '../core/live.ts';
import { bridge } from './bridge.ts';
import { Fit, Scrolling, V, Words, type Clock } from './words.tsx';

export const mediaURL = (path: string) => `media://file/${encodeURIComponent(path)}`;

/** A picture, video or color filling its frame. A live video follows the clock, so every screen shows the same moment. */
export const Media = memo(function Media({ m, live, startedAt, pausedAt, audible = false }: { m: M.MediaRef; live: boolean; startedAt?: number; pausedAt?: number; audible?: boolean }) {
  const a = m.adjust ?? {}, ref = useRef<HTMLVideoElement>(null), [bad, setBad] = useState(false), end = endOf(m), speed = a.speed ?? 1, from = a.inPoint ?? 0;
  useEffect(() => setBad(false), [m.path]);
  useEffect(() => {
    const v = ref.current;
    if (!v || !live) return;
    const seek = () => {
      const long = Math.min(a.outPoint ?? Infinity, v.duration || Infinity) - from, gone = startedAt ? (((pausedAt ?? Date.now()) - startedAt) / 1000) * speed : 0;
      const want = from + (Number.isFinite(long) && long > 0 ? (end === 'loop' ? gone % long : Math.min(gone, long - 0.05)) : 0);
      if (Math.abs(v.currentTime - want) > 0.35) v.currentTime = Math.max(0, want);
    };
    const go = () => { v.playbackRate = Math.min(8, Math.max(0.1, speed)); seek(); if (pausedAt) v.pause(); else void v.play().catch(() => {}); };
    const finished = () => {
      if (end === 'loop') { v.currentTime = from; void v.play().catch(() => {}); return; }
      v.pause();
      if (end === 'clear') bridge.ended('media', m.id);
    };
    const tick = () => { if (a.outPoint !== undefined && v.currentTime >= a.outPoint) finished(); };
    v.addEventListener('loadedmetadata', go); v.addEventListener('ended', finished); v.addEventListener('timeupdate', tick);
    if (v.readyState >= 1) go();
    return () => { v.removeEventListener('loadedmetadata', go); v.removeEventListener('ended', finished); v.removeEventListener('timeupdate', tick); };
  }, [m, live, startedAt, pausedAt]);
  useEffect(() => { const v = ref.current; if (v) { v.muted = !audible || m.muted; v.volume = Math.min(1, Math.max(0, a.volume ?? 1)); } }, [audible, m]);

  if (m.kind === 'color') return <div className="fill" style={{ background: M.css(M.hex(m.path) ?? M.BLACK) }} />;
  // A missing file is black in the room and named in the operator's previews.
  if (bad || (m.kind !== 'image' && m.kind !== 'video')) return live ? null : <div className="fill missing">{bad ? 'Missing: ' : ''}{M.mediaName(m)}</div>;
  const zoom = a.zoom ?? 1, moved = zoom !== 1 || a.offsetX || a.offsetY || a.flipH || a.flipV;
  const look = [a.brightness && `brightness(${1 + a.brightness})`, a.contrast !== undefined && `contrast(${a.contrast})`, a.saturation !== undefined && `saturate(${a.saturation})`, a.blur && `blur(${a.blur}px)`];
  const style: CSSProperties = {
    position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: a.scaling === 'fit' ? 'contain' : a.scaling === 'stretch' ? 'fill' : 'cover',
    transform: moved ? `translate(${((a.offsetX ?? 0) / M.CANVAS.w) * 100}%, ${((a.offsetY ?? 0) / M.CANVAS.h) * 100}%) scale(${zoom * (a.flipH ? -1 : 1)}, ${zoom * (a.flipV ? -1 : 1)})` : undefined,
    filter: look.filter(Boolean).join(' ') || undefined,
  };
  if (m.kind === 'image') return <img src={mediaURL(m.path)} style={style} onError={() => setBad(true)} draggable={false} />;
  return <video ref={ref} src={mediaURL(m.path) + (live ? '' : `#t=${from + 0.5}`)} style={style} muted playsInline preload={live ? 'auto' : 'metadata'} onError={() => setBad(true)} />;
});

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

export function Element({ e, theme, themeBox = true, live, start, clock }: { e: M.SlideElement; theme: M.Theme; themeBox?: boolean; live: boolean; start?: number; clock?: Clock }) {
  // Words in the usual box follow the theme's, so a lower third theme moves them down.
  const b = themeBox && e.kind === 'text' && M.isSafe(e.box) ? theme.textBox : e.box, st = M.styleOf(e, theme.text), r = Math.min(e.cornerRadius, b.w / 2, b.h / 2);
  const src = e.source?.media?._0, ds = e.dropShadow, soft = e.feather * 2;
  const fade = (d: string) => `linear-gradient(to ${d}, transparent, #000 ${soft}px, #000 calc(100% - ${soft}px), transparent)`;
  const turn = [e.rotation && `rotate(${e.rotation}deg)`, (e.flipX || e.flipY) && `scale(${e.flipX ? -1 : 1}, ${e.flipY ? -1 : 1})`];
  return <div style={{
    position: 'absolute', left: b.x, top: b.y, width: b.w, height: b.h, opacity: e.opacity, transform: turn.filter(Boolean).join(' ') || undefined,
    filter: ds ? `drop-shadow(${ds.x ?? 0}px ${ds.y ?? 4}px ${ds.blur ?? 10}px ${M.css(ds.color ?? M.BLACK)})` : undefined,
    ...(soft > 0 ? { maskImage: `${fade('right')}, ${fade('bottom')}`, maskComposite: 'intersect' } : {}),
  }}>
    {e.kind === 'shape' ? <Shape e={e} /> : <>
      {e.fill && <div className="fill" style={{ background: M.css(e.fill), borderRadius: r }} />}
      {src && <div className="fill" style={{ borderRadius: r, overflow: 'hidden' }}><Media m={src} live={live} startedAt={start} /></div>}
      {e.stroke && e.strokeWidth > 0 && <div className="fill" style={{ border: `${e.strokeWidth}px solid ${M.css(e.stroke)}`, borderRadius: r }} />}
    </>}
    {e.kind === 'text' && (st.scroll ? <Scrolling text={e.text} style={st} w={b.w} h={b.h} live={live} />
      : <div className="fill" style={{ padding: e.fill ? 16 : 0 }}><Fit on={st.shrinkToFit} align={V[st.vAlign]} deps={[e.text, e.spans, st, b.w, b.h]}><Words text={e.text} spans={e.spans} style={st} clock={clock} start={live ? start : undefined} /></Fit></div>)}
    {e.kind === 'image' && e.imagePath && <img src={mediaURL(e.imagePath)} className="fill" style={{ objectFit: 'contain' }} draggable={false} />}
    {e.kind === 'media' && e.media && <div className="fill" style={{ borderRadius: r, overflow: 'hidden' }}><Media m={e.media} live={live} startedAt={start} /></div>}
  </div>;
}

/** `slideMedia` draws the media a slide fires under its words, for thumbnails. */
export const Slide = memo(function Slide({ slide, theme, themeBackground = true, live = false, slideMedia = false, start, clock }: {
  slide: M.Slide; theme: M.Theme; themeBackground?: boolean; live?: boolean; slideMedia?: boolean; start?: number; clock?: Clock;
}) {
  const own = slideMedia && slide.media && slide.media.kind !== 'audio' ? slide.media : undefined;
  return <div className="canvas">
    {own ? <Media m={own} live={false} /> : themeBackground && <>
      {theme.background.a > 0 && <div className="fill" style={{ background: M.css(theme.background) }} />}
      {theme.media && <Media m={theme.media} live={live} startedAt={start} />}
    </>}
    {slide.background && <div className="fill" style={{ background: M.css(slide.background) }} />}
    {slide.elements.map(e => <Element key={e.id} e={e} theme={theme} live={live} start={start} clock={clock} />)}
  </div>;
});

/** Fits the 1920 by 1080 canvas in its frame. */
export function Canvas({ children, background }: { children: ReactNode; background?: string }) {
  const ref = useRef<HTMLDivElement>(null), [s, set] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current!, size = () => set(Math.min(el.clientWidth / M.CANVAS.w, el.clientHeight / M.CANVAS.h));
    size();
    const o = new ResizeObserver(size);
    o.observe(el);
    return () => o.disconnect();
  }, []);
  return <div ref={ref} className="fill" style={{ background, overflow: 'hidden' }}>
    <div style={{ position: 'absolute', left: '50%', top: '50%', width: M.CANVAS.w, height: M.CANVAS.h, transform: `translate(-50%, -50%) scale(${s})` }}>{s > 0 && children}</div>
  </div>;
}
