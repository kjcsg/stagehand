// What the operator window can ask of the main process, and what it is sent.
import type * as M from './model.ts';
import type { Cue, LiveState } from './live.ts';

export interface DisplayInfo { id: number; name: string; width: number; height: number; primary: boolean; operator: boolean }
/** Where a screen goes on this computer. Kept on this computer, not in the library, so a Mac's own outputs stay as they are. */
export type Output = { kind: 'none' } | { kind: 'window' } | { kind: 'display'; id: number; name: string; width: number; height: number };
export interface OutputState { screenID: string; output: Output; open: boolean; note?: string }

export interface AppState {
  show: M.ShowConfig; presentations: M.Presentation[]; live: LiveState;
  displays: DisplayInfo[]; outputs: OutputState[]; outputsOn: boolean; audibleScreen?: string;
  library: { path: string; readOnly: boolean; problems: string[]; unsaved: boolean }; canUndo: boolean; canRedo: boolean; version: string;
}
/** A change to part of the state; presentations come one at a time. */
export type Patch = Partial<Omit<AppState, 'presentations'>> & { presentations?: M.Presentation[]; presentation?: M.Presentation; deleted?: string; menu?: string };

export interface Commands {
  state(): AppState;
  perform(a: M.Action): void;
  focus(c?: Cue): void;
  update(p: M.Presentation): void;
  remove(id: string): void;
  editShow(patch: Partial<M.ShowConfig>): void;
  undo(): void;
  redo(): void;
  setOutput(screenID: string, o: Output): void;
  setOutputsOn(on: boolean): void;
  importSongs(): { added: string[]; failed: string[] } | undefined;
  addMedia(): M.MediaRef[];
  /** Files dropped on the window. */
  addFiles(paths: string[]): { added: string[]; failed: string[]; media: M.MediaRef[] };
  scripture(reference: string, numbers: boolean): M.Presentation;
  chooseLibrary(): void;
  openLibraryFolder(): void;
}
export type CommandName = keyof Commands;
