// Small copies of pictures and of one moment of each video, for the slides in the operator's window. The files themselves
// can be huge, or on a slow share, and a service shows dozens at once. They are kept on this computer, not in the library.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const MOST = 30_000, LARGEST = 4 << 20;
export type Still = { is: 'here' | 'make'; id: string } | { is: 'missing' };

export class Stills {
  private dir: string; private find: (p: string) => Promise<string | undefined>;
  constructor(dir: string, find: (p: string) => Promise<string | undefined>) { this.dir = dir; this.find = find; void this.trim(); }
  file(id: string) { return /^[0-9a-f]{32}$/.test(id) ? path.join(this.dir, `${id}.webp`) : undefined; }
  /** Which small copy goes with a file as it is now. A file that has changed has another one. */
  async look(p: string, at: number, find = this.find): Promise<Still> {
    const file = await find(p); if (!file) return { is: 'missing' };
    try {
      const s = await fs.promises.stat(file), id = createHash('sha256').update(JSON.stringify([file, s.size, s.mtimeMs, Number(at) || 0])).digest('hex').slice(0, 32);
      return { is: await fs.promises.access(this.file(id)!).then(() => 'here' as const, () => 'make' as const), id };
    } catch { return { is: 'missing' }; }
  }
  async keep(id: string, bytes: Uint8Array) {
    const to = this.file(id), b = Buffer.from(bytes);
    if (!to || b.length > LARGEST || b.toString('latin1', 0, 4) !== 'RIFF' || b.toString('latin1', 8, 12) !== 'WEBP') throw new Error('Not allowed');
    await fs.promises.mkdir(this.dir, { recursive: true });
    const part = `${to}.${process.pid}.part`; await fs.promises.writeFile(part, b); await fs.promises.rename(part, to);
  }
  /** The oldest go when there are very many. They are made again if they're needed. */
  async trim(most = MOST) {
    const names = await fs.promises.readdir(this.dir).catch(() => [] as string[]); if (names.length <= most) return;
    const all = await Promise.all(names.map(async n => ({ n, at: (await fs.promises.stat(path.join(this.dir, n)).catch(() => undefined))?.mtimeMs ?? 0 })));
    for (const x of all.sort((a, b) => a.at - b.at).slice(0, names.length - Math.floor(most * 0.8))) await fs.promises.rm(path.join(this.dir, x.n), { force: true });
  }
}
