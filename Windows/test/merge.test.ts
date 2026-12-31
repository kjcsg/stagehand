import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../src/core/model.ts';
import { alike, files, merge, swap, type Library } from '../src/core/merge.ts';
import { starterPlaylist, starterPresentations, starterShow } from '../src/core/defaults.ts';

const lib = (): Library => { const presentations = starterPresentations(), show = starterShow(); show.playlists = [starterPlaylist(presentations)]; return { show, presentations }; };
const copy = <T>(v: T): T => structuredClone(v), say = (p: M.Presentation, i: number, text: string) => { p.groups[0].slides[i].elements[0].text = text; };

test('changes in different places come together', () => {
  const base = lib(), a = copy(base), b = copy(base);
  say(a.presentations[0], 0, 'from a'); say(b.presentations[0], 1, 'from b');
  a.show.themes[0].name = 'Renamed'; b.show.themes[0].text.size = 50; b.show.folders = ['New']; a.show.folders = ['Old'];
  a.presentations.push(M.presentation({ name: 'Only a' })); b.show.playlists[0].items.push(M.header('b')); a.show.playlists[0].items.unshift(M.header('a'));
  const r = merge(base, a, b, 'A');
  assert.deepEqual(r.notes, []);
  const p = r.presentations.find(x => x.id === base.presentations[0].id)!; assert.equal(p.groups[0].slides[0].elements[0].text, 'from a'); assert.equal(p.groups[0].slides[1].elements[0].text, 'from b');
  assert.equal(r.show.themes[0].name, 'Renamed'); assert.equal(r.show.themes[0].text.size, 50); assert.deepEqual(r.show.folders, ['Old', 'New']);
  assert.ok(r.presentations.some(x => x.name === 'Only a')); const l = r.show.playlists[0].items; assert.equal(l[0].kind.header?._0, 'a'); assert.equal(l.at(-1)!.kind.header?._0, 'b'); assert.equal(l.length, base.show.playlists[0].items.length + 2);
});
test('the same words changed twice keeps both', () => {
  const base = lib(), a = copy(base), b = copy(base), n = base.presentations.length;
  say(a.presentations[0], 0, 'from a'); say(b.presentations[0], 0, 'from b');
  const r = merge(base, a, b, 'Home'); assert.equal(r.presentations.length, n + 1); assert.equal(r.notes.length, 1);
  assert.equal(r.presentations.find(x => x.id === base.presentations[0].id)!.groups[0].slides[0].elements[0].text, 'from b');
  assert.ok(r.presentations.some(x => x.name.endsWith('(from Home)') && x.groups[0].slides[0].elements[0].text === 'from a'));
  // The other computer then takes the outcome without another copy.
  const next = merge(b, b, r, 'Church'); assert.equal(next.presentations.length, n + 1); assert.deepEqual(next.notes, []);
});
test('an edit beats a deletion, and a deletion of something untouched holds', () => {
  const base = lib(), a = copy(base), b = copy(base), [x, y] = base.presentations;
  a.presentations = a.presentations.filter(p => p.id !== x.id && p.id !== y.id); a.show.playlists[0].items = a.show.playlists[0].items.filter(i => ![x.id, y.id].includes(i.kind.presentation?._0 ?? ''));
  say(b.presentations[0], 0, 'kept');
  for (const r of [merge(base, a, b, 'A'), merge(base, b, a, 'B')]) { assert.ok(r.presentations.some(p => p.id === x.id)); assert.ok(!r.presentations.some(p => p.id === y.id)); assert.ok(!r.show.playlists[0].items.some(i => i.kind.presentation?._0 === y.id)); }
});
test('outputs and the look that is on stay with the computer, and looks keep the outputs of both', () => {
  const base = lib(), a = copy(base), b = copy(base);
  a.show.screens = [{ ...a.show.screens[0], id: 'HOME' }]; b.show.lookID = b.show.looks[1].id;
  a.show.looks[0] = M.withLookFor(a.show.looks[0], 'HOME', M.screenLook({ layers: ['slide'] })); b.show.looks[0] = M.withLookFor(b.show.looks[0], 'CHURCH', M.screenLook({ layers: ['media'] }));
  const r = merge(base, a, b, 'A'); assert.deepEqual(r.show.screens, a.show.screens); assert.equal(r.show.lookID, a.show.lookID); assert.deepEqual(r.notes, []);
  assert.deepEqual(M.lookFor(r.show.looks[0], 'HOME').layers, ['slide']); assert.deepEqual(M.lookFor(r.show.looks[0], 'CHURCH').layers, ['media']);
});
test('two starter libraries that meet become one', () => {
  const a = lib(), b = lib(); say(b.presentations[0], 0, 'edited there'); a.show.themes[0].name = 'Mine';
  const ids = alike(a, b), m = swap(a, ids), start = { show: starterShow(), presentations: [] }, r = merge(start, m, b, 'A', 'theirs');
  assert.equal(r.presentations.length, a.presentations.length + 1); assert.equal(r.show.looks.length, 3); assert.equal(r.show.macros.length, a.show.macros.length); assert.equal(r.show.messages.length, 2); assert.equal(r.show.themes[0].name, 'Mine');
  // The two services name different copies of the edited song, so both stay. Nothing else is doubled.
  assert.deepEqual(r.notes.map(n => n.slice(0, 20)), ['The service “Sunday”']); assert.ok(r.presentations.every(p => new Set(p.groups.map(g => g.name + g.slides[0].elements[0]?.text)).size === p.groups.length));
});
test('nothing that is unknown is lost', () => {
  const base = lib(), a = copy(base) as any, b = copy(base) as any; a.show.future = { x: 1 }; b.presentations[0].later = [1]; b.show.themes[0].odd = true; a.show.themes[0].name = 'z';
  const r = merge(base, a, b, 'A') as any; assert.deepEqual(r.show.future, { x: 1 }); assert.deepEqual(r.presentations.find((p: any) => p.id === base.presentations[0].id).later, [1]); assert.equal(r.show.themes[0].odd, true);
});
test('in any order of syncing, three computers end the same and lose nothing', () => {
  let seed = 7; const rnd = (n: number) => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
  for (let run = 0; run < 40; run++) {
    const first = lib(); let hub = copy(first), made = new Set<string>();
    const pcs = ['A', 'B', 'C'].map(name => ({ name, lib: copy(first), base: copy(first) }));
    const sync = (p: typeof pcs[0]) => { const r = merge(p.base, p.lib, hub, p.name); p.lib = { show: { ...r.show }, presentations: r.presentations }; hub = copy(p.lib); p.base = copy(p.lib); };
    for (let n = 0; n < 25; n++) {
      const p = pcs[rnd(3)], l = (p.lib = copy(p.lib)), at = l.presentations[rnd(l.presentations.length)], text = `edit ${run}.${n}`;
      switch (rnd(5)) {
        case 0: { const s = at.groups[rnd(at.groups.length)]; if (s?.slides.length) { const e = s.slides[rnd(s.slides.length)].elements[0]; if (e) { made.delete(e.text); e.text = text; made.add(text); } } break; }
        case 1: { const q = M.presentation({ name: text, groups: [M.group({ name: 'x', slides: [M.textSlide(text)] })] }); l.presentations.push(q); made.add(text); break; }
        case 2: l.show.playlists[0].items.splice(rnd(l.show.playlists[0].items.length + 1), 0, M.header(text)); made.add(text); break;
        case 3: l.show.playlists[0].items.push(l.show.playlists[0].items.shift()!); break;
        case 4: sync(p);
      }
    }
    for (const p of [...pcs, ...pcs, ...pcs]) sync(p);
    const plain = (l: Library) => M.stableJSON({ ...l.show, screens: 0, lookID: 0, p: [...l.presentations].sort((a, b) => (a.id < b.id ? -1 : 1)).map(p => ({ ...p, modified: 0 })) } as never);
    assert.equal(plain(pcs[1].lib), plain(pcs[0].lib)); assert.equal(plain(pcs[2].lib), plain(pcs[0].lib));
    // An edit another computer wrote over after seeing it is allowed to be gone; nothing else is.
    const all = JSON.stringify(hub); for (const t of made) assert.ok(all.includes(t), `${t} is gone`);
  }
});
test('media files are found however they are written', () => {
  const f = files({ a: 'C:\\Lib\\Media\\Sub\\x.mp4', b: ['/Users/m/Media/Sub/x.mp4'], c: 'D:\\else\\y.mp4', d: '/L/Media/../../z.png' });
  assert.deepEqual([...f.keys()], ['Sub/x.mp4']); assert.equal(f.get('Sub/x.mp4')!.size, 2);
});
