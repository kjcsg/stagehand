// Open Sound Control messages: an address and a few values, as bytes. Text and numbers are padded to four bytes.
export interface OscMessage { address: string; args: (string | number | boolean | null)[] }

export function encodeOSC(address: string, args: string[] = []): Uint8Array {
  const out: number[] = [], text = (s: string) => { out.push(...new TextEncoder().encode(s), 0); while (out.length % 4) out.push(0); };
  const word = (f: (v: DataView) => void) => { const v = new DataView(new ArrayBuffer(4)); f(v); out.push(...new Uint8Array(v.buffer)); };
  // What is typed goes as a whole number when it is one, then as a decimal, then as words.
  const typed = args.map(a => { const t = a.trim(), n = Number(t); return /^[-+]?\d+$/.test(t) && Math.abs(n) < 2 ** 31 ? { tag: 'i', n } : /^[-+]?(\d+\.?\d*|\.\d+)$/.test(t) ? { tag: 'f', n } : { tag: 's', s: a }; });
  text(address.startsWith('/') ? address : `/${address}`);
  text(',' + typed.map(t => t.tag).join(''));
  for (const t of typed) if (t.tag === 's') text(t.s!); else word(v => (t.tag === 'i' ? v.setInt32(0, t.n!) : v.setFloat32(0, t.n!)));
  return Uint8Array.from(out);
}

/** Every message in a packet, with bundles opened. What can't be read is left out. */
export function decodeOSC(b: Uint8Array, depth = 0): OscMessage[] {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength); let i = 0;
  if (!b.length || depth > 7) return [];
  const text = () => { const end = b.indexOf(0, i); if (i >= b.length || end < 0) throw new Error(); const s = new TextDecoder().decode(b.subarray(i, end)); i = (end + 4) & ~3; return s; };
  if (b.length >= 16 && new TextDecoder().decode(b.subarray(0, 8)) === '#bundle\0') {
    const out: OscMessage[] = [];
    for (i = 16; i + 4 <= b.length;) { const n = v.getUint32(i); i += 4; if (!n || i + n > b.length) break; out.push(...decodeOSC(b.subarray(i, i + n), depth + 1)); i += n; }
    return out;
  }
  let address = '';
  const args: OscMessage['args'] = [];
  try {
    address = text();
    if (!address.startsWith('/')) return [];
    if (i >= b.length) return [{ address, args }];
    const tags = text();
    if (tags.startsWith(',')) for (const t of tags.slice(1)) switch (t) {
      case 'i': case 'r': case 'm': args.push(v.getInt32(i)); i += 4; break;
      case 'f': args.push(v.getFloat32(i)); i += 4; break;
      case 'h': case 't': args.push(Number(v.getBigInt64(i))); i += 8; break;
      case 'd': args.push(v.getFloat64(i)); i += 8; break;
      case 's': case 'S': args.push(text()); break;
      case 'c': args.push(String.fromCodePoint(v.getUint32(i))); i += 4; break;
      case 'b': i += 4 + ((v.getUint32(i) + 3) & ~3); break;
      case 'T': args.push(true); break; case 'F': args.push(false); break;
      case 'N': case 'I': args.push(null); break;
    }
  } catch { /* cut short: what came before is still good */ }
  return address ? [{ address, args }] : [];
}

/** The text commands to try for a message, best first: /look/Worship is "look Worship", /slide 3 is "slide 3". */
export function oscCommands(m: OscMessage): string[] {
  const parts = m.address.split('/').filter(Boolean).map(p => { try { return decodeURIComponent(p); } catch { return p; } });
  if (['cuescreens', 'cuescreen', 'screen', 'screens', 'presenter'].includes(parts[0]?.toLowerCase())) parts.shift();
  if (!parts.length) return [];
  const base = parts.join(' '), args = m.args.map(a => (a === true ? '1' : a === false ? '0' : a === null ? '' : typeof a === 'number' ? String(Math.round(a * 1e4) / 1e4) : a)).filter(Boolean).join(' '), bases = base.includes('_') ? [base, base.replaceAll('_', ' ')] : [base];
  return bases.flatMap(b => (args ? [`${b} ${args}`, b] : [b]));
}
/** Buttons send 1 when pressed and 0 when let go; letting go does nothing. */
export const isRelease = (m: OscMessage) => m.args.length > 0 && m.args.every(a => a === 0 || a === false);
