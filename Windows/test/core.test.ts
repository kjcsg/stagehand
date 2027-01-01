import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as M from '../src/core/model.ts';
import { applyLyrics, lyricsText, parseLyrics } from '../src/core/lyrics.ts';
import { starterPlaylist, starterPresentations, starterShow } from '../src/core/defaults.ts';
import { Live, formatTime, messageFields, nextService, renderMessage, readLength, timerColor, timerValue, fillWords } from '../src/core/live.ts';
import { screenView } from '../src/core/view.ts';
import { importFile } from '../src/core/import.ts';
import { readRTF } from '../src/core/rtf.ts';
import { attachChords, moveChords, nashville, transpose, guessKey } from '../src/core/chords.ts';
import { slideForKey } from '../src/core/keys.ts';
import { mediaIn, unused } from '../src/core/files.ts';
import { newer } from '../src/core/version.ts';
import { reworded } from '../src/core/lyrics.ts';
import { walls } from '../src/core/wall.ts';
import { Bible } from '../src/core/bible.ts';

const bytes = (s: string) => new TextEncoder().encode(s);

function setup() {
  const presentations = starterPresentations(), show = starterShow();
  show.playlists = [starterPlaylist(presentations)];
  let now = 1_800_000_000_000;
  const lib = {
    show, presentations,
    setLook(id: string) { lib.show = { ...lib.show, lookID: id }; },
    setArrangement(pid: string, aid: string) { lib.presentations = lib.presentations.map(p => (p.id === pid ? { ...p, arrangementID: aid } : p)); },
  };
  const live = new Live(lib, () => now), by = (n: string) => lib.presentations.find(p => p.name === n)!;
  const on = (n: string, layer: string) => screenView(lib, live.state, lib.show.screens.find(s => s.name === n)!.id)!.layers.find(l => l.id === layer)!;
  return { lib, live, by, on, advance: (s: number) => { now += s * 1000; }, now: () => now, view: (n: string) => screenView(lib, live.state, lib.show.screens.find(s => s.name === n)!.id)! };
}

test('lyrics become groups and slides', () => {
  const g = parseLyrics('Verse 1\nline a\nline b\n\nline c\n\n[Chorus]\nsing\n\nVerse 2:\nmore\n\nChorus\nsing');
  assert.deepEqual(g.map(x => [x.name, x.slides.length]), [['Verse 1', 2], ['Chorus', 1], ['Verse 2', 1]]);
  assert.equal(parseLyrics('a\nb\nc\nd\ne', 2)[0].slides.length, 3);
});

test('editing lyrics as text keeps the slides that did not change', () => {
  const p = starterPresentations()[0];
  p.groups[0].slides[0].notes = 'soft'; p.groups[0].slides[1].notes = 'build'; p.groups[0].slides[1].chords = '[G]x';
  const q = applyLyrics(p, lyricsText(p).replace('I once was lost', 'I once was very lost'));
  assert.equal(q.groups[0].slides[0], p.groups[0].slides[0]);
  assert.equal(q.groups[0].slides[1].id, p.groups[0].slides[1].id);
  assert.equal(q.groups[0].slides[1].notes, 'build');
  assert.equal(q.groups[0].slides[1].chords, undefined);
  assert.match(M.plainText(q.groups[0].slides[1]), /very lost/);
  assert.deepEqual(q.groups.map(g => g.id), p.groups.map(g => g.id));
  assert.equal(applyLyrics(p, lyricsText(p)).groups.flatMap(g => g.slides).every((s, i) => s === p.groups.flatMap(g => g.slides)[i]), true);
});

test('editing as text keeps a slide that has no words', () => {
  const p = starterPresentations()[0], blank = M.slide({ label: 'Blank' });
  p.groups[0].slides.push(blank);
  assert.ok(applyLyrics(p, lyricsText(p)).groups[0].slides.some(s => s.id === blank.id));
});

