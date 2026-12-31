// Times written down to the frame, as hours, minutes, seconds and frames.

/** 29.97 and 59.94 frames a second skip some numbers so that the time still matches the clock. Those are written with a semicolon. */
const drops = (fps: number) => (Math.abs(fps - 30000 / 1001) < 0.005 ? 2 : Math.abs(fps - 60000 / 1001) < 0.01 ? 4 : 0);

/** The frame on show at a time. A little is added so that a time rounded in a file still counts as its own frame. */
export const frameAt = (s: number, fps: number) => Math.max(0, Math.floor(s * fps + 0.05));
/** Puts a time on the frame it belongs to. */
export const onFrame = (s: number, fps: number) => Math.round(s * fps) / fps;

export function timecode(s: number, fps: number): string {
  const d = drops(fps), whole = Math.max(1, Math.round(fps)), p = (n: number) => String(n).padStart(2, '0');
  let n = frameAt(s, fps);
  if (d) {
    const ten = whole * 600 - d * 9, minute = whole * 60 - d, tens = Math.floor(n / ten), rest = n % ten;
    n += d * 9 * tens + (rest >= whole * 60 ? d * (1 + Math.floor((rest - whole * 60) / minute)) : 0);
  }
  const t = Math.floor(n / whole);
  return `${p(Math.floor(t / 3600))}:${p(Math.floor(t / 60) % 60)}:${p(t % 60)}${d ? ';' : ':'}${p(n % whole)}`;
}

/** Reads what was typed: "1:05:12" ends in frames, "512" is 5 seconds and 12 frames, and "5.5" or "5s" is seconds. */
export function readTime(text: string, fps: number): number | undefined {
  const t = text.trim();
  if (/^\d*\.\d+$|^\d+(\.\d*)?\s*s$/i.test(t)) return onFrame(parseFloat(t), fps);
  if (!/^\d+([:;]\d+){0,3}$/.test(t)) return undefined;
  const parts = /[:;]/.test(t) ? t.split(/[:;]/).map(Number) : (t.length % 2 ? '0' + t : t).match(/../g)!.map(Number);
  if (parts.length > 4) return undefined;
  const [h, m, s, f] = [0, 0, 0, 0, ...parts].slice(-4), d = drops(fps), whole = Math.round(fps), minutes = h * 60 + m;
  return ((minutes * 60 + s) * whole + f - d * (minutes - Math.floor(minutes / 10))) / fps;
}
