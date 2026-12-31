// Copies the whole library, with its media, to another drive. It adds and refreshes files there and never removes any.
import fs from 'node:fs';
import path from 'node:path';

const FOLDER = 'Church Screens library copy';
export const copyTarget = (chosen: string) => (path.basename(chosen) === FOLDER ? chosen : path.join(chosen, FOLDER));
export async function copyLibrary(from: string, to: string, skip: string[]): Promise<{ copied: number; same: number }> {
  const inside = (a: string, b: string) => { const r = path.relative(b, a); return !r || (!r.startsWith('..') && !path.isAbsolute(r)); };
  if (inside(to, from) || inside(from, to)) throw new Error("Choose a folder outside the library, so the copy isn't part of it.");
  let copied = 0, same = 0;
  const walk = async (rel: string): Promise<void> => {
    await fs.promises.mkdir(path.join(to, rel), { recursive: true });
    for (const e of await fs.promises.readdir(path.join(from, rel), { withFileTypes: true })) {
      const f = path.join(rel, e.name);
      if (skip.includes(f)) continue;
      if (e.isDirectory()) { await walk(f); continue; }
      if (!e.isFile()) continue;
      const a = await fs.promises.stat(path.join(from, f)), b = await fs.promises.stat(path.join(to, f)).catch(() => undefined);
      if (b && b.size === a.size && Math.abs(b.mtimeMs - a.mtimeMs) < 2000) { same++; continue; }
      // Copied beside it first, so a drive pulled out halfway never leaves half a file under the real name.
      const part = path.join(to, f + '.copying');
      await fs.promises.copyFile(path.join(from, f), part); await fs.promises.utimes(part, a.atime, a.mtime); await fs.promises.rename(part, path.join(to, f));
      copied++;
    }
  };
  await walk('');
  return { copied, same };
}
