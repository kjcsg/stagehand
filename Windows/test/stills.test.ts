import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { filesIn, isOutside, moved } from '../src/core/files.ts';
import { Stills } from '../src/main/stills.ts';

const webp = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBP'), Buffer.alloc(8)]);

test('a small copy is kept until the file changes', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stills-')), f = path.join(dir, 'a.jpg'); fs.writeFileSync(f, 'one');
  const s = new Stills(path.join(dir, 'small'), async p => (fs.existsSync(p) ? p : undefined)), a = await s.look(f, 0);
  if (a.is === 'missing') throw new Error('missing'); assert.equal(a.is as string, 'make');
  await s.keep(a.id, webp); assert.deepEqual(await s.look(f, 0), { is: 'here', id: a.id });
  assert.equal((await s.look(f, 3)).is, 'make');
  fs.writeFileSync(f, 'another'); assert.equal((await s.look(f, 0)).is, 'make');
  assert.deepEqual(await s.look(path.join(dir, 'gone.jpg'), 0), { is: 'missing' });
});

test('only small pictures are kept, and only in their own folder', async () => {
  const s = new Stills(fs.mkdtempSync(path.join(os.tmpdir(), 'stills-')), async p => p);
  await assert.rejects(async () => s.keep('../../show', webp)); await assert.rejects(async () => s.keep('a'.repeat(32), Buffer.from('<html>')));
  assert.equal(s.file('..%2fshow'), undefined);
});

test('the oldest small copies go first', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stills-')), s = new Stills(dir, async p => p);
  for (let i = 0; i < 10; i++) { const f = s.file(String(i).repeat(32))!; fs.writeFileSync(f, webp); fs.utimesSync(f, 1000 + i, 1000 + i); }
  await s.trim(5); assert.deepEqual(fs.readdirSync(dir).map(n => n[0]).sort(), ['6', '7', '8', '9']);
});

test('media outside the library is found and pointed at its copy', () => {
  const p = { id: 'x', background: { id: 'm', path: '//server/share/sky.jpg', kind: 'image' }, slides: [{ imagePath: '//server/share/logo.png', text: 'sky' }], rest: { a: 1 } };
  assert.deepEqual(filesIn(p).sort(), ['//server/share/logo.png', '//server/share/sky.jpg']);
  assert.ok(isOutside('C:\\Lib\\Media', '//server/share/sky.jpg')); assert.ok(!isOutside('C:\\Lib\\Media', 'c:/lib/media/Loops/sky.jpg')); assert.ok(isOutside('C:/Lib/Media', 'C:/Lib/Media 2/sky.jpg'));
  const n = moved(p, new Map([['//server/share/logo.png', 'C:/Lib/Media/logo.png']]));
  assert.equal(n.slides[0].imagePath, 'C:/Lib/Media/logo.png'); assert.equal(n.background, p.background); assert.equal(n.rest, p.rest); assert.equal(p.slides[0].imagePath, '//server/share/logo.png');
  assert.equal(moved(p, new Map()), p);
});
