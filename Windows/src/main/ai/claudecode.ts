// Runs the Claude Code that is installed on this computer, as it is, signed in the way its owner signed it in. The app
// never sees or keeps that sign-in. It gets the app's own tools and web search, and none of its usual ones for files and commands: with full control, the app's are the ones it uses.
import { MAC } from '../../core/platform.ts';
import { execFile, spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AIReady } from '../../core/api.ts';
import type { MCP } from '../mcp.ts';
import { lines, type Engine, type Turn } from './engine.ts';

type Any = any;
const WIN = process.platform === 'win32';
export function findClaude(env = process.env, home = os.homedir()): string | undefined {
  const dirs = (env.PATH ?? env.Path ?? '').split(path.delimiter).filter(Boolean).map(d => d.replace(/^"|"$/g, ''));
  const more = WIN ? [path.join(home, '.local', 'bin'), path.join(env.LOCALAPPDATA ?? '', 'Microsoft', 'WinGet', 'Links'), path.join(env.APPDATA ?? '', 'npm')] : [path.join(home, '.local/bin'), '/opt/homebrew/bin', '/usr/local/bin'];
  const file = (f: string) => { try { return fs.statSync(f).isFile(); } catch { return false; } };
  for (const d of [...dirs, ...more]) {
    if (!path.isAbsolute(d)) continue;
    // npm puts a script on the path, and the program itself further in.
    const hit = (WIN ? ['claude.exe', 'node_modules/@anthropic-ai/claude-code/bin/claude.exe'] : ['claude']).map(n => path.join(d, n)).find(file);
    if (hit) return hit;
  }
  return undefined;
}
const GET = "Claude Code isn't on this computer yet. Install it from claude.com/claude-code, sign in, and try again.", SIGN = "Claude Code isn't signed in on this computer.", OLD = 'This Claude Code is too old for this. Run "claude update" in a terminal, and try again.';

const environment = () => {
  const { ELECTRON_RUN_AS_NODE: _, ...env } = process.env, near = [env.NO_PROXY ?? env.no_proxy, '127.0.0.1'].filter(Boolean).join(',');
  return { ...env, NO_PROXY: near, no_proxy: near };
};
export function ready(): Promise<AIReady> {
  const exe = findClaude(); if (!exe) return Promise.resolve({ ok: false, note: GET });
  return new Promise(done => execFile(exe, ['auth', 'status'], { env: environment(), timeout: 20_000, windowsHide: true }, (e, out) => {
    try { const s = JSON.parse(out); return done(s.loggedIn ? { ok: true, note: 'Claude Code is here and signed in.' } : { ok: false, note: SIGN, signIn: true }); } catch { done({ ok: false, note: e && (e as Any).killed ? "Claude Code didn't answer. Try again." : OLD }); }
  }));
}
/** A Mac's Terminal runs a script that it is given, and this one clears itself away. */
function inTerminal(exe: string, args: string[]) {
  const f = path.join(os.tmpdir(), `sign-in-${process.pid}.command`), quoted = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`;
  fs.writeFileSync(f, `#!/bin/sh\nrm -f "$0"\nexec ${[exe, ...args].map(quoted).join(' ')}\n`, { mode: 0o700 });
  execFile('/usr/bin/open', ['-a', 'Terminal', f], () => {});
}
/** Claude Code's own sign-in, in its own window. */
export function signIn() {
  const exe = findClaude(); if (!exe) throw new Error(GET);
  if (MAC) return inTerminal(exe, ['auth', 'login']);
  const p = WIN ? spawn(process.env.ComSpec ?? 'cmd.exe', ['/d', '/s', '/c', `"start "Claude Code" "${exe}" auth login"`], { env: environment(), windowsVerbatimArguments: true, windowsHide: true, detached: true, stdio: 'ignore' }) : spawn(exe, ['auth', 'login'], { env: environment(), detached: true, stdio: 'ignore' });
  p.on('error', () => {}); p.unref();
}

export class ClaudeCode implements Engine {
  private session?: string; private mcp: MCP; private folder: string;
  constructor(mcp: MCP, folder: string) { this.mcp = mcp; this.folder = folder; }

