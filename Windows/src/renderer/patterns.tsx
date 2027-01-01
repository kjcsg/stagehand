// Test pictures for lining up screens, and each screen's name on itself.
import { useEffect, useRef, type CSSProperties } from 'react';
import type { TestPicture } from '../core/api.ts';
import { mediaURL } from './slide.tsx';

/** Something drawn again on every frame, as it was so many seconds ago. */
function Moving({ w, h, by, draw }: { w: number; h: number; by: number; draw: (c: CanvasRenderingContext2D, seconds: number) => void }) {
  const ref = useRef<HTMLCanvasElement>(null), now = useRef({ draw, by }); now.current = { draw, by };
  useEffect(() => { let id = 0; const f = () => { const c = ref.current?.getContext('2d'); if (c) { c.clearRect(0, 0, w, h); now.current.draw(c, Date.now() / 1000 - now.current.by); } id = requestAnimationFrame(f); }; f(); return () => cancelAnimationFrame(id); }, [w, h]);
  return <canvas ref={ref} width={w} height={h} className="fill" />;
}
const bounce = (v: number, room: number) => { const m = ((v % (2 * room)) + 2 * room) % (2 * room); return m > room ? 2 * room - m : m; };

export function Pattern({ t, w, h, logo, delay = 0 }: { /** The output's own delay in seconds, so that timing can be lined up by eye. */ delay?: number; t: TestPicture; w: number; h: number; logo?: string }) {
  const all: CSSProperties = { background: t.back }, step = Math.max(8, t.spacing), lines = (n: number) => Array.from({ length: Math.ceil(n / 2 / step) * 2 + 1 }, (_, i) => n / 2 + (i - Math.ceil(n / 2 / step)) * step);
  const grid = (color: string, o = 1) => <g stroke={color} strokeWidth={Math.max(1, h / 1080)} opacity={o}>{lines(w).map(x => <line key={'x' + x} x1={x} x2={x} y1={0} y2={h} />)}{lines(h).map(y => <line key={'y' + y} y1={y} y2={y} x1={0} x2={w} />)}</g>;
  const svg = (inside: React.ReactNode) => <svg className="fill" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none">{inside}</svg>, thick = Math.max(2, h / 360);
  switch (t.pattern) {
    case 'grid': return <div className="fill" style={all}>{svg(<>{grid(t.color, 0.55)}<g fill="none" stroke="#fff" strokeWidth={thick}><rect x={thick / 2} y={thick / 2} width={w - thick} height={h - thick} /><line x1={0} y1={0} x2={w} y2={h} /><line x1={w} y1={0} x2={0} y2={h} /><line x1={w / 2} x2={w / 2} y1={0} y2={h} /><line y1={h / 2} y2={h / 2} x1={0} x2={w} /><circle cx={w / 2} cy={h / 2} r={Math.min(w, h) / 2 - thick} /></g></>)}</div>;
    case 'bars': { const c = ['#bfbfbf', '#bfbf00', '#00bfbf', '#00bf00', '#bf00bf', '#bf0000', '#0000bf']; return <div className="fill" style={{ background: '#000' }}>{svg(<>{c.map((f, i) => <rect key={f} fill={f} x={(w * i) / 7} width={w / 7 + 1} y={0} height={h * 0.7} />)}{Array.from({ length: 16 }, (_, i) => <rect key={i} fill={`rgb(${i * 17},${i * 17},${i * 17})`} x={(w * i) / 16} width={w / 16 + 1} y={h * 0.7} height={h * 0.3} />)}</>)}</div>; }
    case 'gray': return <div className="fill">{[0, 1].map(k => <div key={k} style={{ position: 'absolute', left: 0, width: '100%', top: `${k * 50}%`, height: '50%', background: k ? undefined : 'linear-gradient(90deg,#000,#fff)', display: 'flex' }}>{k === 1 && Array.from({ length: 11 }, (_, i) => { const v = Math.round((10 - i) * 25.5); return <i key={i} style={{ flex: 1, background: `rgb(${v},${v},${v})` }} />; })}</div>)}</div>;
    case 'focus': return <div className="fill" style={{ background: '#fff' }}>{svg(<>{[[0, 0], [w, 0], [0, h], [w, h], [w / 2, h / 2]].map(([x, y], k) => <g key={k} transform={`translate(${x} ${y})`} fill="none" stroke="#000" strokeWidth={Math.max(1, h / 540)}>{Array.from({ length: 24 }, (_, i) => <circle key={i} r={((i + 1) * h) / 90} />)}{Array.from({ length: 36 }, (_, i) => <line key={'l' + i} x1={0} y1={0} x2={Math.cos((i * Math.PI) / 18) * h * 0.4} y2={Math.sin((i * Math.PI) / 18) * h * 0.4} />)}</g>)}</>)}</div>;
    case 'solid': return <div className="fill" style={{ background: t.color }} />;
    case 'words': return <div className="fill" style={{ background: t.back, color: t.color, overflow: 'hidden', padding: '3%', lineHeight: 1.25, whiteSpace: 'nowrap', fontFamily: 'Figtree' }}>{[2, 2.5, 3, 4, 5, 7, 9, 12, 16].map(p => <div key={p} style={{ fontSize: (h * p) / 100 }}>{t.words || 'The quick brown fox'} <small>{Math.round((h * p) / 100)} px</small></div>)}</div>;
    case 'lines': return <div className="fill" style={all}><Moving w={w} h={h} by={delay} draw={(c, s) => { c.fillStyle = t.color; const p = s * t.speed; c.fillRect(((p * w) / 4) % w, 0, thick, h); c.fillRect(0, ((p * h) / 4) % h, w, thick); }} /></div>;
    case 'sweep': return <div className="fill" style={all}>{svg(grid(t.color, 0.3))}<Moving w={w} h={h} by={delay} draw={(c, s) => { const a = s * t.speed * 1.5, g = c.createConicGradient(a, w / 2, h / 2); g.addColorStop(0, 'transparent'); g.addColorStop(0.75, 'transparent'); g.addColorStop(1, t.color); c.fillStyle = g; c.fillRect(0, 0, w, h); }} /></div>;
    case 'logo': return <div className="fill" style={all}>{logo ? <Logo src={mediaURL(logo)} w={w} h={h} speed={t.speed} by={delay} /> : <Moving w={w} h={h} by={delay} draw={(c, s) => { const z = h / 6; c.fillStyle = t.color; c.fillRect(bounce(s * t.speed * w * 0.12, w - z), bounce(s * t.speed * h * 0.17, h - z), z, z); }} />}</div>;
    case 'sync': return <div className="fill" style={{ background: '#000' }}><Moving w={w} h={h} by={delay} draw={(c, s) => {
      // Once every two seconds the bar meets the middle and the picture flashes, with a click from this computer.
      const at = s % 2, near = at < 1 ? at : at - 2, y = h * 0.6; c.fillStyle = '#fff';
      if (Math.abs(near) < 0.035) c.fillRect(0, 0, w, h * 0.3);
      for (let i = -10; i <= 10; i++) c.fillRect(w / 2 + (i * w) / 22 - 1, y - (i % 5 ? 12 : 30) * (h / 1080), thick / 2, (i % 5 ? 24 : 60) * (h / 1080));
      c.fillStyle = t.color; c.fillRect(w / 2 + (near * 10 * w) / 22 - thick, y - h * 0.08, thick * 2, h * 0.16);
      c.fillStyle = '#fff'; c.font = `${h / 24}px Figtree`; c.textAlign = 'center'; c.fillText(`${near > 0 ? '+' : ''}${Math.round(near * 1000)} ms`, w / 2, h * 0.82);
    }} /></div>;
  }
}
function Logo({ src, w, h, speed, by }: { by: number; src: string; w: number; h: number; speed: number }) {
  const ref = useRef<HTMLImageElement>(null);
  useEffect(() => { let id = 0; const f = () => { const i = ref.current; if (i) { const s = (Date.now() / 1000 - by) * speed, k = i.parentElement!.clientWidth / w; i.style.transform = `translate(${bounce(s * w * 0.12, w - i.clientWidth / k) * k}px, ${bounce(s * h * 0.17, h - i.clientHeight / k) * k}px)`; } id = requestAnimationFrame(f); }; f(); return () => cancelAnimationFrame(id); }, [w, h, speed, by]);
  return <img ref={ref} src={src} style={{ position: 'absolute', left: 0, top: 0, width: '25%', maxHeight: '40%', objectFit: 'contain' }} />;
}

