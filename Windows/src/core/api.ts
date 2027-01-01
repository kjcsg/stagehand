// What the operator window can ask of the main process, and what it is sent.
import type { SetupFound } from './setup.ts';
import type { SongWindowSite } from './sites.ts';
import type * as M from './model.ts';
import type { Moved } from './slides.ts';
import type { Cue, LiveState } from './live.ts';
import type { Trigger } from './commands.ts';
import type { PluginInfo, ShopPlugin, Values } from './plugins.ts';
import type { Corners, Route, Tint } from './mix.ts';

export interface DisplayInfo { id: number; name: string; width: number; height: number; hz: number; primary: boolean; operator: boolean; /** What the system calls it, when it has a name of its own here. */ system?: string; /** The connector it is on, where the system says. */ port?: string }
export interface DisplayRef { id: number; name: string; width: number; height: number; port?: string }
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
  /** Where the corners of the picture go, for a projector that isn't square on, and its colors. */
  corners?: Corners; tint?: Tint;
  /** An NDI feed that carries what the room hears. */
  sound?: boolean;
}
/** A room on this computer. `shared` is the folder it syncs with. */
export interface RoomInfo { id: string; name: string; library: string; shared?: string }
/** A shared room found in a folder, and whether this computer has it. */
export interface RoomFound { folder: string; name: string; have: boolean }
/** Things about the displays that are worth knowing but aren't wrong. */
export interface Advice { /** About refresh rates, which show in how videos move. */ rate?: string; /** About displays drawn in windows of their own. */ apart?: string }
export interface SurfaceState { id: string; open: boolean; notes: string[] }
export interface Prefs { videoVolume: number; musicVolume: number; soundDevice?: string; previewDevice?: string; previewVolume?: number;
  outputsAtLaunch?: boolean; frameRate?: boolean; checkUpdates?: boolean; testVersions?: boolean; searchFolders?: string[]; keepFolders?: boolean; importFolder?: string;
  /** How media starts out when it's added. */
  newVideo?: { end?: 'loop' | 'hold' | 'clear'; fit?: 'fill' | 'fit' | 'stretch'; muted?: boolean }; newImage?: { fit?: 'fill' | 'fit' | 'stretch' };
  copyFolder?: string; copiedAt?: number;
  /** Names of one's own for displays, by connector or else by number. */
  displayNames?: Record<string, string>;
  /** The Bible last used, and which of API.Bible's this church can and wants to use. */
  bible?: string; onlineBibles?: OnlineBible[];
  /** A number made up for this computer. It says nothing about whose it is. */
  device?: string;
  control?: Control;
  /** Where video sound and music come out, when it isn't simply left and right. */
  routes?: { video?: Route; music?: Route };
  /** The folder this computer keeps in step with. */
  sync?: { folder: string; auto: boolean; at?: number; /** The library it is for. Another one opened on this computer isn't synced with it. */ library?: string; /** The web page may change this computer's outputs. Only the person here turns it on. */ outputs?: boolean };
  /** The AI: which way it is reached, which model, and whether it may run the screens. */
  ai?: AIPrefs;
  /** What works video out. It counts from the next start. */
  decode?: 'auto' | 'processor';
}
export type AIEngine = 'claude-code' | 'claude' | 'other';
export interface AIPrefs { engine?: AIEngine; /** By engine; none is the usual one. */ models?: Partial<Record<AIEngine, string>>; /** Where another model is asked. */ url?: string; live?: 'no' | 'ask' | 'yes'; /** Every setting, file and command, without asking. Only the person turns it on. */ full?: boolean }
export interface AITurn { who: 'you' | 'ai'; text: string; /** What it did on the way, and what failed. */ steps?: { text: string; kind: 'did' | 'looked' | 'failed' }[]; files?: string[]; error?: string }
export interface AIState { busy: boolean; turns: AITurn[]; ask?: { id: string; kind: 'live' | 'delete' | 'send'; what: string }; /** Its last changes are still the latest, so they can be taken back together. */ undo: boolean }
export interface AIReady { ok: boolean; /** What is there, or what to do about it. */ note: string; /** Claude Code is here and not signed in. */ signIn?: boolean }
export interface BibleInfo { id: string; abbreviation: string; name: string; from: 'built in' | 'downloaded' | 'online' }
export interface OnlineBible { id: string; abbreviation: string; name: string }
export interface ShopBible extends OnlineBible { language: string; license: string }

