import assert from 'node:assert/strict';
import test from 'node:test';
import * as M from '../src/core/model.ts';
import { Live } from '../src/core/live.ts';
import { starterShow } from '../src/core/defaults.ts';
import { moved, pasted, taken } from '../src/core/slides.ts';

const make = (name: string, ...groups: string[][]) => { const p = M.presentation({ id: name, name, groups: groups.map((l, i) => M.group({ name: `${name} ${i}`, slides: l.map(id => ({ ...M.textSlide(id), id })) })) }); return p; };
const ids = (p?: M.Presentation) => p!.groups.map(g => g.slides.map(s => s.id).join('')).join('|'), refs = (pid: string, l: string) => [...l].map(id => ({ pid, id }));
const A = make('A', ['a', 'b'], ['c', 'd']), B = make('B', ['x', 'y']), all = [A, B];
test('moving in a presentation and between them', () => {
  const one = (r: ReturnType<typeof moved>) => r.changed.map(ids);
  assert.deepEqual(one(moved(all, refs('A', 'a'), { pid: 'A', id: 'c', after: true })), ['b|cad']); assert.deepEqual(one(moved(all, refs('A', 'a'), { pid: 'A', id: 'a' })), []);
  const r = moved(all, refs('A', 'db'), { pid: 'B', id: 'y' }); assert.deepEqual(one(r), ['xbdy', 'a|c']); assert.deepEqual(r.moves, [{ from: 'A', id: 'b', to: 'B', as: 'b' }, { from: 'A', id: 'd', to: 'B', as: 'd' }]);
  assert.deepEqual(one(moved(all, refs('A', 'bc'), { pid: 'A', id: 'c' })), ['abc|d']); assert.deepEqual(one(moved(all, refs('A', 'ab'), { pid: 'A', id: 'a' })), ['|abcd']); assert.deepEqual(one(moved(all, refs('B', 'x'), { pid: 'A' })), ['ab|cdx', 'y']);
  assert.deepEqual(one(moved([make('A'), B], refs('B', 'x'), { pid: 'A' })), ['x', 'y']); assert.equal(ids(A), 'ab|cd');
});
test('a copy of a presentation has the same slide ids, and a slide that lands beside its twin gets its own', () => {
  const C = { ...structuredClone(A), id: 'C' }, r = moved([A, C], refs('C', 'a'), { pid: 'A', id: 'b', after: true }), l = r.changed[0].groups[0].slides.map(s => s.id);
  assert.equal(new Set(l).size, 3); assert.equal(r.moves[0].as, l[2]); assert.equal(taken([A, C], refs('C', 'a')).length, 1);
  const q = pasted(B, taken(all, refs('A', 'ab')).map(x => x.slide), { pid: 'B', id: 'x', after: true }); assert.deepEqual(q.p.groups[0].slides.map(s => M.plainText(s)), ['x', 'a', 'b', 'y']); assert.equal(q.ids.includes('a'), false);
});
test('the live slide stays on when it, or those before it, move to another presentation', () => {
  const show = starterShow(); show.playlists = [{ id: 'P', name: 'S', items: [M.itemFor('A'), M.itemFor('B')] } as M.Playlist];
  const run = (what: string) => {
    const lib = { show, presentations: all, setLook: () => {}, setArrangement: () => {} }, live = new Live(lib); live.perform({ triggerPlaylistItem: { playlist: 'P', item: 0, slide: 1 } });
    const r = moved(all, refs('A', what), { pid: 'B', id: 'x' }); r.changed.forEach((p, i) => { const old = lib.presentations.find(x => x.id === p.id)!; lib.presentations = lib.presentations.map(x => (x.id === p.id ? p : x)); live.presentationChanged(old, p); if (!i) live.slidesMoved(r.moves); });
    return live.state.slide;
  };
  assert.deepEqual(run('b'), { presentationID: 'B', index: 0, playlistID: 'P', itemIndex: 1 }); assert.deepEqual(run('a'), { presentationID: 'A', index: 0, playlistID: 'P', itemIndex: 0 });
});
test('media that is used but not listed is found once', async () => {
  const { unlisted } = await import('../src/core/files.ts'), m = (path: string) => ({ id: path, kind: 'image', path }) as never;
  assert.deepEqual(unlisted([m('C:/L/Media/41 1.png')], ['C:\\L\\Media\\41 1.png', 'C:\\L\\Media\\41 6.png'], [m('C:/L/Media/41 6.png'), m('D:/x/b.png'), m('D:/x/b.png')]), ['C:\\L\\Media\\41 6.png', 'D:/x/b.png']);
});
