// Puts the web page and its server into dist-web, as one file with nothing to install. `npm run web`.
import { build } from 'esbuild';
import fs from 'node:fs';

fs.rmSync('dist-web', { recursive: true, force: true });
await build({ bundle: true, platform: 'node', format: 'cjs', target: 'node22', logLevel: 'warning', legalComments: 'linked', loader: { '.html': 'text' }, entryPoints: { server: 'src/web/main.ts' }, outExtension: { '.js': '.cjs' }, outdir: 'dist-web' });
for (const f of ['LICENSE', 'NOTICE']) fs.copyFileSync(`../${f}`, `dist-web/${f}`);
fs.copyFileSync('web/Dockerfile', 'dist-web/Dockerfile');
