// The starter library, the same as the Mac app's.
import * as M from './model.ts';
import { parseLyrics } from './lyrics.ts';

export const LYRICS_THEME = '5E0F4C1A-0001-4000-8000-000000000001';
export const LOWER_THEME = '5E0F4C1A-0001-4000-8000-000000000002';
export const MESSAGE_THEME = '5E0F4C1A-0001-4000-8000-000000000003';
const AUDIENCE = '5E0F4C1A-0002-4000-8000-000000000001', STREAM = '5E0F4C1A-0002-4000-8000-000000000002', STAGE = '5E0F4C1A-0002-4000-8000-000000000003';
const COUNTDOWN = '5E0F4C1A-0003-4000-8000-000000000001', CLOCK = '5E0F4C1A-0003-4000-8000-000000000002';

const box = (x: number, y: number, w: number, h: number): M.Box => ({ x, y, w, h });

export function stageLayout(): M.StageLayout {
  return {
    id: M.uuid(), name: 'Band', background: M.BLACK, items: [
      M.stageItem({ kind: 'currentText', box: box(40, 40, 1180, 640), size: 72 }),
      M.stageItem({ kind: 'nextText', box: box(40, 700, 1180, 340), size: 48, color: M.REFRESH }),
      M.stageItem({ kind: 'groupName', box: box(1260, 40, 620, 100), size: 54, color: M.REFRESH }),
      M.stageItem({ kind: 'nextGroup', box: box(1260, 150, 620, 80), size: 38, color: M.GREY }),
      M.stageItem({ kind: 'clock', box: box(1260, 260, 620, 140), size: 96 }),
      M.stageItem({ kind: 'timer', box: box(1260, 420, 620, 140), size: 96, color: M.REFRESH, timerID: COUNTDOWN }),
      M.stageItem({ kind: 'stageMessage', box: box(1260, 600, 620, 440), size: 54, color: M.REFRESH }),
    ],
  };
}

export function starterShow(): M.ShowConfig {
  const layout = stageLayout();
  const service = M.uuid(), lyricsOnly = M.uuid(), pre = M.uuid();
  const look = (o: object) => M.screenLook(o);
  return M.show({
    themes: [
      { id: LYRICS_THEME, name: 'Worship Lyrics', text: { size: 88, weight: 700 }, background: M.CLEAR },
      { id: LOWER_THEME, name: 'Lower Third', text: { size: 58, vAlign: 'bottom' }, textBox: box(160, 760, 1600, 250), background: M.CLEAR },
      { id: MESSAGE_THEME, name: 'Sermon', text: { size: 76, hAlign: 'leading', weight: 800 }, background: M.MIDNIGHT },
    ],
    screens: [
      { id: AUDIENCE, name: 'Front Screens', role: 'audience' }, { id: STREAM, name: 'Stream', role: 'audience' },
      { id: STAGE, name: 'Stage', role: 'stage', stageLayoutID: layout.id },
    ],
    looks: [
      { id: service, name: 'Service', screens: [STREAM, look({ layers: ['slide', 'props', 'messages'], themeID: LOWER_THEME })] },
      { id: lyricsOnly, name: 'Lyrics only', screens: [AUDIENCE, look({ layers: ['slide', 'messages'] }), STREAM, look({ layers: ['slide'], themeID: LOWER_THEME })] },
      { id: pre, name: 'Pre-service', screens: [STREAM, look({ layers: ['media', 'announcements'] })] },
    ],
    lookID: service,
    stageLayouts: [layout],
    timers: [{ id: COUNTDOWN, name: 'Service Countdown', kind: 'countdown', duration: 300 }, { id: CLOCK, name: 'Service Clock', kind: 'elapsed' }],
    messages: [
      { name: 'Parent Page', template: 'Parent of {Child}, please come to the kids check in' },
      { name: 'Vehicle', template: '{Message=Owner of a }' },
    ],
    props: [{
      name: 'Corner Bug', elements: [{
        text: 'LIVE', box: box(1680, 60, 180, 70), fill: M.REFRESH, cornerRadius: 12,
        style: { size: 34, weight: 800, color: M.MIDNIGHT, shadow: false },
      }],
    }],
    macros: [
      { name: 'Walk-in', color: M.REFRESH, actions: [{ setLook: { _0: pre } }, { clear: { _0: 'slide' } }, { startTimer: { _0: COUNTDOWN } }] },
      { name: 'Service', color: M.GREY, actions: [{ setLook: { _0: service } }, { clear: { _0: 'announcements' } }, { startTimer: { _0: CLOCK } }] },
      { name: 'Clear all', color: M.GREY, actions: [{ clearAll: {} }] },
    ],
    typeThemes: { song: LYRICS_THEME, message: MESSAGE_THEME, announcement: MESSAGE_THEME, scripture: MESSAGE_THEME, other: LYRICS_THEME },
  });
}

