// Bundles the app into dist. `node build.mjs`.
import { build } from 'esbuild';
import fs from 'node:fs';

const dev = process.argv.includes('--dev'), out = 'dist';
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out);
const base = { bundle: true, minify: !dev, sourcemap: dev, logLevel: 'warning', legalComments: 'linked', outdir: out };
await build({ ...base, platform: 'node', format: 'cjs', target: 'node22', external: ['electron', 'original-fs', 'koffi'], outExtension: { '.js': '.cjs' }, entryPoints: { main: 'src/main/main.ts', preload: 'src/preload.ts', syncwork: 'src/main/syncwork.ts', songbar: 'src/songbar.ts', swap: 'src/main/swap.ts', 'plugin-preload': 'src/plugin/preload.ts' } });
await build({ ...base, platform: 'browser', format: 'esm', target: 'chrome140', entryPoints: { 'plugin-page': 'src/plugin/page.ts' } });
await build({ ...base, platform: 'browser', target: 'chrome140', jsx: 'automatic', loader: { '.woff2': 'file' }, define: { 'process.env.NODE_ENV': JSON.stringify(dev ? 'development' : 'production') }, entryPoints: { operator: 'src/renderer/operator.tsx', output: 'src/renderer/output.tsx', songbar: 'src/renderer/songbar.ts' } });
await build({ ...base, platform: 'browser', format: 'esm', target: 'chrome140', entryPoints: { turn: 'src/renderer/turn.ts' } });
// Its writer splits color and transparency in a worker of its own.
fs.writeFileSync(`${out}/turn.html`, `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self'; worker-src blob:; connect-src media:"><script type="module" src="turn.js"></script>\n`);
// A font inside a picture has to be written into it, so the app's own are also kept as text.
const fonts = Object.fromEntries(fs.readdirSync(out).filter(f => f.endsWith('.woff2')).map(f => [f, `data:font/woff2;base64,${fs.readFileSync(`${out}/${f}`).toString('base64')}`]));
fs.writeFileSync(`${out}/fonts.js`, `window.fontData=${JSON.stringify(fonts)};\n`);
const csp = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' media: data:; media-src media:; connect-src media:";
for (const name of ['operator', 'output', 'songbar']) {
  fs.writeFileSync(`${out}/${name}.html`, `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${csp}"><title>Stagehand</title><link rel="stylesheet" href="${name}.css"></head><body class="${name}"><div id="root"></div><script src="fonts.js"></script><script src="${name}.js"></script></body></html>\n`);
}
fs.copyFileSync('../Resources/Bibles/KJV.json', `${out}/KJV.json`);
// What was part of the app before it was a plugin. A computer that used it gets it without going online.
fs.cpSync('../plugins/onyx', `${out}/plugins/onyx`, { recursive: true, filter: f => !/\.md$|\.test\.mjs$/.test(f) });
// What the commands take and the settings can be, for the AI to look up.
fs.writeFileSync(`${out}/types.txt`, ['api', 'model'].map(f => fs.readFileSync(`src/core/${f}.ts`, 'utf8')).join('\n'));
fs.copyFileSync('src/renderer/tap.js', `${out}/tap.js`);
for (const f of ['icon.png', 'remote.html', 'stage.html']) fs.copyFileSync(`assets/${f}`, `${out}/${f}`);
for (const f of ['LICENSE', 'NOTICE']) fs.copyFileSync(`../${f}`, `${out}/${f}`);
fs.copyFileSync('node_modules/mediabunny/LICENSE', `${out}/Mediabunny-LICENSE`);
fs.copyFileSync('node_modules/@fontsource-variable/figtree/LICENSE', `${out}/Figtree-LICENSE`);
