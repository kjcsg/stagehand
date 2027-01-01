// A short record of what the app did, kept on this computer, to find out afterwards why something went wrong. It holds
// no words of songs, keys or sign-ins. Crash records from the system go beside it. Nothing is ever sent anywhere.
import fs from 'node:fs';
import path from 'node:path';

const LARGEST = 1_000_000;
let dir = '', was = '';
const file = () => path.join(dir, 'stagehand.log'), open = () => path.join(dir, 'running');

/** Starts it. True when the app stopped last time without closing. */
export function startLog(folder: string): boolean {
  dir = folder; let fell = false;
  try {
    fs.mkdirSync(dir, { recursive: true });
    if ((fs.statSync(file(), { throwIfNoEntry: false })?.size ?? 0) > LARGEST) fs.renameSync(file(), path.join(dir, 'stagehand.before.log'));
    fell = fs.existsSync(open()); fs.writeFileSync(open(), '');
  } catch { /* without a log everything else works */ }
  return fell;
}
/** Written at once, so the last line is there even when the app goes down right after it. */
export function note(s: string) { if (!dir) return; try { fs.appendFileSync(file(), `${new Date().toISOString()}  ${s.replace(/\s*\n\s*/g, ' | ')}\n`); } catch { /* as above */ } }
/** Only when it says something else than last time. */
export function noteChange(s: string) { if (s !== was) { was = s; note(s); } }
export function endLog() { note('Closed'); try { fs.rmSync(open(), { force: true }); } catch { /* as above */ } }