test('unknown keys from the Mac app survive', () => {
  const p = M.presentation({ name: 'x', timeline: [{ slideID: 'A', time: 1 }], groups: [{ name: 'Verse', future: 1, slides: [{ elements: [{ text: 'hi', later: true }] }] }] }) as any;
  assert.equal(p.timeline.length, 1); assert.equal(p.groups[0].future, 1); assert.equal(p.groups[0].slides[0].elements[0].later, true);
  assert.equal((M.show({ control: { oscPort: 5 }, canvases: [1] }) as any).control.oscPort, 5);
});

test('looks are read from the flat list Swift writes', () => {
  const s = M.show({ looks: [{ name: 'L', screens: ['A', { layers: ['slide'] }, 'B', {}] }] });
  assert.deepEqual(M.lookFor(s.looks[0], 'A').layers, ['slide']);
  assert.equal(M.lookFor(s.looks[0], 'B').layers.length, 5);
  assert.equal(M.lookFor(s.looks[0], 'C').layers.length, 5);
});

test('dates have no fractions, ids are capitals', () => {
  assert.match(M.isoDate(), /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/); assert.match(M.uuid(), /^[0-9A-F-]{36}$/);
});

test('next walks slides, then the next item past headers and announcements', () => {
  const { live, lib, by } = setup(), pl = lib.show.playlists[0];
  live.perform({ triggerPlaylistItem: { playlist: pl.id, item: 3, slide: 0 } });
  assert.equal(live.state.slide!.presentationID, by('Holy, Holy, Holy').id);
  for (let i = 0; i < 6; i++) live.perform({ next: {} });
  assert.equal(live.state.slide!.presentationID, by('Amazing Grace').id);
  assert.equal(live.state.slide!.index, 0);
  live.perform({ previous: {} });
  assert.equal(live.state.slide!.presentationID, by('Holy, Holy, Holy').id);
  assert.equal(live.state.slide!.index, 5);
  live.perform({ nextItem: {} }); live.perform({ nextItem: {} });
  assert.equal(live.state.slide!.presentationID, by('Sermon').id);
});

test('next skips slides that are off, and starts the focused song when nothing is live', () => {
  const { live, by } = setup(), p = by('Amazing Grace');
  p.groups[0].slides[0].enabled = false; p.groups[0].slides[1].enabled = false;
  live.setFocus({ presentationID: p.id, index: 0 });
  live.perform({ next: {} });
  assert.equal(live.state.slide!.index, 2);
});

test('the live slide follows edits', () => {
  const { live, by } = setup(), p = by('Amazing Grace');
  live.trigger({ presentationID: p.id, index: 3 });
  const id = M.ordered(p)[3].slide.id;
  live.presentationChanged(p, { ...p, groups: [p.groups[3], ...p.groups.slice(0, 3)] });
  assert.equal(live.state.slide!.index, 5);
  const gone = { ...p, groups: p.groups.map(g => ({ ...g, slides: g.slides.filter(s => s.id !== id) })) };
  live.trigger({ presentationID: p.id, index: 3 });
  live.presentationChanged(p, gone);
  assert.equal(live.state.slide!.index, 3);
});

test('the live item follows a reorder', () => {
  const { live, lib } = setup(), pl = lib.show.playlists[0];
  live.perform({ triggerPlaylistItem: { playlist: pl.id, item: 4, slide: 0 } });
  live.playlistsChanged([pl], [{ ...pl, items: [pl.items[4], ...pl.items.filter((_, i) => i !== 4)] }]);
  assert.equal(live.state.slide!.itemIndex, 0);
});

