// Serves the library's pictures, video and sound to the windows as media://file/<path>, with byte ranges so video
// can start anywhere, and their small copies as media://still/<id>. Only media files are served.
import { protocol } from 'electron';
import fs from 'node:fs';
import { Readable } from 'node:stream';
import { kindOfFile } from '../core/model.ts';

const TYPES: Record<string, string> = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', bmp: 'image/bmp', webp: 'image/webp', avif: 'image/avif', svg: 'image/svg+xml',
  mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/mp4', webm: 'video/webm', mkv: 'video/x-matroska',
  mp3: 'audio/mpeg', m4a: 'audio/mp4', wav: 'audio/wav', aac: 'audio/aac', ogg: 'audio/ogg', flac: 'audio/flac', opus: 'audio/ogg',
};

/** Both have to be said at once, before anything opens. `plugin` is for ./plugins.ts. */
export const registerScheme = () => protocol.registerSchemesAsPrivileged([{ scheme: 'media', privileges: { standard: true, secure: true, stream: true, supportFetchAPI: true, corsEnabled: true } }, { scheme: 'plugin', privileges: { standard: true, secure: true } }]);

export function serveMedia(resolve: (p: string) => Promise<string | undefined>, playable: (file: string) => Promise<string | undefined>, still: (id: string) => string | undefined) {
  protocol.handle('media', async req => {
    try {
      const url = new URL(req.url), asked = decodeURIComponent(url.pathname.slice(1));
      if (url.hostname === 'still') { const f = still(asked); return f ? new Response(new Uint8Array(await fs.promises.readFile(f)), { headers: { 'content-type': 'image/webp' } }) : new Response(null, { status: 404 }); }
      const own = kindOfFile(asked) && (await resolve(asked)), copy = own && url.hostname !== 'raw' ? await playable(own) : undefined, file = copy ?? own;
      if (!file) return new Response(null, { status: 404 });
      const { size } = await fs.promises.stat(file), type = TYPES[file.split('.').pop()!.toLowerCase()] ?? 'application/octet-stream';
      const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get('range') ?? '');
      let start = 0, end = size - 1;
      if (m && (m[1] || m[2])) {
        if (m[1]) { start = Number(m[1]); if (m[2]) end = Math.min(end, Number(m[2])); } else start = Math.max(0, size - Number(m[2]));
        if (start > end) return new Response(null, { status: 416, headers: { 'content-range': `bytes */${size}` } });
      }
      // The mix may only take in sound that is marked as anyone's to use; only this app's windows can ask for it.
      const headers: Record<string, string> = { 'access-control-allow-origin': '*', 'content-type': type, 'accept-ranges': 'bytes', 'content-length': String(Math.max(0, end - start + 1)) };
      // Another file may answer for it later, once a playable copy has been made.
      if (/\.(mov|qt)$/i.test(asked)) headers['cache-control'] = 'no-store';
      if (m) headers['content-range'] = `bytes ${start}-${end}/${size}`;
      const body = size ? (Readable.toWeb(fs.createReadStream(file, { start, end, highWaterMark: 1 << 20 })) as ReadableStream) : null;
      return new Response(body, { status: m ? 206 : 200, headers });
    } catch { return new Response(null, { status: 404 }); }
  });
}
