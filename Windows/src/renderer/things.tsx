// The things that fill themselves in: clocks, timers, words now and next, other outputs. A stage display is made of them, and an overlay, theme or slide can have them too.
import { createContext, useContext, useMemo } from 'react';
import * as M from '../core/model.ts';
import { az } from '../core/sort.ts';
import type { StageView } from '../core/view.ts';
import { Check, ColorBox, Field, Pick, Slider, type MenuItem } from './kit.tsx';
import { StageItem } from './screen.tsx';
import { SharedVideo } from './slide.tsx';
import { TokenBox } from './token.tsx';
import { useNow, type Clock } from './words.tsx';

export const KINDS: Record<string, string> = { currentText: 'Current words', nextText: 'Next words', currentSlide: 'Current slide, as a picture', nextSlide: 'Next slide, as a picture', notes: 'Slide notes', groupName: 'Group now', nextGroup: 'Group next', playlistItem: 'Presentation name', clock: 'Clock', timer: 'Timer', videoCountdown: 'Video time left', stageMessage: 'Message to the stage', screen: 'Another output' };
export const PICTURES = new Set(['currentSlide', 'nextSlide', 'screen']), WORDS = new Set(['currentText', 'nextText']), SAMPLE = '2:30';
const TOKENS: Record<string, string> = { groupName: 'Group now', nextGroup: 'Group next', playlistItem: 'Presentation name', videoCountdown: 'Video countdown', clock: 'Clock', timer: 'Timer' };
type Thing = Partial<M.StageItem> & { kind: string };
export const titleOf = (i: Thing, s?: M.ShowConfig) => (i.kind === 'timer' ? `Timer${s ? `: ${s.timers.find(t => t.id === i.timerID)?.name ?? 'none chosen'}` : ''}` : i.of === 'music' ? 'Music time left' : i.kind === 'screen' ? `Output${s ? `: ${s.screens.find(c => c.id === i.screenID)?.name ?? i.screenName ?? 'none chosen'}` : ''}` : KINDS[i.kind] ?? i.kind);

/** What each kind has to choose besides its letters and its box. `idle`: nothing plays, so a stand-in time shows. */
export function ThingOptions({ i, set, show, idle, id }: { i: Thing; set: (x: Partial<M.StageItem>) => void; show: M.ShowConfig; idle?: string; id: string }) {
  return <>
    {i.kind === 'timer' && <Field label="Timer"><Pick label="Timer" value={i.timerID ?? ''} set={timerID => set({ timerID })} options={az(show.timers).map(t => ({ id: t.id, title: t.name }))} /></Field>}
    {i.kind === 'screen' && <Field label="Output"><Pick label="Output" value={i.screenID ?? ''} set={screenID => set({ screenID })} options={az(show.screens).map(c => ({ id: c.id, title: c.name }))} /></Field>}
    {i.kind === 'clock' && <Field label="Time shown as"><Pick label="Clock format" value={i.clockFormat ?? 'h:mm:ss'} set={clockFormat => set({ clockFormat })} options={[...new Set(['h:mm:ss', 'h:mm', 'h:mm a', 'h:mm:ss a', 'HH:mm', 'HH:mm:ss', i.clockFormat ?? 'h:mm'])].map(f => ({ id: f, title: ({ 'h:mm:ss': '9:05:30', 'h:mm': '9:05', 'h:mm a': '9:05 AM', 'h:mm:ss a': '9:05:30 AM', 'HH:mm': '09:05', 'HH:mm:ss': '09:05:30' } as Record<string, string>)[f] ?? f }))} /></Field>}
    {TOKENS[i.kind] && <div className="field"><span>Words</span><TokenBox key={id + i.kind} label="Words" token={M.VALUE} name={i.of === 'music' ? 'Music countdown' : TOKENS[i.kind]} value={M.wordsOf(i as M.StageItem)} set={words => set({ words, prefix: words.split(M.VALUE)[0] })} /></div>}
    {i.kind === 'videoCountdown' && idle && <p className="muted">{idle}</p>}
    {i.kind === 'groupName' && <Check label="Show the key" on={i.showKey ?? true} set={showKey => set({ showKey })} />}
    {i.kind === 'videoCountdown' && <Pick label="Counts down" value={i.of ?? 'video'} set={of => set({ of: of === 'music' ? 'music' : undefined })} options={[{ id: 'video', title: 'The video' }, { id: 'music', title: 'The music' }]} />}
    {WORDS.has(i.kind) && <><Check label="Chords over the words" on={!!i.showChords} set={showChords => set({ showChords })} />{i.showChords && <><Check label="Numbers for chords" on={!!i.numbers} set={numbers => set({ numbers })} /><Slider label="Chord size" value={i.chordScale ?? 0.7} min={0.3} max={1.5} reset={0.7} unit="%" set={chordScale => set({ chordScale })} /><Field label="Chord color"><ColorBox label="Chord color" value={i.chordColor ?? M.REFRESH} set={chordColor => set({ chordColor })} /></Field></>}</>}
    {i.kind === 'timer' && <><Check label="Show its name" on={i.showLabel ?? true} set={showLabel => set({ showLabel })} /><div className="row"><Field label="Name color"><ColorBox label="Name color" value={i.labelColor ?? M.rgba(0.55, 0.55, 0.55)} set={labelColor => set({ labelColor })} /></Field><Field label="Color past zero"><ColorBox label="Color past zero" value={i.overrunColor ?? M.rgba(1, 0.27, 0.23)} set={overrunColor => set({ overrunColor })} /></Field></div></>}
  </>;
}

