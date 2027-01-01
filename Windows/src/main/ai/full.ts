// Full control, the part that touches the computer: files, commands, and pictures of the app's windows with clicks and keys
// sent to the operator's. What goes wrong is thrown in words that the model can act on.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import type { BrowserWindow, NativeImage, WebContents } from 'electron';
import { LONG } from '../../core/aitools.ts';
import type { FullApp, Seen, Step } from '../../core/fulltools.ts';
import { WORD_FILES, wordsOf } from '../words.ts';

/** Where a path really leads, also when its last parts aren't there yet. */
function real(f: string): string { try { return fs.realpathSync.native(f); } catch { const up = path.dirname(f); return up === f ? f : path.join(real(up), path.basename(f)); } }
const fold = (f: string) => (process.platform === 'linux' ? f : f.toLowerCase());
const within = (f: string, dir: string) => { const r = path.relative(fold(real(dir)), fold(real(f))); return r === '' || (!r.startsWith('..') && !path.isAbsolute(r)); };
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));

export interface Places { /** The app's own folder of settings. */ settings: string; library(): string; media(): string; trash(f: string): Promise<void>; stop(): AbortSignal | undefined }
export function filesFor(d: Places): FullApp['files'] {
  const whole = (f: string) => { if (!path.isAbsolute(f)) throw new Error(`Give the whole path, not "${f}".`); return path.normalize(f); };
  // The keys are locked to the account, and what unlocks them is beside them.
  const open = (f: string) => { const p = whole(f), n = path.basename(real(p)).toLowerCase(); if (within(p, d.settings) && ['keys.json', 'local state'].includes(n)) throw new Error('That file holds keys, and is never opened.'); return p; };
  const own = (f: string) => {
    const p = open(f), lib = d.library();
    if (within(lib, p) || within(p, lib) && !within(p, d.media())) throw new Error("That belongs to the library that is open. Change it with the app's tools, or it would be written over.");
    if (within(d.settings, p) || within(p, d.settings) && /^settings.*\.json$/i.test(path.basename(p))) throw new Error("Those are the app's own settings. Change them with change_settings.");
    if (within(p, path.join(d.settings, 'plugins'))) throw new Error("Plugins are added and changed by the person, in Settings, Plugins.");
    return p;
  };
  return {
    async list(folder, deep, find) {
      const at = whole(folder), out: object[] = [], word = find?.toLowerCase(), queue = [at]; let seen = 0, more = false;
      while (queue.length && !more) {
        const dir = queue.shift()!; let l: fs.Dirent[];
        try { l = await fs.promises.readdir(dir, { withFileTypes: true }); } catch (e) { if (dir === at) throw new Error(`${folder} can't be looked in: ${(e as Error).message}`); continue; }
        for (const x of l.sort((a, b) => a.name.localeCompare(b.name))) {
          const f = path.join(dir, x.name); if (++seen > 200_000 || out.length >= 1000 || d.stop()?.aborted) { more = true; break; }
          if (deep && x.isDirectory()) queue.push(f);
          if (word && !x.name.toLowerCase().includes(word)) continue;
          const s = x.isFile() ? await fs.promises.stat(f).catch(() => undefined) : undefined;
          out.push({ name: deep ? path.relative(at, f) : x.name, ...(x.isDirectory() ? { folder: true } : {}), ...(s ? { bytes: s.size, changed: s.mtime.toISOString().slice(0, 16) } : {}) });
        }
      }
      return { in: at, found: out, ...(more ? { more: 'There is more than this. Look in a smaller folder, or use find.' } : {}) };
    },
    async read(file, from) {
      const f = open(file), kind = path.extname(f).slice(1).toLowerCase(), s = await fs.promises.stat(f);
      if (!s.isFile()) throw new Error(`${file} isn't a file.`);
      if (s.size > 60_000_000) throw new Error('That file is too large to read. run_command can take a part of it.');
      let t: string;
      if (WORD_FILES.includes(kind) && !['txt', 'md', 'csv'].includes(kind)) t = wordsOf(f).text;
      else { const b = await fs.promises.readFile(f); t = b[0] === 0xff && b[1] === 0xfe ? b.toString('utf16le') : b.toString('utf8'); if (t.slice(0, 4000).includes('\0')) throw new Error("That isn't a text file."); }
      return `${t.slice(from, from + LONG)}${t.length > from + LONG ? `\n(there is more: go on from ${from + LONG} of ${t.length})` : ''}`;
    },
    async write(file, text, add) { const f = own(file); await fs.promises.mkdir(path.dirname(f), { recursive: true }); if (add) await fs.promises.appendFile(f, text); else await fs.promises.writeFile(f, text); },
    async move(from, to, copy) {
      const a = copy ? open(from) : own(from), b = own(to);
      if (!fs.existsSync(a)) throw new Error(`There is nothing at ${from}.`);
      if (within(d.settings, a)) throw new Error('That folder holds keys, and is never copied.');
      if (fs.existsSync(b) && !(!copy && fold(a) === fold(b))) throw new Error(`There is already something at ${to}.`);
      await fs.promises.mkdir(path.dirname(b), { recursive: true });
      if (copy) return fs.promises.cp(a, b, { recursive: true, errorOnExist: true, force: false });
      try { await fs.promises.rename(a, b); } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== 'EXDEV') throw e;
        // To another drive: the first one goes only once all of it is there.
        await fs.promises.cp(a, b, { recursive: true, errorOnExist: true, force: false }); await fs.promises.rm(a, { recursive: true });
      }
    },
    async trash(file) { const f = own(file); if (!fs.existsSync(f)) throw new Error(`There is nothing at ${file}.`); await d.trash(f); },
    run(command, folder, seconds) {
      const win = process.platform === 'win32', stop = d.stop(), lead = '$ProgressPreference="SilentlyContinue";[Console]::OutputEncoding=[Text.Encoding]::UTF8;';
      const { ELECTRON_RUN_AS_NODE: _, ...env } = process.env;
      return new Promise((done, bad) => {
        const p = win ? spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', Buffer.from(lead + command, 'utf16le').toString('base64')], { cwd: folder && whole(folder), env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
          : spawn('/bin/sh', ['-c', command], { cwd: folder && whole(folder), env, detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
        let out = '', late = false;
        const take = (b: Buffer) => { if (out.length < 400_000) out += b; };
        // With everything it started.
        const end = () => { if (p.pid) try { if (win) spawn('taskkill', ['/pid', String(p.pid), '/t', '/f'], { windowsHide: true, stdio: 'ignore' }).on('error', () => {}); else process.kill(-p.pid, 'SIGKILL'); } catch { /* it had ended */ } };
        const clock = setTimeout(() => { late = true; end(); finish(null); }, seconds * 1000);
        const halt = () => { end(); finish(null); }; stop?.addEventListener('abort', halt, { once: true });
        let over = false; const finish = (code: number | null) => { if (over) return; over = true; clearTimeout(clock); stop?.removeEventListener('abort', halt); done(`${out.trim()}${late ? `\n(stopped after ${seconds} seconds)` : code ? `\n(it ended with ${code})` : ''}`.trim()); };
        p.stdout!.on('data', take); p.stderr!.on('data', take); p.on('error', e => { over = true; clearTimeout(clock); bad(new Error(`That couldn't be run: ${e.message}`)); });
        // Something it left running may hold on to its output, so its own end is what counts.
        p.on('exit', code => setTimeout(() => finish(code), 200)); if (stop?.aborted) halt();
      });
    },
  };
}

