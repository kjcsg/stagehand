import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../src/core/model.ts';
import { dress, lookAt, pieces, respan, retext, undress } from '../src/core/spans.ts';
import { steps } from '../src/core/builds.ts';
import { readRTF } from '../src/core/rtf.ts';

const red = M.rgba(1, 0, 0);
test('part of the words is given a look, and loses it again', () => {
  const t = 'one two three', a = dress(t, undefined, 4, 7, { bold: true })!;
  assert.deepEqual(a, [{ text: 'one ' }, { text: 'two', bold: true }, { text: ' three' }]);
  const b = dress(t, a, 0, 7, { color: red })!; assert.deepEqual(b.map(s => s.text), ['one ', 'two', ' three']); assert.deepEqual(lookAt(t, b, 0, 7), { color: red }); assert.deepEqual(lookAt(t, b, 4, 7), { bold: true, color: red });
  assert.deepEqual(dress(t, b, 4, 7, { bold: undefined }), [{ text: 'one two', color: red }, { text: ' three' }]);
  assert.equal(undress(t, b, 0, t.length), undefined);
  assert.deepEqual(pieces('other words', a), [{ text: 'other words' }]);
});
test('looks stay on their words while others are typed', () => {
  const t = 'one two three', a = dress(t, undefined, 4, 7, { bold: true });
  const bold = (now: string) => respan(t, a, now)?.filter(s => s.bold).map(s => s.text);
  assert.deepEqual(bold('zero one two three'), ['two']); assert.deepEqual(bold('one two three four'), ['two']); assert.deepEqual(bold('one twofold three'), ['twofold']); assert.deepEqual(bold('one 2 three'), ['2']);
  assert.equal(bold('one three'), undefined); assert.equal(respan(t, undefined, 'x'), undefined); assert.equal(respan(t, a, ''), undefined);
  for (const now of ['one\ntwo three', 'two', 'three two one', 'o']) assert.equal((respan(t, a, now) ?? [{ text: now }]).map(s => s.text).join(''), now);
  const e = retext(M.element({ text: t, spans: a }), 'one two'); assert.deepEqual(e.spans, [{ text: 'one ' }, { text: 'two', bold: true }]);
});
test('ProPresenter words keep what stands out', () => {
  const rtf = (s: string) => readRTF(new TextEncoder().encode(`{\\rtf1\\ansi{\\fonttbl{\\f0 Arial;}{\\f1 Arial-BoldMT;}}{\\colortbl;\\red255\\green255\\blue255;\\red255\\green0\\blue0;}${s}}`));
  const a = rtf('\\f0\\fs80\\cf1 Grace \\cf2 greater\\cf1  than {\\b all} our sin');
  assert.equal(a.text, 'Grace greater than all our sin'); assert.deepEqual(a.spans, [{ text: 'Grace ' }, { text: 'greater', color: red }, { text: ' than ' }, { text: 'all', bold: true }, { text: ' our sin' }]);
  const b = rtf('\\f0\\fs80\\cf1 {\\super 16}For God\\par   so loved \\ul the world\\ulnone  '); assert.equal(b.text, '16 For God\nso loved the world'); assert.equal(b.spans![0].raise, 'up'); assert.equal(b.spans!.at(-1)!.underline, true); assert.equal(b.spans!.map(s => s.text).join(''), b.text); assert.equal(b.look!.size, 40);
  assert.equal(rtf('\\f0\\fs80\\cf1 plain words').spans, undefined); assert.equal(rtf('\\f0\\fs80 eighty\\fs82  two').spans, undefined);
});
test('words on each Next: how many there are', () => {
  const a = (unit: string) => M.textStyle({ animation: { start: 'onClick', unit } }), th = M.textStyle(), at = (unit: string, text = 'one two\n\nthree') => steps([M.element({ text, style: a(unit) })], [th]);
  assert.equal(at('line'), 2); assert.equal(at('word'), 3); assert.equal(at('all'), 1); assert.equal(at('character', 'ab c'), 3); assert.equal(at('line', ' '), 0);
  assert.equal(steps([M.element({ text: 'one two' })], [th]), 0); assert.equal(steps([M.element({ text: 'one two' })], [th, a('word')]), 2);
});
