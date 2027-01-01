// Pictures and sound that come in over NDI. Each source is received once, however many windows show it, and each
// window is sent its newest picture only when it has drawn the last, so a slow one never holds the others up.
import { MessageChannelMain, type MessagePortMain, type WebContents } from 'electron';
import { note } from './log.ts';
import { ndiLib, ndiProblem } from './ndi.ts';

type FromPage = { want: { name: string; sound: boolean }[] } | { drawn: string };
interface Watcher { port: MessagePortMain; names: Map<string, { sound: boolean; busy: number; late: boolean }> }
interface Feed { stop: boolean; last?: Record<string, unknown>; seen: number }
const FORMATS: Record<string, string> = { UYVY: 'UYVY', UYVA: 'UYVY', BGRA: 'BGRA', BGRX: 'BGRX', RGBA: 'RGBA', RGBX: 'RGBX' };

export class Feeds {
  private finder: unknown;
  private watchers = new Map<number, Watcher>();
  private feeds = new Map<string, Feed>();

  /** The names of the NDI sources on the network. The first look takes a moment to hear from them all. */
  async sources(): Promise<string[]> {
    const l = ndiLib(), r = l?.receive;
    if (!l) throw new Error(ndiProblem());
    if (!r) throw new Error('The NDI installed here is too old to receive. Install the newest NDI Tools from ndi.video.');
    if (!this.finder) { this.finder = r.find({ show_local_sources: true, p_groups: null, p_extra_ips: null }); await new Promise(ok => setTimeout(ok, 1500)); }
    const n = [0], at = r.sources(this.finder, n);
    note(`NDI sources: ${n[0]}`);
    return n[0] && at ? (l.koffi.decode(at, r.source, n[0]) as { p_ndi_name: string }[]).map(s => s.p_ndi_name).sort() : [];
  }

  /** Before the app closes. */
  close() { for (const f of this.feeds.values()) f.stop = true; this.feeds.clear(); this.watchers.clear(); if (this.finder) { ndiLib()?.receive?.lose(this.finder); this.finder = undefined; } }

  /** Gives a window its own line for pictures. */
  attach(wc: WebContents) {
    this.watchers.get(wc.id)?.port.close();
    const { port1, port2 } = new MessageChannelMain(), w: Watcher = { port: port1, names: new Map() }, id = wc.id, gone = () => { if (this.watchers.get(id) === w) { this.watchers.delete(id); this.tidy(); } };
    this.watchers.set(id, w);
    port1.on('message', e => {
      const m = e.data as FromPage;
      if ('want' in m) { w.names = new Map(m.want.map(x => [x.name, { busy: 0, late: false, ...w.names.get(x.name), sound: x.sound }])); this.tidy(); for (const { name } of m.want) { const f = this.feeds.get(name); if (f?.last) this.give(w, name, f); } }
      else { const n = w.names.get(m.drawn), f = this.feeds.get(m.drawn); if (n) { n.busy = 0; if (n.late && f?.last) this.give(w, m.drawn, f); } }
    });
    port1.on('close', gone); wc.once('destroyed', gone); port1.start();
    wc.postMessage('feeds', null, [port2]);
  }
  private give(w: Watcher, name: string, f: Feed) {
    const n = w.names.get(name)!;
    // A window that never says it drew one, because it was reloaded, is tried again after a second.
    if (n.busy && Date.now() - n.busy < 1000) { n.late = true; return; }
    n.busy = Date.now(); n.late = false; w.port.postMessage(f.last);
  }
  private tidy() {
    const wanted = new Set([...this.watchers.values()].flatMap(w => [...w.names.keys()]));
    for (const [name, f] of this.feeds) if (!wanted.has(name)) { f.stop = true; this.feeds.delete(name); }
    for (const name of wanted) if (!this.feeds.has(name)) { const f: Feed = { stop: false, seen: 0 }; this.feeds.set(name, f); void this.receive(name, f); }
  }

  private async receive(name: string, f: Feed) {
    const l = ndiLib(), r = l?.receive;
    if (!l || !r) return;
    // UYVY where it can be, as it is half the size; BGRA for sources with transparency.
    const at = r.make({ source_to_connect_to: { p_ndi_name: name, p_url_address: null }, color_format: 1, bandwidth: 100, allow_video_fields: false, p_ndi_recv_name: 'Stagehand' });
    if (!at) return; note(`NDI from ${name}: receiving`);
    const video: any = {}, audio: any = {}, next = () => new Promise<number>((ok, no) => r.capture.async(at, video, audio, null, 200, (e: Error | null, t: number) => (e ? no(e) : ok(t))));
    try {
      while (!f.stop) {
        const t = await next();
        if (t === 1) {
          const code = String.fromCharCode(video.FourCC & 255, (video.FourCC >> 8) & 255, (video.FourCC >> 16) & 255, (video.FourCC >> 24) & 255), h = video.yres, stride = video.line_stride_in_bytes;
          if (FORMATS[code] && video.p_data && h > 0 && stride > 0) {
            // A copy, because the runtime takes its own back.
            const data = l.koffi.decode(video.p_data, l.koffi.array('uint8_t', stride * h, 'Typed')) as Uint8Array;
            f.last = { name, w: video.xres, h, stride, format: FORMATS[code], data }; f.seen = Date.now();
          }
          r.freeVideo(at, video);
          if (f.last) for (const w of this.watchers.values()) if (w.names.has(name)) this.give(w, name, f);
        } else if (t === 2) {
          const { no_channels: channels, no_samples: samples, channel_stride_in_bytes: stride, sample_rate: rate } = audio, hearing = [...this.watchers.values()].filter(w => w.names.get(name)?.sound);
          if (hearing.length && audio.p_data && channels > 0 && samples > 0) {
            const all = l.koffi.decode(audio.p_data, l.koffi.array('float', (stride / 4) * channels, 'Typed')) as Float32Array, out = new Float32Array(Math.min(2, channels) * samples);
            for (let c = 0; c < Math.min(2, channels); c++) out.set(all.subarray((stride / 4) * c, (stride / 4) * c + samples), c * samples);
            for (const w of hearing) w.port.postMessage({ name, rate, channels: Math.min(2, channels), sound: out });
          }
          r.freeAudio(at, audio);
        } else if (t === 4) break;
      }
    } catch (e) { note(`NDI from ${name} stopped: ${(e as Error).message}`); } finally { r.stop(at); if (this.feeds.get(name) === f) { this.feeds.delete(name); if (!f.stop) setTimeout(() => this.tidy(), 2000); } }
  }
}
