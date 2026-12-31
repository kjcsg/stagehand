import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import { libraryIn, ownFolder, settingsIn } from '../src/main/places.ts';

const has = (...l: string[]) => (f: string) => l.map(x => path.join('/d', x)).includes(f);
test('what Church Screens made is found again', () => {
  assert.equal(settingsIn('/d', has('Church Screens/settings.json')), path.join('/d', 'Church Screens')); assert.equal(settingsIn('/d', has()), path.join('/d', 'Stagehand'));
  assert.equal(settingsIn('/d', has('Church Screens/settings.json', 'Stagehand/settings.json')), path.join('/d', 'Stagehand'));
  assert.equal(libraryIn('/d', has('Church Screens/show.json')), path.join('/d', 'Church Screens')); assert.equal(libraryIn('/d', has('Churchfront Screens/show.json')), path.join('/d', 'Churchfront Screens')); assert.equal(libraryIn('/d', has()), path.join('/d', 'Stagehand'));
});
test('a shared folder or a copy made under the old name is carried on', () => {
  const old = path.join('/d', 'Church Screens sync'); assert.equal(ownFolder('/d', 'sync', has('Church Screens sync')), old); assert.equal(ownFolder(old, 'sync', has()), old);
  assert.equal(ownFolder('/d', 'sync', has()), path.join('/d', 'Stagehand sync')); assert.equal(ownFolder('/d', 'library copy', has()), path.join('/d', 'Stagehand library copy'));
});
