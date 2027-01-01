// A pretend ATEM Production Studio 4K for tests: one mix effect, one key without a DVE, two downstream keys, one aux, two
// media players with stills, and the older sound mixer. It answers as the atem-connection library expects one to.
import dgram from 'node:dgram';

const u8 = n => [n & 255], u16 = n => [(n >> 8) & 255, n & 255], words = (t, n) => [...Buffer.from(t.padEnd(n, '\0').slice(0, n), 'latin1')];
const command = (name, data) => { const d = Buffer.from(data), b = Buffer.alloc(8 + Math.ceil(d.length / 4) * 4); b.writeUInt16BE(b.length, 0); b.write(name, 4, 'latin1'); d.copy(b, 8); return b; };

export async function pretendAtem({ drop = 0 } = {}) {
  const k = dgram.createSocket('udp4'), heard = [], unsent = new Map(); let to, session = 0, id = 0, count = 0, quiet = false;
  const s = { program: 1, preview: 2, style: 0, parts: 1, key: 0, dsk: [0, 0], tie: [0, 0], aux: 10010, black: 0, mix: 0, still: [0, 1], gain: 32768, run: 0 };
  const INPUTS = [[0, 'Black', 'BLK'], [1, 'Camera 1', 'CAM1'], [2, 'Camera 2', 'CAM2'], [3, 'Stagehand fill', 'FILL'], [4, 'Stagehand key', 'KEY'], [1000, 'Color bars', 'BARS'], [2001, 'Color 1', 'COL1'], [3010, 'Media Player 1', 'MP1'], [10010, 'Program', 'PGM', 1, 0], [10011, 'Preview', 'PVW', 1, 0]];
  const is = {
    program: () => command('PrgI', [0, 0, ...u16(s.program)]), preview: () => command('PrvI', [0, 0, ...u16(s.preview)]), key: () => command('KeOn', [0, 0, s.key, 0]), black: () => command('FtbS', [0, s.black, 0, 0]),
    style: () => command('TrSS', [0, s.style, s.parts, s.style, s.parts]), dsk: i => command('DskS', [i, s.dsk[i], 0, 0, 0, 0]), tie: i => command('DskP', [i, s.tie[i], 25, 0, ...u16(500), ...u16(700), 0, 0, ...Array(8).fill(0)]),
    aux: () => command('AuxS', [0, 0, ...u16(s.aux)]), still: i => command('MPCE', [i, 1, s.still[i], 0]), sound: () => command('AMIP', [...u16(1), 0, 0, 0, 0, ...u16(1), s.mix, 0, ...u16(s.gain), 0, 0, 0, 0]), run: () => command('MRPr', [s.run, 0, 0, 0]),
  };
  const packet = (flags, n, body = Buffer.alloc(0), ack = 0) => { const h = Buffer.alloc(12); h.writeUInt16BE((flags << 11) | (12 + body.length), 0); h.writeUInt16BE(session, 2); h.writeUInt16BE(ack, 4); h.writeUInt16BE(n, 10); return Buffer.concat([h, body]); };
  const post = b => to && k.send(b, to.port, to.address), tell = (...l) => { const n = ++id, b = packet(1, n, Buffer.concat(l)); unsent.set(n, b); if (!(drop && ++count % drop === 0)) post(b); };
  const all = () => {
    tell(command('_ver', [...u16(2), ...u16(30)]), command('_pin', [...words('ATEM Production Studio 4K', 40), 4, 0, 0, 0]), command('_top', [1, 20, 2, 1, 0, 2, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]), command('_MeC', [0, 1, 0, 0]), command('_AMC', [12, 1, 0, 0]), command('_MAC', [100, 0, 0, 0]), command('_mpl', [20, 0, 0, 0]));
    for (const [n, long, short, can = 255, me = 1] of INPUTS) tell(command('InPr', [...u16(n), ...words(long, 20), ...words(short, 4), 1, 0, ...u16(1), ...u16(1), 0, 0, can, me]));
    tell(is.program(), is.preview(), is.style(), command('TrPs', [0, 0, 0, 0, 0, 0]), is.black(), command('KeBP', [0, 0, 0, 0, 0, 0, ...u16(1), ...u16(1), 0, 0, ...Array(8).fill(0)]), is.key());
    for (const i of [0, 1]) tell(command('DskB', [i, 0, ...u16(3), ...u16(4)]), is.tie(i), is.dsk(i), is.still(i));
    tell(is.aux(), command('MPfe', [0, 0, ...u16(0), 1, ...Array(16).fill(1), 0, 0, 4, ...words('Logo', 4)]), command('MPfe', [0, 0, ...u16(1), 1, ...Array(16).fill(2), 0, 0, 7, ...words('Welcome', 8)]), command('MPrp', [0, 2, 1, 0, 0, 7, 0, 0, ...words('Walk in', 8)]), is.run(), is.sound(), command('AMMO', [...u16(32768), 0, 0, 0, 0, 0, 0]), command('InCm', [1, 0, 0, 0]));
  };
  const does = {
    CPgI: d => { s.program = d.readUInt16BE(2); return [is.program()]; }, CPvI: d => { s.preview = d.readUInt16BE(2); return [is.preview()]; },
    DCut: () => { [s.program, s.preview] = [s.preview, s.program]; return [is.program(), is.preview()]; }, DAut: () => does.DCut(), FtbA: () => { s.black ^= 1; return [is.black()]; },
    CKOn: d => { s.key = d[2]; return [is.key()]; }, CDsL: d => { s.dsk[d[0]] = d[1]; return [is.dsk(d[0])]; }, DDsA: d => { const i = d.length > 4 ? d[1] : d[0]; s.dsk[i] ^= 1; return [is.dsk(i)]; }, CDsT: d => { s.tie[d[0]] = d[1]; return [is.tie(d[0])]; },
    CAuS: d => { s.aux = d.readUInt16BE(2); return [is.aux()]; }, CTTp: d => { if (d[0] & 1) s.style = d[2]; if (d[0] & 2) s.parts = d[3]; return [is.style()]; }, MPSS: d => { if (d[0] & 2) s.still[d[1]] = d[3]; return [is.still(d[1])]; },
    CAMI: d => { if (d[0] & 1) s.mix = d[4]; if (d[0] & 2) s.gain = d.readUInt16BE(6); return [is.sound()]; }, MAct: d => { s.run = d[2] === 0 ? 1 : 0; return [is.run()]; },
  };
  k.on('message', (b, from) => {
    if (quiet) return; const flags = b[0] >> 3, n = b.readUInt16BE(10);
    if (flags & 2) { to = from; session = 0x8001 + (session & 15); id = 0; unsent.clear(); return post(packet(2, 0, Buffer.from([2, 0, 0, 1, 0, 0, 0, 0]))); }
    if (flags & 16) { const a = b.readUInt16BE(4); if (!id) all(); for (const x of unsent.keys()) if (x <= a) unsent.delete(x); }
    if (flags & 1) { post(packet(16, 0, undefined, n)); const answers = []; for (let c = b.subarray(12); c.length >= 8; c = c.subarray(c.readUInt16BE(0))) { const name = c.toString('latin1', 4, 8), d = Buffer.from(c.subarray(8, c.readUInt16BE(0))); heard.push([name, d.toString('hex')]); answers.push(...(does[name]?.(d) ?? [])); } if (answers.length) tell(...answers); }
  });
  // It asks whether anyone is still there, and sends again what wasn't heard.
  const t = setInterval(() => { if (!to || quiet || !id) return; for (const b of unsent.values()) post(b); tell(); }, 100);
  await new Promise(ok => k.bind(9910, '127.0.0.1', ok));
  return { s, heard, sleep(on) { quiet = on; }, close() { clearInterval(t); k.close(); } };
}