test('screens show what their look says', () => {
  const { live, by, view, on, lib } = setup();
  live.trigger({ presentationID: by('Amazing Grace').id, index: 0 });
  assert.equal(on('Front Screens', 'slide').slide!.theme.name, 'Worship Lyrics');
  assert.equal(on('Stream', 'slide').slide!.theme.name, 'Lower Third');
  assert.match(M.plainText(view('Stage').stage!.current!.slide), /^Amazing grace/);
  assert.match(M.plainText(view('Stage').stage!.next!.slide), /^I once was lost/);
  live.playMedia({ id: 'm', path: '/x.mp4', kind: 'video', loop: true, muted: false });
  assert.ok(on('Front Screens', 'media').media); assert.equal(on('Stream', 'media')?.media, undefined);
  assert.equal(on('Front Screens', 'slide').slide!.themeBackground, false);
  live.perform({ setLook: { _0: lib.show.looks.find(l => l.name === 'Pre-service')!.id } });
  assert.equal(on('Stream', 'slide')?.slide, undefined);
});

test('announcements sit on their own layer and leave when a song starts', () => {
  const { live, by, on } = setup();
  live.trigger({ presentationID: by('Welcome').id, index: 0 });
  assert.ok(on('Front Screens', 'announcements').announcement); assert.equal(live.state.slide, undefined);
  live.trigger({ presentationID: by('Doxology').id, index: 0 });
  assert.equal(live.state.announcement, undefined);
  live.perform({ clearAll: {} });
  assert.equal(live.state.slide, undefined);
});

test('clear all stops a macro that is still waiting', async () => {
  const { live, by } = setup();
  const run = live.run([{ wait: { _0: 0.05 } }, { triggerSlide: { presentation: by('Doxology').id, index: 0 } }]);
  live.perform({ clearAll: {} });
  await run;
  assert.equal(live.state.slide, undefined);
});

