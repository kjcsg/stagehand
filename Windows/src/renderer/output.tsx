// A window this computer sends out. It can cover several displays: whatever it draws is one frame, so the outputs in
// it, and a fill and its key, always show the same moment. It draws what it is sent and nothing else.
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { createRoot } from 'react-dom/client';
import './canvas.css';
import type { ScreenView, ShownSlide, Sound, SurfaceView, WallView } from '../core/view.ts';
import { bridge } from './bridge.ts';
import { Screen } from './screen.tsx';
import { SharedVideo } from './slide.tsx';
import { FrameRate, Pattern, ScreenName } from './patterns.tsx';

const pc = (n: number) => `${n * 100}%`;
const box = (r: { x: number; y: number; w: number; h: number }): CSSProperties => ({ position: 'absolute', left: pc(r.x), top: pc(r.y), width: pc(r.w), height: pc(r.h) });

/** The same picture, some seconds later. */
function later(v: ScreenView, by: number): ScreenView {
  const ms = by * 1000, s = (x?: ShownSlide) => x && { ...x, start: x.start + ms };
  return { ...v, layers: v.layers.map(l => ({ ...l, media: l.media && { ...l.media, startedAt: l.media.startedAt + ms, pausedAt: l.media.pausedAt && l.media.pausedAt + ms }, slide: s(l.slide), announcement: s(l.announcement), extra: s(l.extra) })) };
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
    <div data-part={p.id} style={{ ...box(at), overflow: 'hidden', filter: k || p.key || p.straight ? `url(#${id})` : undefined }}>
      {p.regions.map((r, i) => <div key={i} style={{ ...box(r), overflow: 'hidden' }}>{r.view && <Screen v={r.view} transparent={p.transparent} sound={r.audible ? { volume: sound.video, device: sound.device } : undefined} />}{(r.test || r.name) && <div className="fill" style={{ zIndex: 99, isolation: 'isolate' }}>{r.test && <Pattern t={r.test} w={r.w0} h={r.h0} logo={logo} />}{r.name && <ScreenName name={r.name} w={r.w0} h={r.h0} />}</div>}</div>)}
    </div></>;
}

function Output() {
  const [v, set] = useState<WallView>(), [size, setSize] = useState({ w: innerWidth, h: innerHeight });
  useEffect(() => { const off = bridge.onView(set), f = () => setSize({ w: innerWidth, h: innerHeight }); addEventListener('resize', f); bridge.ready(); return () => { off(); removeEventListener('resize', f); }; }, []);
  const many = useMemo(() => (v ? v.parts.reduce((n, p) => n + p.regions.length, 0) > 1 : false), [v]);
  return v ? <SharedVideo value={many}>{v.parts.map((p, i) => <Part key={p.id} part={p} sound={v.sound} logo={v.logo} size={size} n={i} />)}{v.frameRate && <FrameRate />}</SharedVideo> : null;
}
// The pointer hides on the church's screens but not on a test window.
document.body.classList.add(new URLSearchParams(location.search).get('kind') ?? 'display');
// A clicker works while a test window is in front.
addEventListener('keydown', e => {
  if (['ArrowRight', 'PageDown', ' '].includes(e.key)) bridge.key('next');
  if (['ArrowLeft', 'PageUp'].includes(e.key)) bridge.key('previous');
});
createRoot(document.getElementById('root')!).render(<Output />);
