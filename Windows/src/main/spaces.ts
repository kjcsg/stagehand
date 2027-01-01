// What a Mac says about its displays that Electron doesn't pass on.
type Koffi = typeof import('koffi');
/** Asks macOS itself: [NSScreen screensHaveSeparateSpaces]. */
export function askSpaces(koffi: Koffi): boolean {
  koffi.load('/System/Library/Frameworks/AppKit.framework/AppKit');
  const l = koffi.load('/usr/lib/libobjc.A.dylib'), cls = l.func('void *objc_getClass(const char *name)'), sel = l.func('void *sel_registerName(const char *name)'), ask = l.func('objc_msgSend', 'bool', ['void *', 'void *']);
  const screens = cls('NSScreen'); if (!screens) throw new Error('no NSScreen');
  return !!ask(screens, sel('screensHaveSeparateSpaces'));
}

const UTF8 = 0x08000100;
/**
 * Gives the identifier (UUID) macOS has for a display, or nothing. Apple doesn't say how it is made for displays of one
 * make without serial numbers, so two that come out the same are left out (`single`).
 */
export function askNames(koffi: Koffi): (id: number) => string | undefined {
  const cf = koffi.load('/System/Library/Frameworks/CoreFoundation.framework/CoreFoundation'), cs = koffi.load('/System/Library/Frameworks/ColorSync.framework/ColorSync');
  const uuid = cs.func('CGDisplayCreateUUIDFromDisplayID', 'void *', ['uint32_t']), text = cf.func('CFUUIDCreateString', 'void *', ['void *', 'void *']), read = cf.func('CFStringGetCString', 'bool', ['void *', 'void *', 'long', 'uint32_t']), free = cf.func('CFRelease', 'void', ['void *']);
  return id => {
    const u = uuid(id); if (!u) return undefined;
    const t = text(null, u), b = Buffer.alloc(64), ok = !!t && read(t, b, b.length, UTF8);
    if (t) free(t); free(u);
    return ok ? b.toString('latin1').replace(/\0.*$/s, '').toLowerCase() : undefined;
  };
}
