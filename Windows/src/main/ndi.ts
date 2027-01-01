// Sends pictures as NDI through the NDI runtime installed on this computer (it comes with the free NDI Tools).
// The runtime isn't ours to ship, so without it NDI outputs say what to install and everything else works.
import { MAC } from '../core/platform.ts';
import fs from 'node:fs';
import path from 'node:path';

type Koffi = typeof import('koffi');
interface Lib { koffi: Koffi; create: any; destroy: any; send: any; sendAudio?: any; frame: any; audio: any; receive?: { find: any; lose: any; sources: any; source: any; make: any; stop: any; capture: any; freeVideo: any; freeAudio: any } }

const fourCC = (s: string) => s.charCodeAt(0) | (s.charCodeAt(1) << 8) | (s.charCodeAt(2) << 16) | (s.charCodeAt(3) << 24);
const SYNTHESIZE = 0x7fffffffffffffffn;
let lib: Lib | undefined, why = '';

function runtimes(): string[] {
  if (process.env.SCREENS_NDI_LIB) return [process.env.SCREENS_NDI_LIB];
  const name = process.platform === 'win32' ? 'Processing.NDI.Lib.x64.dll' : MAC ? 'libndi.dylib' : 'libndi.so.6', dirs = ['NDI_RUNTIME_DIR_V6', 'NDI_RUNTIME_DIR_V5', 'NDI_RUNTIME_DIR_V4'].map(k => process.env[k]).filter((d): d is string => !!d);
  if (process.env.ProgramFiles) for (const v of ['6', '5']) dirs.push(path.join(process.env.ProgramFiles, 'NDI', `NDI ${v} Runtime`, `v${v}`));
  // Where NDI's own installers for the Mac put it.
  if (MAC) dirs.push('/usr/local/lib', '/Library/NDI SDK for Apple/lib/macOS', '/Library/Application Support/NewTek/NDI', '/Library/NDI');
  return dirs.map(d => path.join(d, name));
}

/** NDI stays loaded until the app is gone. Taken down while the app closes, its own clean-up fails and is a crash. */
function hold(koffi: Koffi, file: string) {
  try {
    if (process.platform === 'win32') koffi.load('kernel32.dll').func('LoadLibraryW', 'void *', ['const char16_t *'])(file);
    else koffi.load(null).func('dlopen', 'void *', ['const char *', 'int'])(file, 2);
  } catch { /* it works without, except that closing may end badly */ }
}

function load(): Lib | undefined {
  if (lib) return lib;
  const file = runtimes().find(f => fs.existsSync(f));
  if (!file) { why = "NDI isn't installed on this computer. Install the free NDI Tools from ndi.video, then restart Stagehand."; return undefined; }
  try {
    const koffi: Koffi = require('koffi'), l = koffi.load(file);
    hold(koffi, file);
    const create = koffi.struct('NDIlib_send_create_t', { p_ndi_name: 'const char *', p_groups: 'const char *', clock_video: 'bool', clock_audio: 'bool' });
    // The notes that come with a frame stay a plain address: read as text and handed back, NDI would be given memory to
    // free that it never made, which takes the whole app down.
    const frame = koffi.struct('NDIlib_video_frame_v2_t', {
      xres: 'int', yres: 'int', FourCC: 'int', frame_rate_N: 'int', frame_rate_D: 'int', picture_aspect_ratio: 'float', frame_format_type: 'int', timecode: 'int64',
      p_data: 'uint8_t *', line_stride_in_bytes: 'int', p_metadata: 'void *', timestamp: 'int64',
    });
    const audio = koffi.struct('NDIlib_audio_frame_v2_t', { sample_rate: 'int', no_channels: 'int', no_samples: 'int', timecode: 'int64', p_data: 'float *', channel_stride_in_bytes: 'int', p_metadata: 'void *', timestamp: 'int64' });
    if (!l.func('bool NDIlib_initialize()')()) throw new Error("this computer's processor isn't supported");
    lib = {
      koffi, frame, audio, create: l.func('NDIlib_send_create', 'void *', [koffi.pointer(create)]), destroy: l.func('NDIlib_send_destroy', 'void', ['void *']),
      send: l.func('NDIlib_send_send_video_v2', 'void', ['void *', koffi.pointer(frame)]),
    };
    // An odd runtime without these can still send.
    try {
      const source = koffi.struct('NDIlib_source_t', { p_ndi_name: 'const char *', p_url_address: 'const char *' });
      const finder = koffi.struct('NDIlib_find_create_t', { show_local_sources: 'bool', p_groups: 'const char *', p_extra_ips: 'const char *' });
      const recv = koffi.struct('NDIlib_recv_create_v3_t', { source_to_connect_to: source, color_format: 'int', bandwidth: 'int', allow_video_fields: 'bool', p_ndi_recv_name: 'const char *' });
      const find = l.func('NDIlib_find_create_v2', 'void *', [koffi.pointer(finder)]), make = l.func('NDIlib_recv_create_v3', 'void *', [koffi.pointer(recv)]);
      lib.sendAudio = l.func('NDIlib_send_send_audio_v2', 'void', ['void *', koffi.pointer(audio)]);
      lib.receive = {
        find, make, source, lose: l.func('NDIlib_find_destroy', 'void', ['void *']), sources: l.func('NDIlib_find_get_current_sources', 'void *', ['void *', koffi.out(koffi.pointer('uint32_t'))]), stop: l.func('NDIlib_recv_destroy', 'void', ['void *']),
        capture: l.func('NDIlib_recv_capture_v2', 'int', ['void *', koffi.out(koffi.pointer(frame)), koffi.out(koffi.pointer(audio)), 'void *', 'uint32_t']),
        freeVideo: l.func('NDIlib_recv_free_video_v2', 'void', ['void *', koffi.pointer(frame)]), freeAudio: l.func('NDIlib_recv_free_audio_v2', 'void', ['void *', koffi.pointer(audio)]),
      };
    } catch { /* sends only */ }
    why = '';
  } catch (e) { why = `NDI couldn't start: ${(e as Error).message}`; }
  return lib;
}

