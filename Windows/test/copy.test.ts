import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { copyLibrary, copyTarget } from '../src/main/copy.ts';

test('a library copy refreshes what changed and never removes anything', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'copy-')), lib = path.join(root, 'lib'), to = copyTarget(path.join(root, 'usb')), put = (d: string, f: string, t: string) => { fs.mkdirSync(path.dirname(path.join(d, f)), { recursive: true }); fs.writeFileSync(path.join(d, f), t); };
  put(lib, 'show.json', '{}'); put(lib, 'Media/a.png', 'aaa'); put(lib, '.lock', 'x');
  assert.deepEqual(await copyLibrary(lib, to, ['.lock']), { copied: 2, same: 0 });
  put(to, 'Media/kept.png', 'k'); fs.rmSync(path.join(lib, 'Media/a.png')); put(lib, 'show.json', '{"changed":1}');
  assert.deepEqual(await copyLibrary(lib, to, ['.lock']), { copied: 1, same: 0 });
  assert.deepEqual(fs.readdirSync(path.join(to, 'Media')).sort(), ['a.png', 'kept.png']); assert.ok(!fs.existsSync(path.join(to, '.lock')));
  assert.equal(copyTarget(to), to);
  await assert.rejects(copyLibrary(lib, path.join(lib, 'inside'), []));
  fs.rmSync(root, { recursive: true });
});
