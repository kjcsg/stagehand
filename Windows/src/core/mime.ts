// What kind of file a picture, video or sound is, as a browser wants to be told.
export const TYPES: Record<string, string> = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', bmp: 'image/bmp', webp: 'image/webp', avif: 'image/avif', svg: 'image/svg+xml',
  mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/mp4', webm: 'video/webm', mkv: 'video/x-matroska',
  mp3: 'audio/mpeg', m4a: 'audio/mp4', wav: 'audio/wav', aac: 'audio/aac', ogg: 'audio/ogg', flac: 'audio/flac', opus: 'audio/ogg',
};
export const typeOf = (file: string) => TYPES[file.split('.').pop()!.toLowerCase()] ?? 'application/octet-stream';
/** The part of a file that is asked for. `no` when it starts past the end. */
export function rangeOf(asked: string | null | undefined, size: number): { start: number; end: number; part: boolean; no?: boolean } {
  const m = /^bytes=(\d*)-(\d*)$/.exec(asked ?? ''); let start = 0, end = size - 1;
  if (!m || !(m[1] || m[2])) return { start, end, part: false };
  if (m[1]) { start = Number(m[1]); if (m[2]) end = Math.min(end, Number(m[2])); } else start = Math.max(0, size - Number(m[2]));
  return { start, end, part: true, no: start > end };
}
