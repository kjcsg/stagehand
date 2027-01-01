// Whether this Mac gives each display a Space of its own.
type Koffi = typeof import('koffi');
/** Asks macOS itself: [NSScreen screensHaveSeparateSpaces]. */
export function askSpaces(koffi: Koffi): boolean {
  koffi.load('/System/Library/Frameworks/AppKit.framework/AppKit');
  const l = koffi.load('/usr/lib/libobjc.A.dylib'), cls = l.func('void *objc_getClass(const char *name)'), sel = l.func('void *sel_registerName(const char *name)'), ask = l.func('objc_msgSend', 'bool', ['void *', 'void *']);
  const screens = cls('NSScreen'); if (!screens) throw new Error('no NSScreen');
  return !!ask(screens, sel('screensHaveSeparateSpaces'));
}
