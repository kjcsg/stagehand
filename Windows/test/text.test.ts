import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../src/core/model.ts';

test('how words fit their box is kept beside what the Mac app knows', () => {
  for (const f of ['off', 'clip', 'down', 'up', 'both', 'box'] as const) assert.equal(M.fitOf(M.textStyle({ ...M.withFit('both'), ...M.withFit(f) })), f);
  assert.equal(M.fitOf(M.textStyle({})), 'down'); assert.equal(M.fitOf(M.textStyle({ shrinkToFit: false })), 'off');
  assert.equal(M.fitOf(M.textStyle({ ...M.withFit('both'), shrinkToFit: false })), 'off', 'changed on the Mac');
});
test('line breaks can be taken out or added', () => {
  const go = (lines: M.TextStyle['lines'], ...text: string[]) => M.lined(M.textStyle({ lines, joiner: ' / ' }), text.map(t => ({ text: t }))).map(r => r.text);
  assert.deepEqual(go('join', 'one two\nthree\n'), ['one two three']); assert.deepEqual(go('replace', 'one\n', 'two\n'), ['one / ', 'two']);
  assert.deepEqual(go('word', 'one two\n', 'three '), ['one\ntwo\n', 'three']); assert.deepEqual(go('word', 'one ', ' two'), ['one\n', 'two']);
  assert.deepEqual(go('letter', 'ab ', 'c👍🏽'), ['a\nb\n\n', 'c\n👍🏽']); assert.deepEqual(go(undefined, 'a\nb'), ['a\nb']);
});
test('a box the height of its words grows away from the side they are lined up to', () => {
  const b = { x: 0, y: 100, w: 10, h: 100 }; assert.deepEqual((['top', 'middle', 'bottom'] as const).map(v => M.tall(b, v, 40).y), [100, 130, 160]);
});