test('a cue this version cannot do is skipped and logged', () => {
  const { live } = setup();
  live.perform({ spanCanvas: { canvas: M.uuid(), on: true } });
  assert.match(live.state.activity.at(-1)!, /isn't in this version yet/);
});

test('timers count, stop, reset and run their cues', () => {
  const { live, lib, advance, now } = setup(), t = lib.show.timers[0];
  t.cues = [{ at: 60, actions: [{ stageMessage: { _0: 'one minute' } }] }];
  live.perform({ startTimer: { _0: t.id } });
  advance(30); live.tick();
  assert.equal(timerValue(t, live.state.timers[t.id], now()), 270);
  advance(211); live.tick();
  assert.equal(live.state.stageMessage, 'one minute');
  live.perform({ stopTimer: { _0: t.id } }); advance(100);
  assert.equal(formatTime(timerValue(t, live.state.timers[t.id], now())), '0:59');
  live.perform({ resetTimer: { _0: t.id } });
  assert.equal(timerValue(t, live.state.timers[t.id], now()), 300);
  assert.equal(formatTime(-75), '-1:15'); assert.equal(formatTime(3725), '1:02:05');
});

test('the next service is found, with twenty minutes of grace', () => {
  const sunday = new Date(2027, 0, 3, 10, 40).getTime(), times = [{ id: 'a', weekday: 1, hour: 10, minute: 30 }, { id: 'b', weekday: 1, hour: 8, minute: 30 }];
  assert.equal(nextService(sunday, times), new Date(2027, 0, 3, 10, 30).getTime());
  assert.equal(nextService(sunday + 3_600_000, times), new Date(2027, 0, 10, 8, 30).getTime());
});

test('messages and live words fill in', () => {
  assert.deepEqual(messageFields('{Message=Owner of a } {time}'), [{ name: 'Message', start: 'Owner of a ' }]);
  assert.equal(renderMessage('Parent of {Child}, {time}', { Child: 'Sam' }), 'Parent of Sam, {time}');
  assert.equal(fillWords('{time} {timer:Walk in} {Name}', new Date(2027, 0, 3, 13, 5).getTime(), n => `<${n}>`), '1:05 <Walk in> {Name}');
});

test('RTF text, accents, symbols and look', () => {
  const r = readRTF(bytes("{\\rtf1\\ansi\\uc1{\\fonttbl{\\f0\\fswiss Helvetica-Bold;}}{\\colortbl;\\red255\\green0\\blue0;}\\f0\\b\\fs120\\cf1\\qc Caf\\'e9 \\u8217?s\\par two\\line three\\~x{\\*\\hidden no}}"));
  assert.equal(r.text, 'Café ’s\ntwo\nthree x');
  assert.equal(r.look!.size, 60); assert.equal(r.look!.color!.r, 1); assert.equal(r.look!.align, 'center'); assert.equal(r.look!.bold, true);
  assert.equal(readRTF(bytes('{\\rtf1 {\\super 1}James}')).text, '1 James');
});

// A small ProPresenter 7 file, built from the field numbers the importer documents.
const cat = (...a: (Uint8Array | number[])[]) => Uint8Array.from(a.flatMap(x => [...x]));
const vi = (n: number): number[] => (n < 128 ? [n] : [(n & 127) | 128, ...vi(n >>> 7)]);
const f = (n: number, v: Uint8Array | string | number) => typeof v === 'number' ? cat(vi(n << 3), vi(v)) : (b => cat(vi((n << 3) | 2), vi(b.length), b))(typeof v === 'string' ? bytes(v) : v);
const id = (s: string) => f(1, s);

test('ProPresenter 7 songs come in with groups, arrangement, chords and CCLI', () => {
  const cue = (key: string, words: string, chord?: string) => {
    const text = cat(chord ? f(3, f(13, cat(f(1, f(1, 4)), f(7, chord)))) : [], f(5, `{\\rtf1 ${words}}`));
    const base = f(1, f(1, f(13, text)));
    return f(13, cat(f(1, id(key)), f(12, 1), f(10, cat(f(9, 11), f(23, f(2, f(1, base)))))));
  };
  const grp = (key: string, name: string, ...cues: string[]) => f(12, cat(f(1, cat(f(1, id(key)), f(2, name))), ...cues.map(c => f(2, id(c)))));
  const file = cat(f(2, id('P')), f(3, 'Old name'), cue('C1', 'Our words', 'G'), cue('C2', 'Sing it'), grp('G1', 'Verse 1', 'C1'), grp('G2', 'Chorus', 'C2'),
    f(11, cat(f(1, id('A1')), f(2, 'Full'), f(3, id('G1')), f(3, id('G2')), f(3, id('G1')))), f(10, id('A1')), f(14, cat(f(1, 'Writer'), f(6, 12345))));
  const p = importFile('My Song [feat.pro', file);
  assert.equal(p.name, 'My Song'); assert.equal(p.kind, 'song'); assert.equal(p.ccli.songNumber, '12345');
  assert.deepEqual(M.ordered(p).map(x => M.plainText(x.slide)), ['Our words', 'Sing it', 'Our words']);
  assert.equal(p.groups[0].slides[0].chords, 'Our [G]words');
  assert.throws(() => importFile('x.pro', bytes('not a presentation')));
});

test('ProPresenter 6 files', () => {
  const xml = `<RVPresentationDocument CCLISongNumber="7" CCLIAuthor="A &amp; B" selectedArrangementID="S"><array rvXMLIvarName="groups"><RVSlideGrouping name="Verse 1" uuid="G" color="1 0 0 1"><array><RVDisplaySlide label="" enabled="1" notes="n"><array rvXMLIvarName="displayElements"><RVTextElement><NSString rvXMLIvarName="RTFData">${btoa('{\\rtf1 Hello\\par there}')}</NSString></RVTextElement></array></RVDisplaySlide></array></RVSlideGrouping></array><array rvXMLIvarName="arrangements"><RVSongArrangement name="Twice" uuid="S"><array rvXMLIvarName="groupIDs"><NSString>G</NSString><NSString>G</NSString></array></RVSongArrangement></array></RVPresentationDocument>`;
  const p = importFile('Song.pro6', bytes(xml));
  assert.equal(p.ccli.author, 'A & B'); assert.equal(M.ordered(p).length, 2); assert.equal(M.plainText(p.groups[0].slides[0]), 'Hello\nthere');
});

test('SongSelect text, ChordPro and OpenLyrics', () => {
  const s = importFile('x.txt', bytes('My Title\n\nVerse 1\na\nb\n\nChorus\nc\n\nCCLI Song # 123\nSome Writer\n© 1999 Some House\nFor use solely\n'));
  assert.deepEqual([s.name, s.ccli.songNumber, s.ccli.author, s.ccli.copyrightYear, s.ccli.publisher, s.groups.length], ['My Title', '123', 'Some Writer', '1999', 'Some House', 2]);
  const c = importFile('x.cho', bytes('{title: Tune}\n{key: G}\n{sov}\nAll the [G]trees do [D]sing\n{eov}\n{soc: Chorus}\n[C]Praise\n{eoc}'));
  assert.equal(c.name, 'Tune'); assert.equal(c.key, 'G'); assert.equal(c.groups[0].slides[0].chords, 'All the [G]trees do [D]sing'); assert.deepEqual(c.groups.map(g => g.name), ['Verse 1', 'Chorus']);
  const o = importFile('x.xml', bytes('<?xml version="1.0"?><song xmlns="http://openlyrics.info/namespace/2009/song"><properties><titles><title>T</title></titles><verseOrder>v1 c v1</verseOrder></properties><lyrics><verse name="v1"><lines>one<br/>two</lines></verse><verse name="c"><lines>ref</lines></verse></lyrics></song>'));
  assert.deepEqual(M.ordered(o).map(x => M.plainText(x.slide)), ['one\ntwo', 'ref', 'one\ntwo']);
});

test('chords move key and show as numbers', () => {
  assert.equal(transpose('Gm7/Bb', 'Bb', 'C'), 'Am7/C'); assert.equal(transpose('N.C.', 'C', 'D'), 'N.C.'); assert.equal(transpose('C', 'C', 'Eb'), 'Eb');
  assert.equal(nashville('Gm7', 'Bb'), '6m7'); assert.equal(guessKey(['[C]a [G]b [D]c [G]d [Em]e']), 'G');
  assert.ok(attachChords('[D]nothing alike', starterPresentations()[0]).groups.every(g => g.slides.every(s => !s.chords)));
});

test('Bible references', () => {
  const b = new Bible(JSON.parse(fs.readFileSync(new URL('../../Resources/Bibles/KJV.json', import.meta.url), 'utf8')));
  const ref = (s: string) => b.passages(s).map(p => p.reference);
  assert.deepEqual(ref('John 3:16'), ['John 3:16']); assert.deepEqual(ref('1 cor 13:4–7'), ['1 Corinthians 13:4–7']); assert.deepEqual(ref('ps 23'), ['Psalm 23']);
  assert.deepEqual(ref('Matthew 11:25; 28-30; 12:1'), ['Matthew 11:25', 'Matthew 11:28–30', 'Matthew 12:1']);
  assert.deepEqual(ref('Jude 3'), ['Jude 1:3']); assert.deepEqual(ref('Gen 1:31-2:2'), ['Genesis 1:31–2:2']); assert.deepEqual(ref('Phil 4:13'), ['Philippians 4:13']);
  assert.throws(() => b.passages('Hezekiah 1:1')); assert.throws(() => b.passages('John 99')); assert.throws(() => b.passages('John 3:18-16'));
  const p = b.presentation(b.passages('Psalm 119:1-16'));
  assert.ok(p.groups[0].slides.length > 3); assert.ok(p.groups[0].slides.every(s => M.plainText(s).length < 270));
});

test('one slide sends different things to different screens', () => {
  const { live, by, on, lib } = setup(), front = lib.show.screens.find(s => s.name === 'Front Screens')!, media = (path: string): M.MediaRef => ({ id: path, path, kind: 'image', loop: false, muted: false });
  lib.show.layers = [{ id: 'LED', name: 'LED wall' }, ...M.layersOf(lib.show), { id: 'BUG', name: 'Bug', keeps: true }];
  lib.show.looks = lib.show.looks.map(l => M.withLookFor(l, front.id, { ...M.lookFor(l, front.id), layers: ['LED', 'media', 'slide', 'BUG'] }));
  const p = M.presentation({ name: 'Split', kind: 'other', groups: [{ name: 'A', slides: [
    { ...M.textSlide('Main words'), layerMedia: { LED: media('/led.png') }, elements: [M.element({ text: 'Main words' }), M.element({ text: 'Corner', layerID: 'BUG' }), M.element({ text: 'Stream only', screenIDs: ['other'] })] },
    M.textSlide('Second')] }] });
  lib.presentations.push(p);
  live.trigger({ presentationID: p.id, index: 0 });
  assert.equal(on('Front Screens', 'LED').media!.ref.path, '/led.png');
  assert.equal(M.plainText(on('Front Screens', 'slide').slide!.slide), 'Main words');
  assert.equal(on('Front Screens', 'BUG').extra!.slide.elements[0].text, 'Corner');
  assert.equal(on('Stream', 'LED'), undefined);
  live.perform({ next: {} });
  // Media stays, and so do words on a layer that keeps them.
  assert.ok(on('Front Screens', 'LED').media); assert.ok(on('Front Screens', 'BUG').extra);
  live.perform({ clear: { _0: 'BUG' } });
  assert.equal(on('Front Screens', 'BUG').extra, undefined); assert.ok(on('Front Screens', 'LED').media);
  live.perform({ clearAll: {} });
  assert.equal(on('Front Screens', 'LED').media, undefined);
  assert.equal(M.presentation(JSON.parse(M.stableJSON(p))).groups[0].slides[0].layerMedia!.LED.path, '/led.png');
});

test('changing the live slide puts its new layers up, and other boxes keep their words', () => {
  const { live, on, lib } = setup(), p = M.presentation({ name: 'E', kind: 'other', groups: [{ name: 'A', slides: [M.textSlide('One')] }] });
  lib.presentations.push(p); live.trigger({ presentationID: p.id, index: 0 });
  p.groups[0].slides[0].elements.push(M.element({ text: 'Note', layerID: 'messages' })); live.edited(p.id);
  assert.equal(on('Front Screens', 'messages').extra!.slide.elements[0].text, 'Note');
  assert.deepEqual(reworded(p.groups[0].slides[0], 'Two').elements.map(e => e.text), ['Two', 'Note']);
});

test('a video runs its markers once each time round', () => {
  const { live, advance, lib } = setup(), prop = lib.show.props[0];
  live.playMedia({ id: 'v', path: '/v.mp4', kind: 'video', loop: true, muted: true, duration: 10, markers: [{ id: 'k', at: 4, name: '', color: M.WHITE, actions: [{ toggleProp: { _0: prop.id } }] }] });
  live.tick(); advance(3); live.tick(); assert.equal(live.state.props.length, 0);
  advance(2); live.tick(); live.tick(); assert.equal(live.state.props.length, 1);
  advance(6); live.tick(); advance(4); live.tick(); assert.equal(live.state.props.length, 0);
});

test('chords stay on their words when the words around them change', () => {
  assert.equal(moveChords('[G]Morning light on [D]quiet water', 'Evening light on quiet water'), '[G]Evening light on [D]quiet water');
  assert.equal(moveChords('One [C]two', 'One two three'), 'One [C]two three');
  assert.equal(moveChords('One [C]two', ''), undefined);
});

test('displays share a window when it would cover nothing else', () => {
  const d = (id: number, x: number, y = 0, width = 1920, height = 1080, scale = 1) => ({ id, x, y, width, height, scale }), ids = (l: { id: number }[][]) => l.map(s => s.map(x => x.id).sort().join('')).sort();
  assert.deepEqual(ids(walls([d(1, 1920), d(2, 3840), d(3, 5760)])), ['123']);
  // The operator's own display sits between 1 and 2.
  assert.deepEqual(ids(walls([d(1, -1920), d(2, 1920), d(3, 3840)])), ['1', '23']);
  assert.deepEqual(ids(walls([d(1, 0), d(2, 1920), d(3, 0, 1080)], [[1, 3]])), ['13', '2']);
  assert.deepEqual(ids(walls([d(1, 0), d(2, 1920, 0, 1920, 1080, 1.5)])), ['1', '2']);
});

test('a section key goes to its section, then to the next with the same key', () => {
  const g = (name: string, n = 1) => ({ name, slides: Array.from({ length: n }, () => M.textSlide('x')) }), p = M.presentation({ name: 'K', kind: 'song', groups: [g('Verse 1', 2), g('Chorus'), g('Verse 2'), g('Chorus')] });
  const kinds = [{ name: 'verse 1', color: M.WHITE, key: 'A' }, { name: 'Chorus', color: M.WHITE, key: 'C' }], go = (k: string, live?: number) => slideForKey(M.ordered(p), kinds, k, live);
  assert.equal(go('a'), 0); assert.equal(go('c'), 2); assert.equal(go('c', 2), 4); assert.equal(go('c', 4), 2); assert.equal(go('z'), undefined);
});
test('the copyright line goes on the first slide with words', () => {
  const { live, on, lib } = setup(), p = M.presentation({ name: 'Hymn', kind: 'song', ccli: { author: 'A. Writer', songNumber: '12' }, groups: [{ name: 'V', slides: [M.textSlide(''), M.textSlide('One'), M.textSlide('Two')] }] });
  lib.presentations.push(p); lib.show.copyright = { on: true, where: 'first', license: '99', size: 24 };
  const line = (index: number) => { live.trigger({ presentationID: p.id, index }); return on('Front Screens', 'slide').slide!.slide.elements.find(e => e.id === 'copyright')?.text; };
  assert.equal(line(0), undefined); assert.match(line(1)!, /Hymn by A\. Writer .* CCLI Song #12 .* CCLI License #99/); assert.equal(line(2), undefined);
  lib.show.copyright = { ...lib.show.copyright, where: 'start', seconds: 6 };
  assert.match(line(0)!, /CCLI License #99/); assert.equal(on('Front Screens', 'slide').slide!.fades, 6); assert.equal(line(1), undefined); assert.equal(on('Front Screens', 'slide').slide!.fades, undefined);
});
test('media fits an output the way the output says, and a look can say otherwise', () => {
  const { live, on, lib } = setup(), screen = lib.show.screens.find(s => s.name === 'Front Screens')!, look = lib.show.looks.find(l => l.id === lib.show.lookID) ?? lib.show.looks[0];
  live.perform({ playMedia: { _0: { id: 'm', path: 'a.png', kind: 'image', adjust: { scaling: 'fill' } } as M.MediaRef } });
  const now = () => on('Front Screens', 'media').media!.ref.adjust?.scaling; assert.equal(now(), 'fill');
  screen.mediaFit = 'fit'; assert.equal(now(), 'fit'); assert.equal(on('Front Screens', 'media').media!.ref, on('Front Screens', 'media').media!.ref, 'the same each time, so that a video goes on');
  const say = (mediaFit: M.MediaFit | 'own') => { lib.show = { ...lib.show, looks: lib.show.looks.map(l => (l.id === look.id ? M.withLookFor(l, screen.id, { ...M.lookFor(l, screen.id), mediaFit }) : l)) }; };
  say('stretch'); assert.equal(now(), 'stretch'); say('own'); assert.equal(now(), 'fill');
});
test('versions, and media nothing uses', () => {
  assert.ok(newer('v0.10.0', '0.9.9')); assert.ok(newer('1.0.0', '1.0.0-beta.2')); assert.ok(newer('1.0.0-beta.10', '1.0.0-beta.2')); assert.ok(!newer('0.3.0', '0.3.0'));
  const data = { a: [{ media: { path: 'D:\\Lib\\Media\\Sky.PNG', kind: 'image' } }], logoPath: '/x/logo.png' };
  assert.equal(mediaIn(data).length, 1); assert.deepEqual(unused(['sky.png', 'logo.png', 'old/spare.mp4'], data), ['old/spare.mp4']);
});

test('bibles from services: free downloads, ESV text and API.Bible pieces', async () => {
  const { helloAO, bracketed, apiBible, Bible } = await import('../src/core/bible.ts');
  const verse = (number: number, ...content: unknown[]) => ({ type: 'verse', number, content });
  const b = new Bible(helloAO({ translation: { id: 'T', shortName: 'TST', language: 'eng', englishName: 'Test' }, books: [
    { id: 'JHN', name: 'John', chapters: [{ chapter: { number: 1, content: [{ type: 'heading', content: ['x'] }, verse(1, 'In the', { text: 'beginning', poem: 1 }, { noteId: 0 }, ', yes.'), { type: 'line_break' }, verse(3, 'Third.')] } }] },
    { id: 'TOB', name: 'Tobit', chapters: [] }] }));
  assert.equal(b.data.books.length, 66);
  assert.deepEqual(b.passages('Jn 1:1-3')[0].verses.map(v => [v.verse, v.text]), [[1, 'In the beginning, yes.'], [3, 'Third.']]);
  assert.throws(() => b.passages('John 1:2'), /doesn't have that passage/);
  const s = { book: 42, chapter: 3, from: 16, to: 17 };
  assert.deepEqual(bracketed('  [16] For “God\n\n  so [17] loved.\n', s).map(v => [v.verse, v.text]), [[16, 'For “God so'], [17, 'loved.']]);
  assert.deepEqual(bracketed('[3:36] a [4:1] b', { ...s, from: 36, to: undefined }).map(v => v.chapter), [3, 4]);
  const text = (t: string, id?: string) => ({ type: 'text', text: t, attrs: id ? { verseId: id } : {} }), num = (n: number) => ({ name: 'verse', type: 'tag', attrs: { number: String(n), style: 'v' }, items: [text(String(n))] });
  const got = apiBible([{ name: 'para', type: 'tag', attrs: { style: 's1' }, items: [text('Heading')] }, { name: 'para', type: 'tag', attrs: { style: 'q1' }, items: [num(16), text('For God', 'JHN.3.16')] }, { name: 'para', type: 'tag', attrs: { style: 'q2' }, items: [{ name: 'char', type: 'tag', items: [text('so loved', 'JHN.3.16')] }, text(',', 'JHN.3.16'), num(17), text('the world.')] }], s);
  assert.deepEqual(got.map(v => [v.verse, v.text]), [[16, 'For God so loved,'], [17, 'the world.']]);
});

test('a timer turns the colors it was given, and may stop at zero', () => {
  const o = M.hex('#FF9F0A')!, r = M.hex('#FF453A')!, def = { id: 'T', name: 'T', kind: 'countdown', duration: 300, target: '', allowsOverrun: true, cues: [], colors: [{ id: '1', at: 0, color: r }, { id: '2', at: 120, color: o }] } as M.TimerDef;
  assert.deepEqual([300, 121, 120.9, 1, 0.9, -5].map(v => timerColor(def, v)), [undefined, undefined, o, o, r, r]);
  assert.equal(timerColor({ ...def, colors: [def.colors![1]] }, -5), undefined, 'the usual color for being over is left to the screen');
  assert.deepEqual([99, 100, 400].map(v => timerColor({ ...def, kind: 'elapsed', colors: [{ id: '1', at: 100, color: o }, { id: '2', at: 300, color: r }] }, v)), [undefined, o, r]);
  assert.equal(timerValue({ ...def, allowsOverrun: false }, { running: true, startedAt: 1000, banked: 0 }, 401_000), 0); assert.equal(timerValue(def, { running: true, startedAt: 1000, banked: 0 }, 401_000), -100);
  assert.deepEqual(['2:00', '90', '-0:30', '1:00:05', 'x'].map(readLength), [120, 90, -30, 3605, undefined]);
});