/** The ways in from outside, each off until it is turned on, and the equipment this computer talks to. Kept on this computer. */
export interface Control {
  http?: Port; tcp?: Port; udp?: Port; osc?: Port; ross?: Port;
  /** Other computers may use text, OSC and RossTalk; with `hosts`, only those. */
  others?: boolean; hosts?: string[];
  /** Where the lights are, from before that was a plugin. An older version still uses it. `carried` once the plugin has it. */
  onyx?: { host: string; port: number; carried?: boolean };
  /** `skip` are inputs that aren't listened to, by name. */
  midi?: { on: boolean; skip?: string[] };
}
export interface Port { on: boolean; port?: number }
export interface ControlState { notes: Partial<Record<'http' | 'tcp' | 'udp' | 'osc' | 'ross', string>>; recent: { at: number; source: string; text: string; ok: boolean }[]; addresses: string[]; host: string }
/** A picture for lining up screens. It isn't saved. An empty screen means all of them. */
export interface TestPicture { on: boolean; names: boolean; screen: string; pattern: 'grid' | 'bars' | 'gray' | 'focus' | 'words' | 'solid' | 'lines' | 'sweep' | 'logo' | 'sync'; color: string; back: string; spacing: number; speed: number; words: string }
export const TEST_PICTURE: TestPicture = { on: false, names: false, screen: '', pattern: 'grid', color: '#8fd0c0', back: '#000000', spacing: 120, speed: 1, words: '' };
export interface UpdateNews { state: 'nowhere' | 'none' | 'current' | 'newer' | 'failed'; why?: string }
/** A newer version and how far it has come. Without a `size` this copy can't put it in by itself. `closing`: it goes in when the app closes. */
export interface Update { version: string; notes: string; page: string; date?: string; size?: number; step: 'found' | 'fetching' | 'unpacking' | 'ready' | 'failed'; /** 0 to 1. */ done: number; why?: string; closing: boolean }
export interface Backup { name: string; at: number }

export interface AppState {
  show: M.ShowConfig; presentations: M.Presentation[]; live: LiveState;
  displays: DisplayInfo[]; surfaces: Surface[]; surfaceStates: SurfaceState[]; advice: Advice; screensOff: string[]; outputsOn: boolean; audible: boolean; ndi: string; prefs: Prefs; test: TestPicture;
  library: { path: string; readOnly: boolean; problems: string[]; unsaved: boolean }; canUndo: boolean; canRedo: boolean; version: string;
  /** None when the library was given from outside. */
  rooms: { now: string; list: RoomInfo[] };
  control: ControlState; sync: SyncState; /** Which keys and passwords are saved; never what they are. */ keys: string[]; heard?: { at: number; trigger: Trigger }; ai: AIState; turning?: Turning;
  plugins: PluginInfo[];
  /** Another computer's outputs, in test windows here. `reach`: messages still go out to equipment. */
  trial?: { name: string; reach: boolean };
  /** What was live when the app went down, until it is put back or something else goes live. */
  again?: { what: string; at: number };
  /** A newer version, once one is found. */
  update?: Update;
  /** The window is a web page, and this person has it open. It has no outputs or equipment, and what is put live shows only in its own preview. */
  web?: { person: string; places: Place[] };
}
/** How a computer's outputs are set up, as it lets the web page see and change them. `rev` goes with exactly this. */
export interface Place { device: string; name: string; at: number; rev: string; surfaces: Surface[]; screens: ScreenSetup[]; displays: DisplayInfo[]; states: SurfaceState[]; /** What came of the last change. */ news?: { at: number; text: string; bad?: boolean }; /** A change that it hasn't taken yet. */ asked?: { at: number; from: string; rev: string; surfaces: Surface[]; screens: ScreenSetup[] } }
/** What an output's part shows, which belongs to the computer and not to the looks. */
export type ScreenSetup = Pick<M.ScreenConfig, 'id' | 'name' | 'role' | 'mediaFit' | 'stageLayoutID' | 'width' | 'height'>;
/** Playable copies being made of videos this kind of app can't play. `failed` says why, by path. */
export interface Turning { left: number; done: number; of: number; made: string[]; failed: Record<string, string> }
/** A change to part of the state; presentations come one at a time. */
export type Patch = Partial<Omit<AppState, 'presentations'>> & { presentations?: M.Presentation[]; presentation?: M.Presentation; deleted?: string; menu?: string; /** Songs that came from a song site just now. */ arrived?: { added: string[]; failed: string[] }; /** How far an import has come. */ importing?: string; /** Something to tell the operator. */ say?: string };

