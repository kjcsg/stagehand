// Puts a newer version in the place of the one that just closed, then opens it. It runs by itself, as `swap.cjs job.json`,
// because a program can't replace its own files while it is open. The old version goes back if anything goes wrong.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

/** `mac`: `from` and `to` are whole apps. Otherwise they are folders, and only what the new one holds is replaced in the old one. */
export interface Job { pid: number; from: string; to: string; mac: boolean; /** Run afterwards, whichever version is there then. */ open?: { program: string; args: string[] }; result: string; version: string; env?: Record<string, string> }

// Electron reads inside .asar files as if they were folders. Here they are files.
(process as { noAsar?: boolean }).noAsar = true;
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
const alive = (pid: number) => { try { process.kill(pid, 0); return true; } catch (e) { return (e as NodeJS.ErrnoException).code === 'EPERM'; } };
/** Windows holds a program's files for a moment after it ends, and virus scanners for longer. */
async function patiently(f: () => void) { for (let i = 0; ; i++) try { return f(); } catch (e) { if (i >= 60) throw e; await sleep(500); } }
function copy(from: string, to: string) {
  const s = fs.lstatSync(from);
  if (s.isSymbolicLink()) fs.symlinkSync(fs.readlinkSync(from), to);
  else if (s.isDirectory()) { fs.mkdirSync(to, { recursive: true }); for (const n of fs.readdirSync(from)) copy(path.join(from, n), path.join(to, n)); }
  else { fs.copyFileSync(from, to); fs.chmodSync(to, s.mode); }
}
const gone = (p: string) => { try { fs.rmSync(p, { recursive: true, force: true }); } catch { /* it is only in the way */ } };

export async function replace(from: string, to: string, mac: boolean) {
  const near = (what: string) => (mac ? path.join(path.dirname(to), `.${path.basename(to)}-${what}`) : path.join(to, `.stagehand-${what}`)), fresh = near('new'), old = near('old');
  gone(fresh); gone(old);
  // The slow part is done beside the old version, which stays whole until every file is there.
  try { copy(from, fresh); } catch (e) { gone(fresh); throw e; }
  const steps = mac ? [[to, old, fresh]] : fs.readdirSync(fresh).map(n => [path.join(to, n), path.join(old, n), path.join(fresh, n)]), done: string[][] = [];
  try {
    if (!mac) fs.mkdirSync(old);
    for (const s of steps) {
      const [at, aside, next] = s;
      if (fs.existsSync(at)) await patiently(() => fs.renameSync(at, aside));
      done.push(s);
      await patiently(() => fs.renameSync(next, at));
    }
  } catch (e) {
    for (const [at, aside] of done.reverse()) { if (fs.existsSync(aside)) { gone(at); await patiently(() => fs.renameSync(aside, at)); } else gone(at); }
    gone(fresh); gone(old); throw e;
  }
  gone(fresh); gone(old);
}

async function main(file: string) {
  const job = JSON.parse(fs.readFileSync(file, 'utf8')) as Job; let why: string | undefined;
  try {
    for (let i = 0; alive(job.pid); i++) { if (i > 240) throw new Error('Stagehand was still open after two minutes.'); await sleep(500); }
    await replace(job.from, job.to, job.mac);
  } catch (e) { why = (e as Error).message; }
  try { fs.writeFileSync(job.result, JSON.stringify({ version: job.version, why })); } catch { /* it opens all the same */ }
  if (job.open) { const { ELECTRON_RUN_AS_NODE: _, ...env } = process.env; spawn(job.open.program, job.open.args, { detached: true, stdio: 'ignore', env, cwd: path.dirname(job.to) }).unref(); }
}
if (process.argv[2]?.endsWith('job.json')) void main(process.argv[2]);
