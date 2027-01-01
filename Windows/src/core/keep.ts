// The original Mac app opens the same library, but leaves out what it doesn't know when it saves. What only this
// version writes is therefore also kept beside the library, and put back where the thing it belonged to is still there.
import { isBuiltIn } from './model.ts';

type Any = any;

/** In every file this version saves, and gone once the Mac app has saved it. */
export const MARK = 'savedByScreens';

const MEDIA = ['name', 'folder', 'duration', 'device', 'thumbAt', 'markers'];
const PLAY = ['playback', 'playCount', 'playTime', 'after'];
const ADJUST = ['alignX', 'alignY', 'rotation', 'hue', 'grayscale', 'sepia', 'invert', 'opacity', 'tint', 'retrigger', ...PLAY, 'softLoop', 'delay', 'crop', 'blurFill'];
/** By the list or field a thing is in. '' is a presentation or the settings as a whole. */
const OURS: Record<string, string[]> = {
  '': ['slideshow', 'folder', 'layers', 'mainLayerID', 'mainMediaLayerID', 'mainScreenID', 'folders', 'serviceFolders', 'mediaFolders', 'themeFolders', 'stageFolders', 'copyright', 'sections', 'labels', 'favoriteTransitions', 'noBackgrounds'],
  adjust: ADJUST, elements: ['layerID', 'screenIDs', 'bySize', 'shows'], slides: ['layerMedia', 'themeID', 'afterMedia', 'everyRound'], themes: ['folder', 'layerMedia', 'elements', 'textTurn', 'bySize'],
  playlists: ['folder'], timers: ['colors'], items: ['screenName', 'of', 'more', 'rotation', 'groupColor', 'bySize', 'words'], messages: ['rotation', 'bySize'], stageLayouts: ['folder', 'extras', 'shape'], screens: ['mediaFit'], shows: ['mediaFit'],
};
const plain = (v: Any) => !!v && typeof v === 'object' && !Array.isArray(v);
const isMedia = (v: Any) => typeof v.path === 'string' && typeof v.kind === 'string', isStyle = (v: Any) => 'hAlign' in v && 'lineSpacing' in v;
const ours = (v: Any, at: string) => [...(OURS[at] ?? []), ...(isMedia(v) ? MEDIA : []), ...(isStyle(v) ? ['underline', 'strike', 'fit', 'lineHeight', 'paragraphGap', 'justify', 'margins', 'lines', 'joiner', 'paint'] : [])];

/** Whether anything here would be lost. */
export function hasOurs(v: Any, at = ''): boolean {
  if (Array.isArray(v)) return v.some(x => (at === 'layers' && typeof x === 'string' ? !isBuiltIn(x) : hasOurs(x, at)));
  if (!plain(v)) return false;
  return ours(v, at).some(k => v[k] != null) || Object.keys(v).some(k => hasOurs(v[k], k));
}

/** `now` with what `kept` had that only this version writes. What was changed or deleted since stays that way. */
export function putBack<T>(now: T, kept: Any, at = ''): T {
  const n = now as Any;
  if (Array.isArray(n) && Array.isArray(kept)) {
    // A look: each output's id, then what it shows, in any order.
    if (at === 'screens' && typeof n[0] === 'string') return n.map((x, i) => { const k = i % 2 ? kept.indexOf(n[i - 1]) : -1; return k < 0 ? x : putBack(x, kept[k + 1], 'shows'); }) as T;
    // Layers made in this version: the Mac app knows only its own.
    if (at === 'layers' && n.every(x => typeof x === 'string')) return [...n, ...kept.filter((x: Any) => typeof x === 'string' && !isBuiltIn(x) && !n.includes(x))] as T;
    const ids = n.every(x => plain(x) && x.id !== undefined);
    if (!ids && n.length !== kept.length) return now;
    const was = new Map(ids ? kept.map((x: Any) => [x?.id, x]) : []);
    return n.map((x, i) => putBack(x, ids ? was.get(x.id) : kept[i], at)) as T;
  }
  if (!plain(n) || !plain(kept) || (isMedia(n) && n.path !== kept.path)) return now;
  const out: Any = {};
  for (const k of Object.keys(n)) out[k] = putBack(n[k], kept[k], k);
  for (const k of ours(kept, at)) {
    // How it ends was chosen again on the Mac.
    if (at === 'adjust' && PLAY.includes(k) && n.end !== kept.end) continue;
    if (n[k] === undefined && kept[k] != null) out[k] = kept[k];
  }
  return out;
}