  async answer(t: Turn) {
    const exe = findClaude(); if (!exe) throw new Error(GET);
    const url = await this.mcp.start(), at = (n: string, v: string) => { const f = path.join(this.folder, n); fs.writeFileSync(f, v); return f; };
    fs.mkdirSync(this.folder, { recursive: true });
    // The word that opens the tools is passed along, not written down.
    const config = at('tools.json', JSON.stringify({ mcpServers: { screens: { type: 'http', url, headers: { Authorization: 'Bearer ${CHURCH_SCREENS_WORD}' } } } })), system = at('about.txt', t.system);
    const web = t.full ? ['WebSearch', 'WebFetch'] : ['WebSearch'];
    const args = ['-p', '--output-format', 'stream-json', '--verbose', '--include-partial-messages', '--restricted', '--strict-mcp-config', '--mcp-config', config, '--tools', ...web, '--allowedTools', 'mcp__screens', ...web, '--permission-mode', 'dontAsk', '--disable-slash-commands', '--system-prompt-file', system, ...(t.model ? ['--model', t.model] : []), ...(this.session ? ['--resume', this.session] : [])];
    const p: ChildProcess = spawn(exe, args, { cwd: this.folder, env: { ...environment(), CHURCH_SCREENS_WORD: this.mcp.word, MCP_TOOL_TIMEOUT: '180000' }, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    const stop = () => p.kill(); t.stop.addEventListener('abort', stop, { once: true }); if (t.stop.aborted) stop();
    let wrong = '', signedOut = false, ended: Any, failed: Error | undefined, noTools = false;
    p.on('error', e => { failed = e; }); p.stdin!.on('error', () => {}); p.stderr!.on('data', d => { wrong = (wrong + d).slice(-4000); });
    const closed = new Promise<void>(r => { p.on('close', () => r()); p.on('error', () => r()); });
    p.stdin!.end(t.text);
    try {
      for await (const l of lines(p.stdout!)) {
        let m: Any; try { m = JSON.parse(l); } catch { continue; }
        if (m.type === 'system' && m.subtype === 'init') { this.session = m.session_id ?? this.session; noTools = m.mcp_servers?.some((s: Any) => s.name === 'screens' && s.status === 'failed'); }
        // It would go on trying for minutes. A sign-in that has run out doesn't come back by itself.
        else if (m.subtype === 'api_retry' && m.attempt >= 2) { if (m.error === 'authentication_failed') { signedOut = true; p.kill(); break; } if (m.attempt === 2) t.step(m.error === 'rate_limit' ? 'Waiting: too much was asked in a short time' : 'Waiting for Anthropic to answer'); }
        else if (m.type === 'stream_event' && !m.parent_tool_use_id) { const e = m.event; if (e.type === 'content_block_start' && e.content_block?.type === 'text') t.part(); else if (e.type === 'content_block_delta' && e.delta?.type === 'text_delta') t.say(e.delta.text); }
        else if (m.type === 'assistant') { for (const b of m.message?.content ?? []) if (b.type === 'tool_use') { if (b.name === 'WebSearch') t.step(`Searched the web for "${b.input?.query ?? ''}"`); else if (b.name === 'WebFetch') t.step(`Read ${b.input?.url ?? 'a web page'}`); } }
        else if (m.type === 'result') { ended = m; this.session = m.session_id ?? this.session; }
      }
      await closed;
    } finally { t.stop.removeEventListener('abort', stop); if (p.exitCode === null) p.kill(); }
    if (t.stop.aborted) return;
    if (signedOut) throw new Error(`Claude Code's sign-in isn't accepted any more. Sign in again: run "claude auth login" in a terminal.`);
    const why = String(ended?.result ?? ended?.errors?.join(' ') ?? wrong).trim();
    if (failed) throw new Error(`Claude Code couldn't be started. ${failed.message}`);
    if (!ended || ended.is_error) {
      if (/unknown option|unknown argument/i.test(wrong)) throw new Error(OLD);
      if (/\/login|not logged in|authentication|OAuth/i.test(why)) throw new Error(`${SIGN} Settings, AI has the button for it.`);
      if (/No conversation found/i.test(why)) this.session = undefined;
      throw new Error(why ? `Claude Code said: ${why.slice(0, 600)}` : 'Claude Code stopped without an answer. Try again.');
    }
    if (noTools) throw new Error("Claude Code couldn't reach the app, so it answered without seeing it. A security program may be blocking it.");
  }
}
