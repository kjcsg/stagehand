// What a library was like when it last agreed with its shared folder. It belongs to that one library: read for another
// one, every song that one lacks would look like a song somebody deleted.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { sameFile } from '../core/platform.ts';
import { uuid } from '../core/model.ts';
import type { Library } from '../core/merge.ts';
import { writeWhole } from './store.ts';

export interface Stamp { id: string; rev: string }
export interface History { base: Library; stamp: Stamp }
/** In the library's folder, and written anew each time. An older copy of the folder put in its place has another one. */
export const SYNC_MARK = '.stagehand-sync';

const full = (root: string) => path.resolve(root);
/** Two ways of writing one folder. Where case counts they are two, and then nothing is shared between them, which is the safe way round. */
export const sameFolder = (a: string, b: string) => (process.platform === 'linux' ? full(a) === full(b) : sameFile(full(a), full(b)));
/** The file that holds it, in `dir`, by which folder the library is in. */
export const historyOf = (dir: string, root: string) => path.join(dir, `${createHash('sha256').update(process.platform === 'linux' ? full(root) : full(root).normalize('NFC').toLowerCase()).digest('hex').slice(0, 24)}.json`);

/** Nothing when this library has none of its own. Then the two are put together, and nothing counts as deleted. */
export function readHistory(file: string, root: string): History | undefined {
  try { const h = JSON.parse(fs.readFileSync(file, 'utf8')); return h.mark && h.mark === fs.readFileSync(path.join(root, SYNC_MARK), 'utf8') && h.base && h.stamp ? { base: h.base, stamp: h.stamp } : undefined; } catch { return undefined; }
}
export function writeHistory(file: string, root: string, h: History) {
  const mark = uuid();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  writeWhole(file, JSON.stringify({ mark, ...h })); writeWhole(path.join(root, SYNC_MARK), mark);
}
/**
 * Whether the shared folder chosen in 0.8.1 or before was chosen for this library. Nothing said so then, but the one
 * history there was has the ids of what was synced. Most of them are missing from a library opened since.
 */
export function wasFor(old: string, here: { id: string }[]) {
  let ids: string[]; try { ids = JSON.parse(fs.readFileSync(old, 'utf8')).base.presentations.map((p: { id: string }) => p.id); } catch { return true; }
  const mine = new Set(here.map(p => p.id)); return !ids.length || ids.filter(id => mine.has(id)).length >= ids.length / 2;
}
