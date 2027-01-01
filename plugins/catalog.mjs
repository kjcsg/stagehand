// Checks every plugin here and writes catalog.json, the list Stagehand reads. `node plugins/catalog.mjs`, or with
// --check to only say whether the list is up to date. It needs Node 22.18 or later and nothing else.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { inside, readSpec } from '../Windows/src/core/plugins.ts';

const here = import.meta.dirname, file = path.join(here, 'catalog.json'), plugins = [];
const left = f => /(^|\/)(README\.md|[^/]*\.test\.m?js)$/.test(f);
for (const d of fs.readdirSync(here, { withFileTypes: true }).filter(x => x.isDirectory()).map(x => x.name).sort()) {
  const dir = path.join(here, d), text = fs.readFileSync(path.join(dir, 'plugin.json'), 'utf8');
  try {
    const spec = readSpec(text), files = {};
    if (spec.id !== d) throw new Error(`its folder should be called ${spec.id}`);
    if (!spec.license) throw new Error('plugin.json needs a license to be on the list');
    if (!fs.existsSync(path.join(dir, 'README.md'))) throw new Error('it needs a README.md');
    for (const f of fs.readdirSync(dir, { recursive: true }).map(x => x.split(path.sep).join('/')).sort()) {
      const s = fs.lstatSync(path.join(dir, f));
      if (s.isSymbolicLink()) throw new Error(`${f} is a link`);
      if (s.isDirectory() || left(f)) continue;
      if (!inside(f) || !/\.(m?js|json)$/.test(f)) throw new Error(`${f} can't be in a plugin: only .js, .mjs and .json files with plain names`);
      files[f] = createHash('sha256').update(fs.readFileSync(path.join(dir, f))).digest('hex');
    }
    if (!files[spec.main]) throw new Error(`${spec.main} isn't there`);
    plugins.push({ spec: JSON.parse(text), files });
  } catch (e) { console.error(`${d}: ${e.message}`); process.exitCode = 1; }
}
const now = JSON.stringify({ plugins }, null, 2) + '\n';
if (!process.exitCode) {
  if (process.argv.includes('--check')) { if (!fs.existsSync(file) || fs.readFileSync(file, 'utf8') !== now) { console.error('catalog.json is out of date. Run: node plugins/catalog.mjs'); process.exitCode = 1; } }
  else fs.writeFileSync(file, now);
}
if (!process.exitCode) console.log(`${plugins.length} plugins are in order.`);
