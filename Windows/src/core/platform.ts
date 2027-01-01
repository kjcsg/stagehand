// What differs between Windows and a Mac, in one place, so both are built from the same source. It is used by the main
// process and by the windows, which have no `process`.
export const MAC = typeof process !== 'undefined' && process.platform ? process.platform === 'darwin' : typeof navigator !== 'undefined' && /^Mac/.test(navigator.platform);

interface Keys { ctrlKey: boolean; metaKey: boolean; altKey: boolean }
/** The key for shortcuts and for picking several: Ctrl, or Command on a Mac. */
export const command = (e: Pick<Keys, 'ctrlKey' | 'metaKey'>, mac = MAC) => (mac ? e.metaKey : e.ctrlKey);
/** The key that copies what is dragged: Ctrl, or Option on a Mac. */
export const copies = (e: Pick<Keys, 'ctrlKey' | 'altKey'>, mac = MAC) => (mac ? e.altKey : e.ctrlKey);
export const CTRL = MAC ? 'Cmd' : 'Ctrl', ALT = MAC ? 'Option' : 'Alt', SYSTEM = MAC ? 'macOS' : 'Windows', BIN = MAC ? 'Trash' : 'Recycle Bin';

/** Help written for Windows, with a Mac's keys and names. */
export function forMac(t: string) {
  return t.replace(/holding Ctrl copies/g, 'holding Option copies').replace(/hold Ctrl to copy/g, 'hold Option to copy').replace(/Ctrl\+Y does it again/g, 'Shift+Cmd+Z does it again')
    .replace(/\bCtrl\b/g, 'Cmd').replace(/\bAlt\b/g, 'Option').replace(/a file from Windows/g, 'a file from Finder').replace(/F1 clears everything/g, 'F1 (with fn held on most Mac keyboards) clears everything');
}
export const forHere = (t: string) => (MAC ? forMac(t) : t);

const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)(\..*)?$/i;
/** A file name every computer that shares the library can hold, with accented letters written one way. A Mac takes names that Windows can't. */
export function safeName(name: string) {
  const n = name.normalize('NFC').replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-').replace(/^\.+/, '').replace(/[. ]+$/, '').trim() || 'Untitled';
  return RESERVED.test(n) ? '_' + n : n;
}
/** The same for a path inside the Media folder. */
export const safePath = (rel: string) => rel.split('/').map(safeName).join('/');
/** Two names for one file, on disks that ignore case and how accents are written. */
export const sameFile = (a: string, b: string) => a.normalize('NFC').toLowerCase() === b.normalize('NFC').toLowerCase();
