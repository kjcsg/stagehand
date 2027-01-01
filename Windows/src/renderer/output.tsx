// A window this computer sends out. It can cover several displays: whatever it draws is one frame, so the outputs in
// it, and a fill and its key, always show the same moment. It draws what it is sent and nothing else.
import { createElement, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import './canvas.css';
import type { ScreenView, ShownSlide, Sound, SurfaceView, WallView } from '../core/view.ts';
import { pin, plain } from '../core/mix.ts';
import { bridge, turnedNow } from './bridge.ts';
import { Screen } from './screen.tsx';
import { SharedVideo } from './slide.tsx';
import { FrameRate, Pattern, ScreenName } from './patterns.tsx';

const Red = 'feFuncR', Green = 'feFuncG', Blue = 'feFuncB';
const pc = (n: number) => `${n * 100}%`;
const box = (r: { x: number; y: number; w: number; h: number }): CSSProperties => ({ position: 'absolute', left: pc(r.x), top: pc(r.y), width: pc(r.w), height: pc(r.h) });

/** The same picture, some seconds later. */
/** All of it some seconds later. A video is then another showing, as outputs drawn in one window share the player of the same one. */
function later(v: ScreenView, by: number): ScreenView {
  const ms = by * 1000, s = (x?: ShownSlide) => x && { ...x, start: x.start + ms, ...(x.themeStart ? { themeStart: x.themeStart + ms } : {}), ...(x.clicks ? { clicks: x.clicks.map(t => t + ms) } : {}) };
  return { ...v, layers: v.layers.map(l => ({ ...l, media: l.media && { ...l.media, play: `${l.media.play ?? l.media.startedAt} ${by}`, startedAt: l.media.startedAt + ms, pausedAt: l.media.pausedAt && l.media.pausedAt + ms }, slide: s(l.slide), announcement: s(l.announcement), extra: s(l.extra), themed: s(l.themed) })) };
}
function useDelayed(p: SurfaceView): SurfaceView {
  const [shown, set] = useState(p), waiting = useRef(new Set<ReturnType<typeof setTimeout>>());
  useEffect(() => {
    if (!p.delay) return;
    const t = setTimeout(() => { waiting.current.delete(t); set({ ...p, regions: p.regions.map(r => ({ ...r, view: r.view && later(r.view, p.delay) })) }); }, p.delay * 1000);
    waiting.current.add(t);
  }, [p]);
  useEffect(() => () => waiting.current.forEach(clearTimeout), []);
  // Where it goes is never late, only what it shows.
  return p.delay ? { ...shown, at: p.at, matte: p.matte } : p;
}

/** The picture with its corners and colors put right. The key goes the same way, so it still fits its fill. */
function Fitted({ p, w, h, id, children }: { p: SurfaceView; w: number; h: number; id: string; children: ReactNode }) {
  const t = plain(p.tint) ? undefined : p.tint!, c = t?.contrast ?? 1, moved = pin(p.corners, w, h);
  return <>{t && <svg width="0" height="0" style={{ position: 'absolute' }}><filter id={id} x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB">
    <feColorMatrix type="saturate" values={String(t.saturation ?? 1)} />
    <feComponentTransfer>{([[Red, t.red], [Green, t.green], [Blue, t.blue]] as const).map(([F, v], i) => <F key={i} type="linear" slope={c * (v ?? 1)} intercept={((1 - c) / 2) * (v ?? 1) + (t.brightness ?? 0)} />)}</feComponentTransfer>
    <feComponentTransfer>{[Red, Green, Blue].map((F, i) => createElement(F, { key: i, type: 'gamma', exponent: 1 / (t.gamma ?? 1) } as object))}</feComponentTransfer>
  </filter></svg>}<div className="fill" style={{ transform: moved, transformOrigin: '0 0', filter: t && `url(#${id})` }}>{children}</div></>;
}

function Part({ part, sound, size, n, logo }: { part: SurfaceView; sound: Sound; logo?: string; size: { w: number; h: number }; n: number }) {
  const p = useDelayed(part), at = p.at, k = p.matte, w = size.w, h = size.h, id = `matte${n}`;
  // One filter takes the fill as drawn, keeps it, and lays its matte down beside it: the same pixels, once.
  const dx = k ? (k.x - at.x) * w : 0, dy = k ? (k.y - at.y) * h : 0, W = at.w * w, H = at.h * h;
  return <>
    {(k || p.key || p.straight) && <svg width="0" height="0" style={{ position: 'absolute' }}><filter id={id} filterUnits="userSpaceOnUse" x={Math.min(0, dx)} y={Math.min(0, dy)} width={W + Math.abs(dx)} height={H + Math.abs(dy)} colorInterpolationFilters="sRGB">
      <feColorMatrix in="SourceGraphic" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 1 0" result="white" />
      {p.straight && !p.key && <feColorMatrix in="SourceGraphic" x={0} y={0} width={W} height={H} values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 0 1" result="whole" />}
      {k && <><feOffset in="white" dx={dx} dy={dy} result="moved" /><feMerge><feMergeNode in="moved" /><feMergeNode in={p.straight ? 'whole' : 'SourceGraphic'} /></feMerge></>}
    </filter></svg>}
    <div data-part={p.id} style={{ ...box(at), overflow: 'hidden', filter: k || p.key || p.straight ? `url(#${id})` : undefined }}><Fitted p={p} w={W} h={H} id={`tint${n}`}>
      {p.regions.map((r, i) => <div key={i} style={{ ...box(r), overflow: 'hidden' }}>{r.view && <Screen v={r.view} transparent={p.transparent} sound={r.audible ? { volume: sound.video, device: sound.device, mix: sound.mix } : undefined} />}{(r.test || r.name) && <div className="fill" style={{ zIndex: 99, isolation: 'isolate' }}>{r.test && <Pattern t={r.test} w={r.w0} h={r.h0} logo={logo} delay={part.delay} />}{r.name && <ScreenName name={r.name} w={r.w0} h={r.h0} />}</div>}</div>)}
    </Fitted></div></>;
}

function Output() {
  const [v, set] = useState<WallView>(), [size, setSize] = useState({ w: innerWidth, h: innerHeight });
  useEffect(() => { const off = bridge.onView(v => { turnedNow(v.turned); set(v); }), f = () => setSize({ w: innerWidth, h: innerHeight }); addEventListener('resize', f); bridge.ready(); return () => { off(); removeEventListener('resize', f); }; }, []);
  const many = useMemo(() => (v ? v.parts.reduce((n, p) => n + p.regions.length, 0) > 1 : false), [v]);
  const by = v?.shape ? Math.min(size.w, size.h * v.shape) : 0, at = v?.shape ? { w: Math.round(by), h: Math.round(by / v.shape) } : size;
  return v ? <SharedVideo value={many}><div data-picture style={{ position: 'absolute', left: Math.floor((size.w - at.w) / 2), top: Math.floor((size.h - at.h) / 2), width: at.w, height: at.h, background: v.shape ? '#000' : undefined }}>{v.parts.map((p, i) => <Part key={p.id} part={p} sound={v.sound} logo={v.logo} size={at} n={i} />)}</div>{v.frameRate && <FrameRate />}</SharedVideo> : null;
}
// The pointer hides on the church's screens but not on a test window.
document.body.classList.add(new URLSearchParams(location.search).get('kind') ?? 'display');
// A clicker works while a test window is in front.
addEventListener('keydown', e => {
  if (['ArrowRight', 'PageDown', ' '].includes(e.key)) bridge.key('next');
  if (['ArrowLeft', 'PageUp'].includes(e.key)) bridge.key('previous');
});
createRoot(document.getElementById('root')!).render(<Output />);
