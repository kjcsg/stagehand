// What the operator window can ask of the main process, and what it is sent.
import type * as M from './model.ts';
import type { Cue, LiveState } from './live.ts';

export interface DisplayInfo { id: number; name: string; width: number; height: number; hz: number; primary: boolean; operator: boolean }
export interface DisplayRef { id: number; name: string; width: number; height: number }
/** A screen's place on an output, in the output's own pixels. */
export interface Region { screenID: string; name?: string; x: number; y: number; w: number; h: number }
/**
 * Something this computer sends out: a display, an NDI feed or a test window. It shows one screen, or several cut
 * out of the one picture. Kept on this computer, not in the library.
 */
export interface Surface {
  id: string; name: string; kind: 'display' | 'ndi' | 'window'; on: boolean; display?: DisplayRef;
  width: number; height: number; fps: number; regions: Region[];
  /** none; keyfill sends the picture and its matte to two displays; alpha is one NDI feed with transparency. */
  keying: 'none' | 'keyfill' | 'alpha'; keyDisplay?: DisplayRef;
  /** The fill's colors are left whole instead of darkened where they are see-through, for a switcher that does that itself. */
  straight?: boolean;
  /** Milliseconds it waits, to line up with a slower output. */
  delay?: number;
}
export interface SurfaceState { id: string; open: boolean; notes: string[] }
export interface Prefs { videoVolume: number; musicVolume: number; soundDevice?: string; previewDevice?: string; previewVolume?: number;
  outputsAtLaunch?: boolean; frameRate?: boolean; checkUpdates?: boolean; testVersions?: boolean; searchFolders?: string[]; keepFolders?: boolean; importFolder?: string;
  /** How media starts out when it's added. */
  newVideo?: { end?: 'loop' | 'hold' | 'clear'; fit?: 'fill' | 'fit' | 'stretch'; muted?: boolean }; newImage?: { fit?: 'fill' | 'fit' | 'stretch' };
  copyFolder?: string; copiedAt?: number;
}
/** A picture for lining up screens. It isn't saved. An empty screen means all of them. */
export interface TestPicture { on: boolean; names: boolean; screen: string; pattern: 'grid' | 'bars' | 'gray' | 'focus' | 'words' | 'solid' | 'lines' | 'sweep' | 'logo' | 'sync'; color: string; back: string; spacing: number; speed: number; words: string }
export const TEST_PICTURE: TestPicture = { on: false, names: false, screen: '', pattern: 'grid', color: '#8fd0c0', back: '#000000', spacing: 120, speed: 1, words: '' };
export interface UpdateNews { state: 'nowhere' | 'none' | 'current' | 'newer' | 'failed'; version?: string; notes?: string; page?: string; date?: string; why?: string }
export interface Backup { name: string; at: number }

export interface AppState {
  show: M.ShowConfig; presentations: M.Presentation[]; live: LiveState;
  displays: DisplayInfo[]; surfaces: Surface[]; surfaceStates: SurfaceState[]; screensOff: string[]; outputsOn: boolean; audible: boolean; ndi: string; prefs: Prefs; test: TestPicture;
  library: { path: string; readOnly: boolean; problems: string[]; unsaved: boolean }; canUndo: boolean; canRedo: boolean; version: string;
}
/** A change to part of the state; presentations come one at a time. */
export type Patch = Partial<Omit<AppState, 'presentations'>> & { presentations?: M.Presentation[]; presentation?: M.Presentation; deleted?: string; menu?: string; /** How far an import has come. */ importing?: string };

export type ProPart = 'presentations' | 'services' | 'themes' | 'stage' | 'timers' | 'messages' | 'overlays' | 'macros' | 'colors' | 'media' | 'license';
/** What a ProPresenter library or export has in it. `whole` is a library folder rather than an export. */
export interface ProFound { name: string; whole: boolean; parts: [ProPart, number][] }
export interface ProResult { added: Partial<Record<ProPart, number>>; copied: number; notes: string[] }

export interface Commands {
  state(): AppState;
  perform(a: M.Action): void;
  focus(c?: Cue): void;
  /** Holds, carries on or jumps in the video that is on. */
  playback(x: { paused?: boolean; seek?: number }): void;
  pauseAudio(paused: boolean): void;
  /** Says how long a video turned out to be. */
  mediaLength(path: string, seconds: number): void;
  /** Asks for a picture and makes it the logo. */
  chooseLogo(): Promise<void>;
  update(p: M.Presentation): void;
  remove(id: string): void;
  editShow(patch: Partial<M.ShowConfig>): void;
  undo(): void;
  redo(): void;
  setSurfaces(s: Surface[]): void;
  setScreenOn(screenID: string, on: boolean): void;
  displaySettings(): void;
  setPrefs(p: Partial<Prefs>): void;
  backups(): Backup[];
  backupNow(): Backup;
  /** Puts a backup's songs, services and settings in place of the library's, after backing those up. */
  restore(name: string): void;
  showFile(path: string): void;
  /** Frames a second of a video file, if it says. */
  frameRate(path: string): number | undefined;
  setTest(t: TestPicture): void;
  checkUpdates(): UpdateNews;
  openRelease(page: string): void;
  /** Media the library mentions that can't be found here. */
  missingMedia(): string[];
  addSearchFolder(): void;
  /** Copies the library and its media elsewhere; asks where when told to or when there is nowhere yet. */
  copyLibrary(ask: boolean): { copied: number; same: number } | undefined;
  unusedMedia(): { files: string[]; bytes: number };
  trashUnused(files: string[]): number;
  setOutputsOn(on: boolean): void;
  importSongs(): { added: string[]; failed: string[] } | undefined;
  /** Asks for a ProPresenter library folder or a file it exported, and says what is in it. */
  proOpen(what: 'folder' | 'file'): ProFound | undefined;
  /** Brings over the chosen parts of what was opened. */
  proImport(parts: ProPart[], copy: boolean): ProResult;
  addMedia(): M.MediaRef[];
  /** Files dropped on the window. */
  addFiles(paths: string[]): { added: string[]; failed: string[]; media: M.MediaRef[] };
  scripture(reference: string, numbers: boolean): M.Presentation;
  chooseLibrary(): void;
  openLibraryFolder(): void;
}
export type CommandName = keyof Commands;