export const ndiLib = () => load();
/** Empty when NDI works, else what is wrong. */
export function ndiProblem() { load(); return why; }

/** The page draws colors already multiplied by their transparency; NDI wants them whole. */
export function unpremultiply(b: Buffer) {
  const px = new Uint32Array(b.buffer, b.byteOffset, b.length >> 2);
  for (let i = 0; i < px.length; i++) {
    const v = px[i], a = v >>> 24;
    if (a === 0 || a === 255) continue;
    const k = 255 / a, c = (n: number) => Math.min(255, Math.round(n * k));
    px[i] = (a << 24) | (c((v >>> 16) & 255) << 16) | (c((v >>> 8) & 255) << 8) | c(v & 255);
  }
}

/** One NDI feed. The last picture is sent again at the frame rate, so receivers never see it stop. */
export class NdiSender {
  private lib: Lib; private at: unknown; private timer?: ReturnType<typeof setTimeout>; private due = 0; private busy = false; private closed = false;
  private pic?: { data: Buffer; w: number; h: number };
  /** The one NDI is reading now. Nothing else holds on to it, and its memory would go to something else when the next comes. */
  private sending?: { data: Buffer };
  private fps: number; private alpha: boolean;
  constructor(name: string, fps: number, alpha: boolean) {
    const l = load();
    if (!l) throw new Error(why);
    this.lib = l; this.fps = fps; this.alpha = alpha;
    this.at = l.create({ p_ndi_name: name, p_groups: null, clock_video: true, clock_audio: false });
    if (!this.at) throw new Error(`NDI couldn't start a feed called ${name}. Another one may have that name.`);
    this.next();
  }
  /** BGRA pixels, which this keeps. */
  picture(data: Buffer, w: number, h: number) { if (this.alpha) unpremultiply(data); this.pic = { data, w, h }; }
  // NDI itself holds each frame until its moment, which is far more even than a timer here, so the next is handed over as
  // soon as it lets go of the last. The due time only holds back a runtime that doesn't wait.
  private next() {
    if (this.closed) return;
    const now = performance.now(), each = 1000 / this.fps, early = this.due - now;
    if (!this.pic || early > 2 * each) { this.timer = setTimeout(() => this.next(), this.pic ? early - each : 5); return; }
    this.due = Math.max(this.due, now - each) + each; this.push();
  }
  private push() {
    const p = this.pic;
    if (!p || this.busy || this.closed) return;
    this.busy = true; this.sending = p;
    const whole = Number.isInteger(this.fps);
    this.lib.send.async(this.at, {
      xres: p.w, yres: p.h, FourCC: fourCC(this.alpha ? 'BGRA' : 'BGRX'), frame_rate_N: whole ? this.fps * 1000 : Math.round(this.fps) * 1000, frame_rate_D: whole ? 1000 : 1001,
      picture_aspect_ratio: p.w / p.h, frame_format_type: 1, timecode: SYNTHESIZE, p_data: p.data, line_stride_in_bytes: p.w * 4, p_metadata: null, timestamp: 0n,
    }, () => { this.busy = false; this.sending = undefined; if (this.closed) this.lib.destroy(this.at); else this.next(); });
  }
  /** Sound, each channel's samples after the last's. */
  sound(rate: number, channels: number, samples: Float32Array) {
    if (this.closed || !this.lib.sendAudio) return;
    this.lib.sendAudio(this.at, { sample_rate: rate, no_channels: channels, no_samples: samples.length / channels, timecode: SYNTHESIZE, p_data: samples, channel_stride_in_bytes: (samples.length / channels) * 4, p_metadata: null, timestamp: 0n });
  }
  close() { if (this.closed) return; this.closed = true; clearTimeout(this.timer); if (!this.busy) this.lib.destroy(this.at); }
}
