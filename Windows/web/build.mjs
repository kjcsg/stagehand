// Puts the web page and its server into dist-web, with nothing to install: the server in one file, and Stagehand's own window built for a browser. `npm run web`.
import { build } from 'esbuild';
import fs from 'node:fs';

const { version } = JSON.parse(fs.readFileSync('package.json', 'utf8')), out = 'dist-web/window';

fs.rmSync('dist-web', { recursive: true, force: true });
await build({ bundle: true, platform: 'node', format: 'cjs', target: 'node22', logLevel: 'warning', legalComments: 'linked', loader: { '.html': 'text' }, define: { VERSION: JSON.stringify(version) }, entryPoints: { server: 'src/web/main.ts' }, outExtension: { '.js': '.cjs' }, outdir: 'dist-web' });
for (const f of ['LICENSE', 'NOTICE']) fs.copyFileSync(`../${f}`, `dist-web/${f}`);
fs.copyFileSync('web/Dockerfile', 'dist-web/Dockerfile');
// The window is the app's own, with the commands going to the server. Phones have older browsers than the app does.
const page = { bundle: true, minify: true, logLevel: 'warning', legalComments: 'linked', platform: 'browser', target: ['chrome120', 'safari17', 'firefox125'], outdir: out };
await build({ ...page, entryPoints: { window: 'src/web/window.ts' } });
await build({ ...page, jsx: 'automatic', loader: { '.woff2': 'file' }, define: { 'process.env.NODE_ENV': '"production"' }, entryPoints: { operator: 'src/renderer/operator.tsx' } });
fs.appendFileSync(`${out}/operator.css`, fs.readFileSync('src/web/window.css'));
fs.writeFileSync(`${out}/fonts.js`, `window.fontData=${JSON.stringify(Object.fromEntries(fs.readdirSync(out).filter(f => f.endsWith('.woff2')).map(f => [f, `data:font/woff2;base64,${fs.readFileSync(`${out}/${f}`).toString('base64')}`])))};\n`);
fs.copyFileSync('assets/icon.png', `${out}/icon.png`); fs.copyFileSync('../Resources/Bibles/KJV.json', `${out}/KJV.json`);
fs.copyFileSync('node_modules/mediabunny/LICENSE', `${out}/Mediabunny-LICENSE`); fs.copyFileSync('node_modules/@fontsource-variable/figtree/LICENSE', `${out}/Figtree-LICENSE`);