/** Runs in the window: what can be used in it, by the middle of each. */
function controls(scale: number) {
  const seen = new Set<string>(), out: string[] = [], top = [...document.querySelectorAll('dialog[open]')].some(d => d.matches(':modal'));
  for (const e of document.querySelectorAll<HTMLElement>('button, input, select, textarea, a, [role=button], [role=tab], [role=option], [role=menuitem], summary, [contenteditable=true]')) {
    if (e.closest('dialog[aria-label="AI"]') || (top && !e.closest('dialog:modal'))) continue;
    const r = e.getBoundingClientRect(), x = Math.round(r.left + r.width / 2), y = Math.round(r.top + r.height / 2);
    if (r.width < 4 || r.height < 4 || x < 0 || y < 0 || x > innerWidth || y > innerHeight) continue;
    const hit = document.elementFromPoint(x, y); if (!hit || !(e.contains(hit) || hit.contains(e))) continue;
    const i = e as HTMLInputElement, name = (e.getAttribute('aria-label') || i.labels?.[0]?.innerText || e.innerText || e.title || i.placeholder || '').trim().replace(/\s+/g, ' ').slice(0, 80);
    const value = e.tagName === 'SELECT' ? (e as unknown as HTMLSelectElement).selectedOptions[0]?.text : i.type === 'checkbox' || i.type === 'radio' ? (i.checked ? 'on' : 'off') : i.type === 'password' ? '' : e.tagName === 'INPUT' || e.tagName === 'TEXTAREA' ? i.value.slice(0, 80) : e.getAttribute('aria-pressed') === 'true' || e.getAttribute('aria-selected') === 'true' ? 'on' : '';
    const line = `${Math.round(x * scale)},${Math.round(y * scale)} ${e.getAttribute('role') ?? (e.tagName === 'INPUT' ? i.type : e.tagName.toLowerCase())} "${name}"${value ? ` = ${value}` : ''}${i.disabled ? ' (off now)' : ''}`;
    if (!seen.has(line)) { seen.add(line); out.push(line); }
    if (out.length >= 300) break;
  }
  return out.join('\n');
}
const WIDE = 1440;
const soon = <T>(p: Promise<T>, what: string) => Promise.race([p, wait(8000).then(() => { throw new Error(what); })]);
async function shot(wc: WebContents): Promise<NativeImage> { const i = await soon(wc.capturePage(), 'It gave no picture. The window may be hidden.'); if (i.isEmpty()) throw new Error('It gave no picture. The window may be hidden.'); return i; }
const jpeg = (i: NativeImage, w: number): Seen => { const s = i.resize({ width: w, quality: 'good' }), { width, height } = s.getSize(); return { jpeg: s.toJPEG(82).toString('base64'), width, height }; };