/** Fills what a hand edited or older show file is missing. */
export function repair(s: M.ShowConfig) {
  const d = starterShow();
  if (!s.themes.length) s.themes = d.themes;
  if (!s.screens.length) s.screens = d.screens;
  if (!s.looks.length) s.looks = [{ id: M.uuid(), name: 'Service', screens: [] }];
  if (!s.looks.some(l => l.id === s.lookID)) s.lookID = s.looks[0].id;
  if (!s.stageLayouts.length) s.stageLayouts = [stageLayout()];
}

export function starterPresentations(): M.Presentation[] {
  const song = (name: string, text: string, ccli?: object) => M.presentation({ name, kind: 'song', groups: parseLyrics(text), ccli });
  const welcome = ['Welcome home', 'Connect Card\nScan the code on your seat', 'Kids check in opens 20 minutes before service'];
  const g = (name: string, ...slides: M.Slide[]) => ({ name, slides });
  return [
    song('Amazing Grace', AMAZING, { songNumber: '22025', author: 'John Newton', publisher: 'Public Domain', copyrightYear: '1779' }),
    song('Holy, Holy, Holy', HOLY, { songNumber: '1156', author: 'Reginald Heber, John Bacchus Dykes', publisher: 'Public Domain', copyrightYear: '1826' }),
    song('Doxology', DOXOLOGY),
    M.presentation({
      name: 'Welcome', kind: 'announcement', loops: true,
      groups: [{ name: 'Announcements', color: M.groupColor('Title'), slides: welcome.map((t, i) => ({ ...M.textSlide(t, ['Welcome', 'Connect', 'Kids'][i]), autoAdvance: 8 })) }],
    }),
    M.presentation({
      name: 'Sermon', kind: 'message', groups: [
        g('Title', M.textSlide('Grace That Leads Us Home', 'Title')),
        g('Scripture', M.textSlide('For by grace are ye saved through faith\n\nEphesians 2:8 KJV', 'Ephesians 2:8')),
        g('Point 1', M.textSlide('Grace finds us')), g('Point 2', M.textSlide('Grace keeps us')),
      ],
    }),
  ];
}

export function starterPlaylist(ps: M.Presentation[]): M.Playlist {
  const item = (n: string) => M.itemFor(ps.find(p => p.name === n)!.id);
  return {
    id: M.uuid(), name: 'Sunday', date: M.isoDate(), items: [
      M.header('Pre-service'), item('Welcome'), M.header('Worship'), item('Holy, Holy, Holy'), item('Amazing Grace'),
      M.header('Message'), item('Sermon'), M.header('Response'), item('Doxology'),
    ],
  };
}

const AMAZING = `[Verse 1]
Amazing grace how sweet the sound
That saved a wretch like me

I once was lost but now am found
Was blind but now I see

[Verse 2]
'Twas grace that taught my heart to fear
And grace my fears relieved

How precious did that grace appear
The hour I first believed

[Verse 3]
Through many dangers toils and snares
I have already come

'Tis grace hath brought me safe thus far
And grace will lead me home

[Verse 4]
When we've been there ten thousand years
Bright shining as the sun

We've no less days to sing God's praise
Than when we'd first begun`;
const HOLY = `[Verse 1]
Holy, holy, holy! Lord God Almighty!
Early in the morning our song shall rise to Thee

Holy, holy, holy! Merciful and mighty!
God in three Persons, blessed Trinity!

[Verse 2]
Holy, holy, holy! All the saints adore Thee
Casting down their golden crowns around the glassy sea

Cherubim and seraphim falling down before Thee
Which wert, and art, and evermore shalt be

[Verse 3]
Holy, holy, holy! Lord God Almighty!
All Thy works shall praise Thy name in earth and sky and sea

Holy, holy, holy! Merciful and mighty!
God in three Persons, blessed Trinity!`;
const DOXOLOGY = `[Verse]
Praise God from whom all blessings flow
Praise Him all creatures here below

Praise Him above ye heavenly host
Praise Father, Son and Holy Ghost

[Tag]
Amen, amen`;