const wide = (kind: string) => PICTURES.has(kind) || WORDS.has(kind);
const start = (kind: string, show: M.ShowConfig): M.LiveThing => ({ kind, ...(kind === 'timer' ? { timerID: az(show.timers)[0]?.id, showLabel: false } : kind === 'screen' ? { screenID: az(show.screens)[0]?.id } : kind === 'clock' ? { clockFormat: 'h:mm' } : {}) });
/** The same things as a menu, for what isn't a stage display. */
export function thingMenu(show: M.ShowConfig, add: (e: Partial<M.SlideElement>) => void): MenuItem[] {
  const put = (kind: string, x: Partial<M.LiveThing> = {}) => add({ kind: 'text', text: '', shows: { ...start(kind, show), ...x }, box: wide(kind) ? { x: 480, y: 270, w: 960, h: 540 } : { x: 660, y: 450, w: 600, h: 180 }, style: M.textStyle({ size: 90, shadow: false, hAlign: 'center', vAlign: 'middle', shrinkToFit: true }) });
  return [{ title: 'Timer', off: !show.timers.length, items: show.timers.length ? az(show.timers).map(t => ({ title: t.name, run: () => put('timer', { timerID: t.id }) })) : undefined }, { title: 'Clock', run: () => put('clock') },
    ...Object.entries(KINDS).filter(([k]) => !['timer', 'screen', 'clock'].includes(k)).map(([k, title]) => ({ title, run: () => put(k) })), { title: 'Another output', items: az(show.screens).map(c => ({ title: c.name, run: () => put('screen', { screenID: c.id }) })) }];
}
/** Turns a box of words into one that fills itself in, or back, where it is and in its own letters. */
export function ShowsPick({ el, set, show, theme }: { el: M.SlideElement; set: (x: Partial<M.SlideElement>) => void; show: M.ShowConfig; theme?: M.Theme }) {
  const plain = (s: M.TextStyle): M.TextStyle => ({ ...s, ...(M.fitOf(s) === 'box' ? M.withFit('down') : {}), scroll: undefined, paint: undefined });
  return <><Field label="Shows"><Pick label="Shows" value={el.shows?.kind ?? ''} set={k => set(k ? { shows: start(k, show), text: '', spans: undefined, ...(el.style || theme ? { style: plain(el.style ?? theme!.text) } : {}) } : { shows: undefined, text: el.text || 'New text' })} options={[{ id: '', title: 'Words you type' }, ...Object.entries(KINDS).filter(([k]) => k !== 'timer' || show.timers.length).map(([id, title]) => ({ id, title }))]} /></Field>
    {el.shows && <ThingOptions id={el.id} i={el.shows} show={show} set={x => set({ shows: { ...el.shows!, ...x } })} />}</>;
}

// MARK: Drawing one on a canvas

/** What is on now and next, on an output that has one of these. */
export const About = createContext<StageView | undefined>(undefined);
/** The timers, for pictures of slides and editors that aren't given a clock of their own. */
export const ClockOf = createContext<Clock>({ timers: [], serviceTimes: [] });
const LAYOUT: M.StageLayout = { id: 'none', name: '', background: M.CLEAR, items: [] }, NOTHING: StageView = { layout: LAYOUT, itemName: '' };
const stand = (n: string, text: string, group: string): M.PlaySlide => ({ index: 0, groupIndex: 0, slideIndex: 0, group: M.group({ name: group, color: M.hex('#5B8DB8') }), slide: { ...M.textSlide(text), id: n, notes: 'Slide notes' } });
const EXAMPLE: StageView = { layout: LAYOUT, itemName: 'Presentation name', message: 'A message to the stage', current: stand('now', 'The words that are on now', 'Verse 1'), next: stand('next', 'The words that come next', 'Chorus') };

export function LiveOne({ e, style, live, clock }: { e: M.SlideElement; style: M.TextStyle; live: boolean; clock?: Clock }) {
  const about = useContext(About), all = useContext(ClockOf), t = e.shows!, now = useNow(true, 200), tied = (t.kind === 'groupName' || t.kind === 'nextGroup') && !!t.groupColor;
  const i = useMemo(() => M.withStageStyle(M.stageItem({ ...t, id: e.id, box: e.box, showChords: !!t.showChords, padding: 0, borderWidth: 0, cornerRadius: e.cornerRadius, groupColor: tied, fill: tied ? e.fill : t.kind === 'screen' ? undefined : M.CLEAR }), style), [e, style]);
  if (!live && t.kind === 'screen') return <div className="fill missing">Another output shows here</div>;
  return <SharedVideo value={true}><div className="fill"><StageItem i={i} s={live ? about ?? NOTHING : EXAMPLE} clock={clock?.timers.length ? clock : all} now={now} sample={live ? undefined : SAMPLE} /></div></SharedVideo>;
}
