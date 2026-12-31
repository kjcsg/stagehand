// The way sound takes when it has to be late, come out of other channels or go over NDI. A player joins it only when
// one of those is turned on; until then it plays straight out.
import type { Mix } from '../core/mix.ts';
import { bridge } from './bridge.ts';

export type Sound = { volume: number; device?: string; mix?: Mix };
export const soundKey = (s?: Sound) => (s ? JSON.stringify([s.volume, s.device, s.mix]) : '');

class Bus {
  readonly a = new AudioContext({ latencyHint: 'interactive', sampleRate: 48000 }); readonly into = this.a.createGain();
  private late = this.a.createDelay(5); private split = this.a.createChannelSplitter(2); private device?: string; private key = ''; private tap?: Promise<AudioWorkletNode>; private kind: string; private ends: AudioNode[] = [];
  constructor(kind: string) { this.kind = kind; Object.assign(this.into, { channelCount: 2, channelCountMode: 'explicit' }); this.into.connect(this.late).connect(this.split); }
  async set(device: string | undefined, m?: Mix) {
    const key = JSON.stringify([device, m]); if (key === this.key) return; this.key = key;
    void this.a.resume().catch(() => {});
    if (device !== this.device) { this.device = device; await (this.a as any).setSinkId?.(device ?? '').catch(() => (this.a as any).setSinkId('').catch(() => {})); if (key !== this.key) return; }
    const out = this.a.destination, most = Math.max(2, out.maxChannelCount), l = m?.left ?? 0, r = m?.right ?? 1, at = (n: number, other: number) => (n < most ? n : other);
    this.late.delayTime.value = (m?.delay ?? 0) / 1000;
    this.split.disconnect(); this.ends.forEach(e => e.disconnect()); this.ends = [];
    out.channelCount = most; out.channelInterpretation = 'discrete';
    const merge = this.a.createChannelMerger(most), half = m?.mono ? this.a.createGain() : undefined; this.ends = [merge, ...(half ? [half] : [])];
    if (half) { half.gain.value = 0.5; this.split.connect(half, 0); this.split.connect(half, 1); half.connect(merge, 0, at(l, 0)); if (at(r, 1) !== at(l, 0)) half.connect(merge, 0, at(r, 1)); }
    else { this.split.connect(merge, 0, at(l, 0)); this.split.connect(merge, 1, at(r, 1)); }
    merge.connect(out);
    // NDI gets it as it is played, before this computer's own delay and channels.
    if (m?.ndi) { this.tap ??= this.a.audioWorklet.addModule('tap.js').then(() => { const t = new AudioWorkletNode(this.a, 'tap', { numberOfOutputs: 0, channelCount: 2, channelCountMode: 'explicit' }); t.port.onmessage = e => bridge.heard(this.kind, e.data); return t; }); const t = await this.tap; if (key === this.key) this.into.connect(t); }
    else if (this.tap) void this.tap.then(t => { try { this.into.disconnect(t); } catch { /* it wasn't joined */ } });
  }
}
const device = new WeakMap<HTMLMediaElement, string>();
const buses = new Map<string, Bus>(), joined = new WeakMap<HTMLMediaElement, { bus: Bus; from: AudioNode }>();
const busFor = (kind: string) => { const b = buses.get(kind) ?? new Bus(kind); buses.set(kind, b); return b; };

/** Sends a player's sound where it should go. A player that has joined the mix stays in it. */
export function route(el: HTMLMediaElement, s: Sound) {
  let j = joined.get(el);
  if (!j && s.mix) {
    const bus = busFor(s.mix.kind), from = bus.a.createMediaElementSource(el);
    from.connect(bus.into); j = { bus, from }; joined.set(el, j);
  }
  if (j) void j.bus.set(s.device, s.mix).catch(e => console.warn(`Sound: ${(e as Error).message}`));
  // A sound device that was unplugged leaves the sound on the computer's own.
  else if (device.get(el) !== (s.device ?? '')) { device.set(el, s.device ?? ''); void (el as any).setSinkId?.(s.device ?? '').catch(() => { device.delete(el); return (el as any).setSinkId('').catch(() => {}); }); }
}
export function leave(el: HTMLMediaElement) { joined.get(el)?.from.disconnect(); }
/** The mix itself, for sound that doesn't come from a player. */
export function mixInto(s: Sound) { const b = busFor(s.mix!.kind); void b.set(s.device, s.mix).catch(() => {}); return b; }
