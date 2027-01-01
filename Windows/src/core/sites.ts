// The song sites that open in a window of their own.
export const SONG_SITES = { songselect: { name: 'SongSelect', home: 'https://songselect.ccli.com/' }, multitracks: { name: 'MultiTracks', home: 'https://www.multitracks.com/' } } as const;
export type SongWindowSite = keyof typeof SONG_SITES;
/** What the strip above the site shows. */
export interface SongBar { site: SongWindowSite; url: string; busy: boolean; back: boolean; forward: boolean; note: string; bad: boolean }
export type SongBarAsk = 'back' | 'forward' | 'reload' | 'browser' | 'signOut' | SongWindowSite;
/** Why a download can't become a song, if it can't. */
export function unusable(name: string): string | undefined {
  const ext = /\.([^.]+)$/.exec(name)?.[1].toLowerCase() ?? '';
  if (['pro', 'pro6', 'txt', 'cho', 'chordpro', 'chopro', 'crd', 'xml', 'probundle', 'zip'].includes(ext)) return undefined;
  return ext === 'pdf' ? "PDF charts can't be made into slides. Choose the lyrics, a ChordPro file or a ProPresenter file." : `${name} isn't a song file. Lyrics as text, ChordPro and ProPresenter files work here. For anything else, use your own browser.`;
}
