// What only a Mac asks for. Nothing here does anything elsewhere.
import { systemPreferences } from 'electron';
import { MAC } from '../core/platform.ts';
import { askSpaces } from './spaces.ts';

let apart: boolean | undefined;
/**
 * Whether each display has a Space of its own, as a Mac is set at first. A window then shows on one display only, so
 * displays can't share one. It only changes at sign-in, so it is asked once.
 */
export function separateSpaces(): boolean {
  if (!MAC) return false;
  if (apart !== undefined) return apart;
  try { apart = askSpaces(require('koffi')); } catch { apart = true; /* One window for each display always works. */ }
  return apart;
}

/** macOS itself asks the person the first time a camera or a sound input is used. */
export async function mayRecord(types: ('video' | 'audio')[] = ['video']) {
  if (!MAC) return true;
  for (const t of types) if (!(await systemPreferences.askForMediaAccess(t === 'video' ? 'camera' : 'microphone'))) return false;
  return true;
}
