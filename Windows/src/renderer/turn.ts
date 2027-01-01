// The hidden window that makes playable copies: reads a video's pictures one by one and writes them as VP9, keeping what
// is see-through.
import { AudioSampleSink, AudioSampleSource, Input, Output, QTFF, QUALITY_HIGH, QUALITY_VERY_HIGH, StreamTarget, UrlSource, VideoSample, VideoSampleSource, WebMOutputFormat } from 'mediabunny';
import { animation, movVideo, TURNS } from '../core/mov.ts';
import { prores } from '../core/prores.ts';

interface Turn { next(): Promise<{ id: string; path: string } | undefined>; write(id: string, at: number, bytes: Uint8Array): Promise<void>; done(id: string, why?: string): Promise<void> }
const turn = (window as unknown as { turn: Turn }).turn;

async function make(id: string, path: string) {
  const url = `media://raw/${encodeURIComponent(path)}`, size = Number((await fetch(url, { headers: { range: 'bytes=0-0' } })).headers.get('content-range')?.split('/')[1]);
  const read = async (at: number, n: number) => { const r = await fetch(url, { headers: { range: `bytes=${at}-${at + n - 1}` } }); if (!r.ok) throw new Error('The file can no longer be read'); return new Uint8Array(await r.arrayBuffer()); };
  const m = await movVideo(read, size); if (!m || !TURNS[m.codec] || !m.frames.length) throw new Error('There is no video in it that can be read');
  const { width, height, codec } = m, rle = codec === 'rle ', png = codec === 'png ', deep = m.depth === 32 || (codec.startsWith('ap4')); if (rle && ![16, 24, 32].includes(m.depth)) throw new Error('It has too few colors to be read');
  const out = new Output({ format: new WebMOutputFormat(), target: new StreamTarget(new WritableStream({ write: c => turn.write(id, c.position, c.data) }), { chunked: true }) });
  const video = new VideoSampleSource({ codec: 'vp9', quality: QUALITY_VERY_HIGH, alpha: deep ? 'keep' : 'discard', keyFrameInterval: 1, hardwareAcceleration: 'prefer-software' });
  out.addVideoTrack(video, { frameRate: undefined });
  const sound = m.sound ? await (async () => { const t = await new Input({ formats: [QTFF], source: new UrlSource(url) }).getPrimaryAudioTrack(); return t && (await t.canDecode()) ? t : undefined; })().catch(() => undefined) : undefined, audio = sound && new AudioSampleSource({ codec: 'opus', quality: QUALITY_HIGH });
  if (audio) out.addAudioTrack(audio);
  await out.start();
  const px = new Uint8ClampedArray(width * height * 4), plain = m.mixed && deep ? new Uint8ClampedArray(px.length) : undefined, canvas = png ? new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true })! : undefined;
  const pictures = (async () => {
    for (const f of m.frames) {
      const b = f.size ? await read(f.at, f.size) : new Uint8Array();
      if (rle) animation(b, px, width, height, m.depth);
      else if (canvas) { const i = await createImageBitmap(new Blob([b], { type: 'image/png' })); canvas.clearRect(0, 0, width, height); canvas.drawImage(i, 0, 0); i.close(); px.set(canvas.getImageData(0, 0, width, height).data); }
      else if (b.length) prores(b, px, width, height);
      if (plain) for (let i = 0; i < px.length; i += 4) { const a = px[i + 3], k = a ? 255 / a : 0; plain[i] = px[i] * k; plain[i + 1] = px[i + 1] * k; plain[i + 2] = px[i + 2] * k; plain[i + 3] = a; }
      const s = new VideoSample(plain ?? px, { format: deep ? 'RGBA' : 'RGBX', codedWidth: width, codedHeight: height, timestamp: f.time, duration: f.long });
      await video.add(s); s.close();
    }
    video.close();
  })();
  const words = audio && (async () => { for await (const s of new AudioSampleSink(sound!).samples()) { await audio.add(s); s.close(); } audio.close(); })();
  await Promise.all([pictures, words]);
  await out.finalize();
}

for (let j; (j = await turn.next());) { try { await make(j.id, j.path); await turn.done(j.id); } catch (e) { await turn.done(j.id, (e as Error).message || 'It could not be read'); } }
export {};
