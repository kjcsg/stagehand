import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../src/core/model.ts';
import { plan, type Answer } from '../src/core/planning.ts';
import { importText, isSheet } from '../src/core/import.ts';
import { parseLyrics } from '../src/core/lyrics.ts';

const item = (id: string, sequence: number, title: string, item_type: string, rel: Record<string, string> = {}, more = {}) => ({ type: 'Item', id, attributes: { title, item_type, sequence, ...more }, relationships: Object.fromEntries(Object.entries(rel).map(([k, v]) => [k, { data: { id: v } }])) });
const answer = (): Answer => ({
  data: [item('3', 3, 'Morning', 'song', { song: 's2', arrangement: 'a2', key: 'k2' }), item('1', 1, 'Worship', 'header'), item('2', 2, 'Amazing Grace', 'song', { song: 's1', arrangement: 'a1' }), item('4', 4, 'Sermon', 'item'), item('5', 5, 'Unknown Song', 'song')],
  included: [{ type: 'Song', id: 's1', attributes: { title: 'Amazing Grace (New Key)' } }, { type: 'Arrangement', id: 'a1', attributes: { name: 'Default', sequence: ['Verse 1', 'Chorus', 'Verse 1', 'Tag'] } },
    { type: 'Song', id: 's2', attributes: { title: 'Morning', author: 'Test Writer', ccli_number: 1234567, copyright: '© 1999 Test House' } }, { type: 'Key', id: 'k2', attributes: { name: 'A' } },
    { type: 'Arrangement', id: 'a2', attributes: { name: 'Sunday', sequence: ['Verse 1', 'Chorus'], chord_chart_key: 'G', lyrics: 'Verse 1\nMorning light across the field\n\nChorus\nSing it out', chord_chart: 'Verse 1\n[G]Morning light across the [C]field\n\nChorus\n[D]Sing it out' } }],
});
const grace = () => { const p = M.presentation({ name: 'Amazing Grace', kind: 'song', groups: parseLyrics('Verse 1\nAmazing grace how sweet\n\nChorus\nPraise God') }); return { ...p, arrangements: [{ id: 'mine', name: 'Default', groupIDs: [p.groups[1].id] }], arrangementID: 'mine' }; };

test('a plan becomes a service', () => {
  const g = grace(), sermon = M.presentation({ name: 'Sermon', kind: 'message' }), r = plan(answer(), { id: '9', name: 'Sunday' }, [g, sermon]);
  assert.deepEqual(r.service.items.map(i => Object.keys(i.kind)[0]), ['header', 'presentation', 'presentation', 'presentation', 'placeholder']);
  const a = r.songs.find(p => p.id === g.id)!;
  assert.equal(a.arrangementID, 'mine', 'its own arrangement stays chosen'); assert.equal(a.arrangements[0].groupIDs.length, 1, 'and as it was');
  const n = a.arrangements.find(x => x.id === r.service.items[1].arrangementID)!; assert.equal(n.name, 'Default (1)'); assert.equal(n.groupIDs.length, 3);
  const m = r.songs.find(p => p.name === 'Morning')!; assert.equal(m.playKey, 'A'); assert.equal(m.key, 'G'); assert.equal(m.ccli.songNumber, '1234567'); assert.equal(m.ccli.publisher, 'Test House'); assert.match(m.groups[0].slides[0].chords!, /^\[G\]Morning/);
  assert.equal(r.service.items[3].kind.presentation!._0, sermon.id);
  assert.ok(r.notes.some(x => x.includes('Unknown Song')) && r.notes.some(x => x.includes('no Tag')));
});
test('the same plan again keeps what was added here', () => {
  const g = grace(), first = plan(answer(), { id: '9', name: 'Sunday' }, [g]), lib = [g, ...first.songs.filter(p => p.id !== g.id)].map(p => first.songs.find(x => x.id === p.id) ?? p);
  const extra = M.presentation({ name: 'My pick' }), mine = M.header('Offering'), old = { ...first.service, name: 'Renamed', items: [...first.service.items.slice(0, 2), mine, ...first.service.items.slice(2, 4), { ...first.service.items[4], kind: { presentation: { _0: extra.id } } }] };
  const next = answer(); next.data = next.data!.filter(x => x.id !== '3');
  const r = plan(next, { id: '9', name: 'Sunday' }, [...lib, extra], old);
  assert.equal(r.service.id, old.id); assert.equal(r.service.name, 'Renamed'); assert.equal(r.songs.length, 0, 'nothing new to change');
  assert.deepEqual(r.service.items.map(i => i.id), [old.items[0].id, old.items[1].id, mine.id, old.items[4].id, old.items[5].id]);
  assert.equal(r.service.items[4].kind.presentation!._0, extra.id);
});
test('a copied song sheet is recognized', () => {
  const t = 'Amazing Grace\n\nVerse 1\nAmazing grace how sweet the sound\n\nCCLI Song # 22025\nJohn Newton\n© Words: Public Domain\nFor use solely with the SongSelect Terms of Use.\nCCLI License # 1\n';
  assert.ok(isSheet(t)); assert.ok(!isSheet('Verse 1\nAmazing grace'));
  const p = importText(t, ''); assert.equal(p.name, 'Amazing Grace'); assert.equal(p.ccli.songNumber, '22025'); assert.equal(p.ccli.author, 'John Newton'); assert.equal(p.groups.length, 1);
});