export async function seeOutput(wc: WebContents | undefined): Promise<Seen> { if (!wc) throw new Error("That output isn't open, so there is nothing to see. Outputs may be off, or its display isn't connected."); const i = await shot(wc); return jpeg(i, Math.min(WIDE, i.getSize().width)); }
/** The operator's window: one picture's pixels stand for the same place until the window changes size. */
export async function seeWindow(w: BrowserWindow): Promise<Seen> {
  const wide = w.getContentBounds().width, to = Math.min(WIDE, wide), s = jpeg(await shot(w.webContents), to);
  return { ...s, controls: await soon(w.webContents.executeJavaScript(`(${controls})(${(to / wide) * w.webContents.getZoomFactor()})`), 'The window is busy.') as string };
}
const MODS: Record<string, 'control' | 'shift' | 'alt' | 'meta'> = { ctrl: 'control', control: 'control', shift: 'shift', alt: 'alt', option: 'alt', cmd: 'meta', command: 'meta', meta: 'meta' };
const KEYS: Record<string, string> = { arrowup: 'Up', arrowdown: 'Down', arrowleft: 'Left', arrowright: 'Right', esc: 'Escape', enter: 'Return', ' ': 'Space', del: 'Delete' };
export async function useWindow(w: BrowserWindow, steps: Step[], stop?: AbortSignal) {
  const wc = w.webContents, scale = w.getContentBounds().width / Math.min(WIDE, w.getContentBounds().width), b = w.getContentBounds();
  const spot = (x?: number, y?: number) => { const p = { x: Math.round((x ?? NaN) * scale), y: Math.round((y ?? NaN) * scale) }; if (!(p.x >= 0 && p.y >= 0 && p.x < b.width && p.y < b.height)) throw new Error('That step needs an x and y inside the picture.'); return p; };
  const mouse = (type: 'mouseDown' | 'mouseUp' | 'mouseMove', p: { x: number; y: number }, button: 'left' | 'right' = 'left', clickCount = 1, held = false) => wc.sendInputEvent({ type, ...p, button, clickCount, ...(held ? { modifiers: ['leftbuttondown'] } : {}) });
  const click = async (p: { x: number; y: number }, button: 'left' | 'right', times: number) => { mouse('mouseMove', p); for (let n = 1; n <= times; n++) { mouse('mouseDown', p, button, n); mouse('mouseUp', p, button, n); } };
  for (const s of steps) {
    if (stop?.aborted) throw new Error('The person stopped this.');
    if (s.do === 'click') await click(spot(s.x, s.y), 'left', 1); else if (s.do === 'double_click') await click(spot(s.x, s.y), 'left', 2); else if (s.do === 'right_click') await click(spot(s.x, s.y), 'right', 1);
    else if (s.do === 'move') mouse('mouseMove', spot(s.x, s.y));
    else if (s.do === 'drag') { const a = spot(s.x, s.y), z = spot(s.to_x, s.to_y); mouse('mouseMove', a); mouse('mouseDown', a); for (let n = 1; n <= 12; n++) { await wait(16); mouse('mouseMove', { x: Math.round(a.x + ((z.x - a.x) * n) / 12), y: Math.round(a.y + ((z.y - a.y) * n) / 12) }, 'left', 1, true); } await wait(50); mouse('mouseUp', z); }
    else if (s.do === 'scroll') { const p = spot(s.x, s.y); wc.sendInputEvent({ type: 'mouseWheel', ...p, deltaX: 0, deltaY: -(s.by ?? 400), canScroll: true }); }
    else if (s.do === 'type') await wc.insertText(s.text ?? '');
    else if (s.do === 'wait') await wait(Math.min(10, Math.max(0, s.seconds ?? 1)) * 1000);
    else {
      const l = (s.key ?? '').split('+').map(x => x.trim()).filter(Boolean), last = l.pop(); if (!last) throw new Error('That step needs a key.');
      const modifiers = l.map(x => { const m = MODS[x.toLowerCase()]; if (!m) throw new Error(`There is no key ${x} to hold.`); return m; }), keyCode = KEYS[last.toLowerCase()] ?? last;
      wc.sendInputEvent({ type: 'keyDown', keyCode, modifiers }); if (!modifiers.some(m => m !== 'shift') && (keyCode.length === 1 || keyCode === 'Return' || keyCode === 'Space')) wc.sendInputEvent({ type: 'char', keyCode, modifiers }); wc.sendInputEvent({ type: 'keyUp', keyCode, modifiers });
    }
    await wait(120);
  }
  await wait(350);
}