export function ScreenName({ name, w, h }: { name: string; w: number; h: number }) {
  return <svg className="fill" viewBox={`0 0 ${w} ${h}`}><rect x={w * 0.1} y={h * 0.36} width={w * 0.8} height={h * 0.28} rx={h / 40} fill="rgb(0 0 0 / .8)" stroke="#fff" strokeWidth={h / 270} /><g fill="#fff" textAnchor="middle" fontFamily="Figtree"><text x={w / 2} y={h * 0.5} fontSize={Math.min(h / 9, (w * 1.3) / Math.max(8, name.length))} fontWeight={700}>{name}</text><text x={w / 2} y={h * 0.59} fontSize={h / 22}>{w} × {h}</text></g></svg>;
}

/** Frames drawn in the last second, in the corner. */
export function FrameRate() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { let id = 0, n = 0, from = performance.now(); const f = (t: number) => { n++; if (t - from >= 1000) { if (ref.current) ref.current.textContent = `${Math.round((n * 1000) / (t - from))} frames a second`; n = 0; from = t; } id = requestAnimationFrame(f); }; id = requestAnimationFrame(f); return () => cancelAnimationFrame(id); }, []);
  return <div ref={ref} style={{ position: 'absolute', right: 0, top: 0, padding: '4px 10px', background: 'rgb(0 0 0 / .8)', color: '#7dff9a', font: '600 18px Figtree' }} />;
}