export type ProPart = 'presentations' | 'services' | 'themes' | 'stage' | 'timers' | 'messages' | 'overlays' | 'macros' | 'colors' | 'media' | 'music' | 'license';
/** What a ProPresenter library or export has in it. `whole` is a library folder rather than an export. */
export interface ProFound { name: string; whole: boolean; parts: [ProPart, number][] }
export interface ProResult { added: Partial<Record<ProPart, number>>; copied: number; notes: string[]; /** How many things already here got their text sizing. */ sized: number }

export interface PlanType { id: string; name: string }
export interface PlanInfo { id: string; title: string; dates: string; date?: string }
export interface PlanResult { playlist: string; name: string; /** It was brought in before, and is now up to date. */ again: boolean; notes: string[] }
export interface SyncState {
  /** What it is doing now; empty when it isn't. */
  doing: string; error?: string; /** Another computer is at it. */ wait?: string;
  /** This many presentations were deleted on another computer, which is enough to ask first. */
  many?: number; /** They were deleted on this one, and the shared library still has them. */ manyHere?: boolean; missing?: number; copied?: { up: number; down: number }; notes: { at: number; text: string }[];
}
export type SongSite = 'songselect' | 'multitracks' | 'hymnary';

export interface Commands {
  state(): AppState;
  perform(a: M.Action): void;
  focus(c?: Cue): void;
  /** Holds, carries on or jumps in the video that is on. */
  playback(x: { paused?: boolean; seek?: number }): void;
  pauseAudio(paused: boolean): void;
  /** Where the music is, whenever it starts, stops or jumps. */
  musicClock(x: { at: number; long: number; playing: boolean }): void;
  /** Says how long a video turned out to be. */
  mediaLength(path: string, seconds: number): void;
  /** Asks for a picture and makes it the logo. */
  chooseLogo(): Promise<void>;
  update(p: M.Presentation): void;
  /** Slides that went from one presentation to another, as one step to undo. */
  moveSlides(changed: M.Presentation[], moves: Moved[]): void;
  remove(id: string): void;
  editShow(patch: Partial<M.ShowConfig>): void;
  undo(): void;
  redo(): void;
  setSurfaces(s: Surface[]): void;
  /** From the web page: leaves outputs for a room's computer to take, or takes that back. `rev` is what the person was looking at. */
  placeAsk(device: string, rev: string, surfaces: Surface[], screens: ScreenSetup[]): void; placeStop(device: string): void;
  setScreenOn(screenID: string, on: boolean): void;
  displaySettings(): void;
  /** A name of one's own for a display; an empty one gives it the system's back. */
  nameDisplay(id: number, name: string): void;
  /** Writes on every display which one it is, for a few seconds. */
  showDisplayNames(): void;
  /** Puts back what was live when the app went down, or forgets it. */
  putBack(yes: boolean): void;
  setPrefs(p: Partial<Prefs>): void;
  /** This computer's outputs and equipment settings, in a file. Gives its name. */
  setupSave(): string | undefined; setupOpen(): SetupFound | undefined;
  /** What was opened: its outputs as test windows, or all of it in place of what is here. Says what was done. */
  setupUse(how: 'windows' | 'all'): string; setupEnd(): void; setupReach(on: boolean): void;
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
  /** Downloads the newer version, and stops that. */
  updateGet(): void; updateCancel(): void;
  /** Puts it in: now, which starts the app again, or when the app closes. */
  updateNow(): void; updateWhenClosing(on: boolean): void;
  /** Asks for the shared folder. */
  syncChoose(): void; syncNow(sure?: boolean): void; /** Nothing counts as deleted: what either side has comes back to both. */ syncKeep(): void; syncStop(): void;
  /** Looks for a song in the web browser. */
  findSong(site: SongSite, words: string): void;
  /** SongSelect or MultiTracks in a window of its own, whose downloads go into the library. */
  songWindow(site: SongWindowSite): void; songSignOut(): void;
  planTypes(): PlanType[]; plans(type: string): PlanInfo[]; planImport(type: PlanType, plan: PlanInfo): PlanResult;
  /** Media the library mentions that can't be found here. */
  missingMedia(): string[];
  /** The small copy of a picture, or of a moment of a video, that slides in a list show. */
  still(path: string, at: number): { is: 'here' | 'make'; id: string } | { is: 'missing' };
  keepStill(id: string, bytes: Uint8Array): void;
  /** Files that are used from outside the library, such as on a share, and copying them in. */
  farMedia(): string[]; bringMedia(): { copied: number; failed: string[] };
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
  proImport(parts: ProPart[], copy: boolean, sizing: boolean): ProResult;
  addMedia(): M.MediaRef[];
  /** Pictures and videos the library holds or uses that aren't in the media list: an import brings those of overlays, themes and slides without listing them. */
  otherMedia(): M.MediaRef[];
  /** Files dropped on the window. */
  addFiles(paths: string[]): { added: string[]; failed: string[]; media: M.MediaRef[] };
  scripture(bible: string, reference: string, numbers: boolean): M.Presentation;
  /** NDI sources on the network, by name. */
  ndiSources(): string[];
  bibles(): BibleInfo[];
  /** Every Bible that can be downloaded free, and those the church's API.Bible key can use. */
  bibleShop(): ShopBible[];
  bibleOnline(): OnlineBible[];
  bibleDownload(b: ShopBible): void;
  bibleRemove(id: string): void;
  /** Saves a key or password on this computer; empty forgets it. */
  setKey(name: string, value: string): void;
  /** Shows what comes in from controllers instead of doing it, to teach a control. */
  learn(on: boolean): void;
  /** Says something to the AI. `seeing` is what is open in the window, by id. */
  aiSay(text: string, files: { name: string; text: string }[], seeing: { presentation?: string; service?: string }): void;
  aiStop(): void; aiNew(): void; aiAnswer(id: string, yes: boolean): void; aiUndo(): void;
  aiReady(): AIReady; aiModels(): { id: string; title: string }[]; aiSignIn(): void;
  /** Asks for documents and gives their words. */
  aiFiles(): { name: string; text: string }[];
  /** Asks for a plugin's zip file, or for the folder of one being worked on, and adds it if the person agrees. Gives its name. */
  pluginAdd(folder: boolean): string | undefined;
  /** The plugins on Stagehand's list, and adding or updating one from there. The person is asked first. */
  pluginShop(): ShopPlugin[]; pluginGet(id: string): string | undefined;
  /** Turns a plugin that was added on or off. */
  pluginOn(id: string, on: boolean): void;
  /** Its settings, all of them, by the ids in its plugin.json. */
  pluginSet(id: string, values: Values): void;
  /** Presses a button on its panel. */
  pluginPress(id: string, button: string, value: unknown): void;
  pluginRestart(id: string): void; pluginRemove(id: string): void;
  /** Opens another room. The app starts again with that room's library, shared folder and outputs. */
  roomOpen(id: string): void;
  roomNew(name: string): void; roomRename(id: string, name: string): void;
  /** Takes it off the list. Its files stay. */
  roomRemove(id: string): void;
  /** Asks for a folder and gives the shared rooms in it; `all` is false when it was too big to look through. */
  roomLook(): { rooms: RoomFound[]; all: boolean } | undefined;
  roomJoin(folder: string): void;
  /** Asks for a library folder and makes a room of it. */
  roomFrom(): string | undefined;
  chooseLibrary(): void;
  openLibraryFolder(): void; openLogFolder(): void;
}
export type CommandName = keyof Commands;
