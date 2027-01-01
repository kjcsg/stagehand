// Live pictures from outside: cameras and capture cards, which each window opens for itself, and NDI, which the main
// process receives and passes on.
import { mixInto, route, soundKey } from './mix.ts';
import { useEffect, useRef, useState } from 'react';
import type * as M from '../core/model.ts';
import { bridge } from './bridge.ts';
import type { Sound } from './deck.ts';
import { Framed } from './slide.tsx';

// MARK: Cameras

/** Cameras and capture cards on this computer. Their names show once one has been allowed, which here is always. */
export const cameras = async () => (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput').map((d, i) => ({ id: d.deviceId, name: d.label.replace(/ \([0-9a-f]{4}:[0-9a-f]{4}\)$/, '') || `Camera ${i + 1}` }));
interface Open { stream: Promise<MediaStream>; users: number; close?: ReturnType<typeof setTimeout> }
const open = new Map<string, Open>();
/** One stream for each camera, shared by all that show it here. It stays a few seconds after the last lets go, so cutting back is instant. */
function borrow(id: string): Open {
  let o = open.get(id);
  if (!o) {
    const stream = navigator.mediaDevices.getUserMedia({ audio: false, video: { deviceId: { exact: id }, width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 60 } } });
    o = { stream, users: 0 }; open.set(id, o);
    stream.catch(() => { if (open.get(id) === o) open.delete(id); });
  }
  clearTimeout(o.close); o.users++;
  return o;
}
function giveBack(id: string, o: Open) {
  if (--o.users > 0) return;
  o.close = setTimeout(() => { if (o.users) return; if (open.get(id) === o) open.delete(id); void o.stream.then(s => s.getTracks().forEach(t => t.stop()), () => {}); }, 5000);
}
/** The camera by its number, or by its name when the system has numbered it anew. */
async function which(m: M.MediaRef) {
  const id = m.path.replace(/^camera:/, ''), all = await cameras();
  return (all.find(c => c.id === id) ?? all.find(c => c.name === m.device) ?? (id ? undefined : all[0]))?.id;
}
export function Camera({ m, sound }: { m: M.MediaRef; sound?: Sound }) {
  const v = useRef<HTMLVideoElement>(null), a = useRef<HTMLAudioElement>(null), [found, setFound] = useState<string>(), hear = !!sound && !m.muted;
  useEffect(() => {
    let off = false, o: Open | undefined, id: string | undefined, again: ReturnType<typeof setTimeout>;
    const start = async () => {
      id = await which(m);
      if (off) return;
      if (!id) { again = setTimeout(start, 3000); return; }
      setFound(id); o = borrow(id);
      try {
        const s = await o.stream;
        if (off || !v.current) return;
        v.current.srcObject = s; void v.current.play().catch(() => {});
        // Unplugged: looked for again until it is back.
        s.getVideoTracks()[0].addEventListener('ended', () => { if (!off) { giveBack(id!, o!); o = undefined; open.delete(id!); again = setTimeout(start, 1500); } }, { once: true });
      } catch { o = undefined; if (!off) again = setTimeout(start, 3000); }
    };
    void start();
    return () => { off = true; clearTimeout(again); if (o && id) giveBack(id, o); };
  }, [m.path, m.device]);
  // A capture card's sound is a device of its own that belongs with the picture's.
  useEffect(() => {
    if (!hear || !found) return;
    let s: MediaStream | undefined, off = false;
    void navigator.mediaDevices.enumerateDevices().then(async l => {
      const group = l.find(d => d.kind === 'videoinput' && d.deviceId === found)?.groupId, mic = l.find(d => d.kind === 'audioinput' && d.groupId === group && d.deviceId !== 'default' && d.deviceId !== 'communications');
      if (!mic || off) return;
      s = await navigator.mediaDevices.getUserMedia({ audio: { deviceId: { exact: mic.deviceId }, echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
      if (off) return s.getTracks().forEach(t => t.stop());
      if (a.current) { a.current.srcObject = s; void a.current.play().catch(() => {}); }
    }).catch(() => {});
    return () => { off = true; s?.getTracks().forEach(t => t.stop()); };
  }, [hear, found]);
  useEffect(() => { if (a.current && sound) { a.current.volume = Math.min(1, (m.adjust?.volume ?? 1) * sound.volume); route(a.current, sound); } }, [soundKey(sound), m.adjust?.volume, hear]);
  return <><Framed m={m}>{s => <video ref={v} data-feed="camera" style={s} muted playsInline autoPlay />}</Framed>{hear && <audio ref={a} />}</>;
}

// MARK: NDI

interface Picture { name: string; w: number; h: number; stride: number; format: 'UYVY' | 'BGRA' | 'BGRX' | 'RGBA' | 'RGBX'; data: Uint8Array }
interface Heard { name: string; rate: number; channels: number; sound: Float32Array }
interface User { draw: (p: Picture) => void; hear?: (h: Heard) => void }
const users = new Map<string, Set<User>>(), newest = new Map<string, Picture>(); let port: MessagePort | undefined, asked = false;
const want = () => port?.postMessage({ want: [...users].map(([name, u]) => ({ name, sound: [...u].some(x => x.hear) })) });
addEventListener('message', e => {
  if (e.data !== 'feeds' || e.source !== window || !e.ports[0]) return;
  port = e.ports[0];
  port.onmessage = ({ data }: MessageEvent<Picture | Heard>) => {
    const all = users.get(data.name);
    if ('sound' in data) { all?.forEach(u => u.hear?.(data)); return; }
    newest.set(data.name, data);
    // Drawn on the page's own beat, then the next is asked for.
    requestAnimationFrame(() => { const p = newest.get(data.name); if (p) users.get(data.name)?.forEach(u => u.draw(p)); port?.postMessage({ drawn: data.name }); });
  };
  want();
});
function watch(name: string, u: User) {
  if (!asked) { asked = true; bridge.openFeeds(); }
  const s = users.get(name) ?? new Set<User>(); s.add(u); users.set(name, s); want();
  const p = newest.get(name); if (p) u.draw(p);
  return () => { s.delete(u); if (!s.size) { users.delete(name); newest.delete(name); } want(); };
}

const VERTEX = 'attribute vec2 p; varying vec2 at; void main() { at = vec2(p.x * .5 + .5, .5 - p.y * .5); gl_Position = vec4(p, 0., 1.); }';
// Two pixels share one color in UYVY; the picture chip works them out faster than anything else here could.
const FRAGMENT = `precision highp float; varying vec2 at; uniform sampler2D t; uniform vec2 size; uniform float used, kind, hd;
void main() {
  if (kind > .5) { vec4 c = texture2D(t, vec2(at.x * used, at.y)); vec3 rgb = kind > 1.5 ? c.rgb : c.bgr; float a = fract(kind * 2.) > .1 ? 1. : c.a; gl_FragColor = vec4(rgb * a, a); return; }
  float x = floor(at.x * size.x), pair = floor(x / 2.), wide = size.x / 2.;
  vec4 c = texture2D(t, vec2((pair + .5) / wide * used, at.y)), n = texture2D(t, vec2(min(pair + 1.5, wide - .5) / wide * used, at.y));
  float odd = mod(x, 2.), y = 1.1644 * ((odd > .5 ? c.a : c.g) - .0627); vec2 uv = mix(c.rb, (c.rb + n.rb) * .5, odd) - .502;
  gl_FragColor = vec4(clamp(hd > .5 ? vec3(y + 1.7927 * uv.y, y - .2132 * uv.x - .5329 * uv.y, y + 2.1124 * uv.x) : vec3(y + 1.596 * uv.y, y - .3918 * uv.x - .813 * uv.y, y + 2.0172 * uv.x), 0., 1.), 1.);
}`;
/** The same without a picture chip: slow, but better than black. */
function byHand(c: HTMLCanvasElement) {
  return (f: Picture) => {
    if (c.width !== f.w || c.height !== f.h) { c.width = f.w; c.height = f.h; }
    const g = c.getContext('2d')!, image = g.createImageData(f.w, f.h), to = image.data, from = f.data, hd = f.h >= 720, [vr, ug, vg, ub] = hd ? [1.7927, 0.2132, 0.5329, 2.1124] : [1.596, 0.3918, 0.813, 2.0172];
    for (let y = 0, o = 0; y < f.h; y++) for (let x = 0, i = y * f.stride; x < f.w; x++, o += 4) {
      if (f.format === 'UYVY') { const k = i + (x >> 1) * 4, l = 1.1644 * (from[k + 1 + (x & 1) * 2] - 16), u = from[k] - 128, v = from[k + 2] - 128; to[o] = l + vr * v; to[o + 1] = l - ug * u - vg * v; to[o + 2] = l + ub * u; to[o + 3] = 255; }
      else { const k = i + x * 4, r = f.format[0] === 'R' ? 0 : 2; to[o] = from[k + r]; to[o + 1] = from[k + 1]; to[o + 2] = from[k + 2 - r]; to[o + 3] = f.format[3] === 'A' ? from[k + 3] : 255; }
    }
    g.putImageData(image, 0, 0);
  };
}
/** Draws pictures as they come from NDI on a canvas. */
function painter(c: HTMLCanvasElement) {
  const g = c.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, preserveDrawingBuffer: true });
  if (!g) return byHand(c);
  const p = g.createProgram()!, make = (kind: number, src: string) => { const s = g.createShader(kind)!; g.shaderSource(s, src); g.compileShader(s); g.attachShader(p, s); };
  make(g.VERTEX_SHADER, VERTEX); make(g.FRAGMENT_SHADER, FRAGMENT); g.linkProgram(p); g.useProgram(p);
  g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer()); g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), g.STATIC_DRAW); 
  const corner = g.getAttribLocation(p, 'p'); g.enableVertexAttribArray(corner); g.vertexAttribPointer(corner, 2, g.FLOAT, false, 0, 0);
  g.bindTexture(g.TEXTURE_2D, g.createTexture()); for (const [k, v] of [[g.TEXTURE_MIN_FILTER, g.NEAREST], [g.TEXTURE_MAG_FILTER, g.NEAREST], [g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE], [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE]]) g.texParameteri(g.TEXTURE_2D, k, v);
  const u = (n: string) => g.getUniformLocation(p, n), at = { size: u('size'), used: u('used'), kind: u('kind'), hd: u('hd') }; let shape = '';
  return (f: Picture) => {
    const now = `${f.w}x${f.h}x${f.stride}`, wide = f.stride >> 2, yuv = f.format === 'UYVY';
    if (c.width !== f.w || c.height !== f.h) { c.width = f.w; c.height = f.h; g.viewport(0, 0, f.w, f.h); }
    if (now !== shape) { shape = now; g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, wide, f.h, 0, g.RGBA, g.UNSIGNED_BYTE, f.data); } else g.texSubImage2D(g.TEXTURE_2D, 0, 0, 0, wide, f.h, g.RGBA, g.UNSIGNED_BYTE, f.data);
    g.uniform2f(at.size, f.w, f.h); g.uniform1f(at.used, (yuv ? f.w / 2 : f.w) / wide); g.uniform1f(at.kind, { UYVY: 0, BGRA: 1, BGRX: 1.25, RGBA: 2, RGBX: 2.25 }[f.format]); g.uniform1f(at.hd, f.h >= 720 ? 1 : 0);
    g.drawArrays(g.TRIANGLE_STRIP, 0, 4);
  };
}
/** Plays pieces of sound one after another, a tenth of a second behind so a late piece leaves no gap. */
function speaker(sound: Sound) {
  const bus = sound.mix && mixInto(sound), a = bus?.a ?? new AudioContext({ latencyHint: 'interactive' }), level = a.createGain(); let next = 0; level.connect(bus?.into ?? a.destination);
  return {
    hear({ rate, channels, sound }: Heard) {
      const n = sound.length / channels, b = a.createBuffer(channels, n, rate), s = a.createBufferSource();
      for (let c = 0; c < channels; c++) b.copyToChannel(sound.subarray(c * n, (c + 1) * n) as Float32Array<ArrayBuffer>, c);
      if (next < a.currentTime + 0.02 || next > a.currentTime + 0.5) next = a.currentTime + 0.1;
      s.buffer = b; s.connect(level); s.start(next); next += n / rate;
    },
    set(volume: number, s: Sound) { level.gain.value = volume; if (bus) void bus.set(s.device, s.mix); else void (a as any).setSinkId?.(s.device ?? '').catch(() => {}); }, close() { level.disconnect(); if (!bus) void a.close(); },
  };
}
export function NDI({ m, sound }: { m: M.MediaRef; sound?: Sound }) {
  const c = useRef<HTMLCanvasElement>(null), name = m.path.replace(/^ndi:/, ''), hear = !!sound && !m.muted, out = useRef<ReturnType<typeof speaker>>(undefined);
  useEffect(() => {
    if (hear) out.current = speaker(sound!);
    const off = watch(name, { draw: painter(c.current!), ...(hear ? { hear: h => out.current?.hear(h) } : {}) });
    return () => { off(); out.current?.close(); out.current = undefined; };
  }, [name, hear, !sound?.mix]);
  useEffect(() => { if (sound) out.current?.set((m.adjust?.volume ?? 1) * sound.volume, sound); }, [soundKey(sound), m.adjust?.volume, hear]);
  return <Framed m={m}>{s => <canvas ref={c} data-feed="ndi" style={s} />}</Framed>;
}
