// Makes plugins/atem/library.js: the atem-connection library and what it needs, in one file that runs shut in, where
// there is no Node. Its sockets go through what a plugin is given. `node plugins/atem-library.mjs`, for another version
// of it. It needs the app's own `npm ci` to have been run.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';

const VERSIONS = ['atem-connection@3.11.1', 'buffer@6.0.3'], here = import.meta.dirname, out = path.join(here, 'atem', 'library.js');
const { build } = createRequire(path.join(here, '../Windows/'))('esbuild'), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'atem-'));
const write = (name, text) => { fs.mkdirSync(path.join(dir, path.dirname(name)), { recursive: true }); fs.writeFileSync(path.join(dir, name), text); return path.join(dir, name); };
try {
  write('package.json', '{"private":true}');
  execFileSync('npm', ['install', '--ignore-scripts', '--no-audit', '--no-fund', ...VERSIONS], { cwd: dir, stdio: 'inherit', shell: process.platform === 'win32' });
  // Stand-ins for the parts of Node it asks for.
  const alias = {
    dgram: write('in/dgram.js', `
let open = () => { throw new Error('no sockets'); };
export const useSockets = f => { open = f; };
/** As much of a UDP socket as the library uses. It reaches one address, from the first packet on. */
export function createSocket() {
  const on = {}; let line, closed = false;
  const fail = e => { if (!closed) on.error?.(e); };
  return {
    on(name, f) { on[name] = f; return this; }, bind() {}, getRecvBufferSize: () => Infinity,
    send(data, _from, _length, port, address) {
      line ??= open(address, port).then(l => { if (closed) l.close(); else l.onData(d => { if (!closed) on.message?.(Buffer.from(d), { address, size: d.length }); }); return l; });
      line.then(l => { if (!closed) return l.send(new Uint8Array(data)); }).catch(fail);
    },
    close(done) { closed = true; line?.then(l => l.close(), () => {}); setTimeout(() => done?.(), 0); },
  };
}`),
    // The app looks names up, and lets through only what comes from there.
    net: write('in/net.js', 'export const isIP = () => 0;'), dns: write('in/dns.js', 'export const promises = { lookup: async address => ({ address }) };'),
    perf_hooks: write('in/perf.js', 'export const performance = globalThis.performance;'),
    // A page of its own has no need for threads.
    threadedclass: write('in/threads.js', `import { AtemSocketChild } from 'atem-connection/dist/lib/atemSocketChild.js';
export const threadedClass = async (_file, _name, args) => new AtemSocketChild(...args);
export const ThreadedClassManager = { onEvent() {}, async destroy() {} };`),
    'exit-hook': write('in/exit.js', 'module.exports = () => () => {};'),
    // For drawing labels and sending pictures, which a plugin doesn't do.
    '@julusian/freetype2': write('in/type.js', "export const NewFace = () => { throw new Error('not here'); };"), 'fs/promises': write('in/files.js', "export const readFile = async () => { throw new Error('not here'); };"), crypto: write('in/crypto.js', "export const createHash = () => { throw new Error('not here'); };"), path: write('in/path.js', "export const join = (...a) => a.join('/'); export const resolve = join;"),
    wavefile: write('in/wave.js', "export class WaveFile { constructor() { throw new Error('not here'); } }"),
  };
  const r = await build({
    stdin: { contents: "export { Atem, Enums } from 'atem-connection'; export { useSockets } from 'dgram';", resolveDir: dir }, bundle: true, write: false, format: 'esm', platform: 'browser', target: 'chrome140', charset: 'utf8', legalComments: 'inline', logLevel: 'warning', metafile: true,
    alias, absWorkingDir: fs.realpathSync(dir), inject: [write('in/buffer.js', "export { Buffer } from 'buffer/';")], define: { 'process.env.NODE_ENV': '"production"', __dirname: '""' },
  });
  // Everything that ended up in it keeps its license.
  const used = [...new Set(Object.keys(r.metafile.inputs).flatMap(f => /node_modules\/((?:@[^/]+\/)?[^/]+)\//.exec(f.split(path.sep).join('/'))?.[1] ?? []))].sort();
  const licenses = used.map(n => { const at = path.join(dir, 'node_modules', n), p = JSON.parse(fs.readFileSync(path.join(at, 'package.json'), 'utf8')), f = fs.readdirSync(at).find(x => /^licen[cs]e/i.test(x)); return `${n} ${p.version} (${p.license})\n\n${f ? fs.readFileSync(path.join(at, f), 'utf8').trim() : ''}`; });
  const text = r.outputFiles[0].text.replaceAll('\r\n', '\n').replaceAll(/[ \t]+$/gm, '').replaceAll(/^\/\/# sourceMapping.*\n/gm, '');
  // One kind of line ending, or git changes it and its sum on the list is another.
  fs.writeFileSync(out, (`// Made by ../atem-library.mjs: change that, not this. It holds the libraries named here, as their authors wrote them,\n// with stand-ins for the parts of Node that a plugin doesn't have.\n/*\n${licenses.join('\n\n----\n\n').replaceAll('*/', '* /')}\n*/\n${text}`).replaceAll('\r\n', '\n'));
  console.log(`${used.join(', ')}: ${Math.round(fs.statSync(out).size / 1024)} KB`);
} finally { fs.rmSync(dir, { recursive: true, force: true }); }
