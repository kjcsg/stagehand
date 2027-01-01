// What the Plugins tab shows of the switcher, and the names there are to pick from in macros.

const STYLES = ['Mix', 'Dip', 'Wipe', 'DVE', 'Stinger'], MOST = 20;
const list = o => Object.values(o ?? {}).filter(Boolean), used = l => l.flatMap((x, i) => (x?.isUsed ? [[x, i + 1]] : []));
const name = (state, n) => state.inputs[n]?.longName || `Source ${n}`, press = (id, v) => ({ id: 'do', value: { id, ...v } });
/** The sources a mix effect can show: bit by bit, which ones may. */
const shown = (state, me) => list(state.inputs).filter(x => x.meAvailability & (1 << me)).sort((a, b) => a.inputId - b.inputId);
/** The newer sound mixer counts in hundredths of a decibel, down to -100. */
const hundredths = n => (n === undefined ? undefined : n <= -10_000 ? -Infinity : n / 100);
const decibels = n => (Number.isFinite(n) ? `${n > 0 ? '+' : ''}${n.toFixed(1)} dB` : 'Silent');

/** Every kind of sound mixer as one list. `mix` is 0 for off, 1 for on and 2 for with its picture. */
function sounds(state) {
  const EXTRA = { 1001: 'XLR', 1101: 'AES/EBU', 1201: 'RCA', 1301: 'Mic 1', 1302: 'Mic 2', 1401: 'TRS', 2001: 'Media player 1', 2002: 'Media player 2', 2003: 'Media player 3', 2004: 'Media player 4' };
  const channels = state.audio ? Object.entries(state.audio.channels).map(([n, c]) => [n, c?.gain, c?.mixOption]) : Object.entries(state.fairlight?.inputs ?? {}).flatMap(([n, i]) => { const p = list(i?.sources)[0]?.properties; return p ? [[n, hundredths(p.faderGain), { 1: 0, 2: 1, 4: 2 }[p.mixOption]]] : []; });
  return channels.filter(c => c[1] !== undefined).map(([n, gain, mix]) => ({ n: Number(n), title: state.inputs[n]?.longName ?? EXTRA[n] ?? `Sound ${n}`, gain, mix }));
}

/** What can be picked by name, for each `offers` in plugin.json. */
export function names(state, me) {
  const choices = l => l.map(([id, title]) => ({ id: String(id), title })), count = (l, what) => choices(l.flatMap((x, i) => (x === undefined ? [] : [[i + 1, `${what} ${i + 1}`]])));
  return {
    sources: choices(shown(state, me).map(x => [x.inputId, name(state, x.inputId)])), outputs: choices(list(state.inputs).map(x => [x.inputId, name(state, x.inputId)])),
    keys: count(state.video.mixEffects[me]?.upstreamKeyers ?? [], 'Key'), dsks: count(state.video.downstreamKeyers, 'Downstream key'), auxes: count(state.video.auxilliaries, 'Aux'), players: count(state.media.players, 'Media player'),
    stills: choices(used(state.media.stillPool).map(([x, n]) => [n, `${n}  ${x.fileName || 'Still'}`])), clips: choices(used(state.media.clipPool).map(([x, n]) => [n, `${n}  ${x.name || 'Clip'}`])),
    macros: choices(used(state.macro.macroProperties).map(([x, n]) => [n, x.name || `Macro ${n}`])), sounds: choices(sounds(state).map(x => [x.n, x.title])),
  };
}

export function rows(state, me, settings) {
  const mix = state.video.mixEffects[me], title = state.info.productIdentifier || 'ATEM';
  if (!mix) return [{ title, light: 'amber', note: `Connected, but it has no mix effect ${me + 1}. Change that in the settings.` }];
  const { fadeToBlack: black, transitionPosition: going, transitionProperties: next } = mix, dark = black?.isFullyBlack || black?.inTransition;
  const l = [{
    title, light: dark ? 'red' : 'green', note: dark ? (black.isFullyBlack ? 'Faded to black' : 'Fading') : `${name(state, mix.programInput)} is live`,
    buttons: [{ ...press('cut'), title: 'Cut' }, { ...press('auto'), title: 'Auto', ...(going?.inTransition ? { lit: 'red' } : {}) }, { ...press('black', { to: 'toggle' }), title: dark ? 'Back from black' : 'Fade to black', ...(dark ? { lit: 'red' } : { confirm: 'Fade the program to black?' }) }],
  }];
  if (settings.sources) {
    const sources = shown(state, me).slice(0, MOST), each = (id, now, lit) => sources.map(x => ({ ...press(id, { source: x.inputId }), title: x.shortName || name(state, x.inputId), ...(x.inputId === now ? { lit } : {}) }));
    const has = [true, true, true, state.info.capabilities?.DVEs, state.info.capabilities?.stingers], parts = next?.nextSelection ?? [1], what = { background: parts.includes(1), ...Object.fromEntries([1, 2, 3, 4].map(n => [`key${n}`, parts.includes(1 << n)])) };
    l.push({ title: 'Program', note: name(state, mix.programInput), buttons: each('program', mix.programInput, 'red') }, { title: 'Preview', note: name(state, mix.previewInput), buttons: each('preview', mix.previewInput, 'green') });
    l.push({ title: 'Next transition', buttons: [
      ...STYLES.flatMap((t, i) => (has[i] ? [{ ...press('style', { style: String(i), frames: 0 }), title: t, ...(next?.nextStyle === i ? { lit: 'amber' } : {}) }] : [])),
      // The last one can't be taken out: a transition changes something.
      ...[['background', 'Background'], ...mix.upstreamKeyers.flatMap((k, i) => (k ? [[`key${i + 1}`, `Key ${i + 1}`]] : []))].map(([id, t]) => ({ ...press('changes', { ...what, [id]: !what[id] }), title: t, off: what[id] && parts.length === 1, ...(what[id] ? { lit: 'amber' } : {}) })),
    ] });
  }
  if (settings.keys) {
    for (const [i, k] of mix.upstreamKeyers.entries()) if (k) l.push({ title: `Key ${i + 1}`, light: k.onAir ? 'red' : 'gray', note: `${name(state, k.fillSource)}${k.onAir ? ', on air' : ''}`, buttons: [{ ...press('usk', { key: i + 1, to: k.onAir ? 'off' : 'on' }), title: 'On air', ...(k.onAir ? { lit: 'red' } : {}) }] });
    for (const [i, k] of state.video.downstreamKeyers.entries()) if (k) {
      const to = k.onAir ? 'off' : 'on';
      l.push({ title: `Downstream key ${i + 1}`, light: k.onAir ? 'red' : 'gray', note: `${k.sources ? name(state, k.sources.fillSource) : ''}${k.inTransition ? ', fading' : k.onAir ? ', on air' : ''}`, buttons: [
        { ...press('dsk', { key: i + 1, to, how: 'cut' }), title: 'On air', ...(k.onAir ? { lit: 'red' } : {}) }, { ...press('dsk', { key: i + 1, to, how: 'auto' }), title: k.onAir ? 'Fade off' : 'Fade on', off: k.inTransition },
        { ...press('dskTie', { key: i + 1, to: k.properties?.tie ? 'off' : 'on' }), title: 'Tie', ...(k.properties?.tie ? { lit: 'amber' } : {}) },
      ] });
    }
  }
  if (settings.auxes) for (const [i, now] of state.video.auxilliaries.entries()) if (now !== undefined) {
    const can = list(state.inputs).filter(x => x.sourceAvailability & 1).slice(0, MOST);
    l.push({ title: `Aux ${i + 1}`, note: name(state, now), buttons: can.map(x => ({ ...press('aux', { aux: i + 1, source: x.inputId }), title: x.shortName || name(state, x.inputId), ...(x.inputId === now ? { lit: 'amber' } : {}) })) });
  }
  if (settings.media) for (const [i, p] of state.media.players.entries()) if (p) {
    const still = p.sourceType === 1, stills = used(state.media.stillPool), clips = used(state.media.clipPool), now = still ? state.media.stillPool[p.stillIndex]?.fileName : state.media.clipPool[p.clipIndex]?.name;
    l.push({ title: `Media player ${i + 1}`, note: now || 'Empty', buttons: [
      ...(still ? [] : [{ ...press('play', { player: i + 1, to: p.playing ? 'stop' : 'play', loop: p.loop }), title: p.playing ? 'Stop' : 'Play', ...(p.playing ? { lit: 'green' } : {}) }]),
      ...clips.map(([x, n]) => ({ ...press('clip', { player: i + 1, clip: n }), title: x.name || `Clip ${n}`, ...(!still && p.clipIndex === n - 1 ? { lit: 'amber' } : {}) })), ...stills.map(([x, n]) => ({ ...press('still', { player: i + 1, still: n }), title: x.fileName || `Still ${n}`, ...(still && p.stillIndex === n - 1 ? { lit: 'amber' } : {}) })),
    ].slice(0, MOST) });
  }
  if (settings.macros) {
    const all = used(state.macro.macroProperties), { isRunning, isWaiting, macroIndex } = state.macro.macroPlayer;
    for (let i = 0; i < all.length; i += MOST) l.push({ title: i ? '' : 'ATEM macros', buttons: all.slice(i, i + MOST).map(([x, n]) => ({ ...press('macro', { macro: n, loop: false }), title: x.name || `Macro ${n}`, ...((isRunning || isWaiting) && macroIndex === n - 1 ? { lit: 'amber' } : {}) })) });
    if (isRunning || isWaiting) l.push({ title: isWaiting ? 'The macro is waiting' : 'A macro is running', buttons: [...(isWaiting ? [{ ...press('macroGo', { to: 'go' }), title: 'Go on' }] : []), { ...press('macroGo', { to: 'stop' }), title: 'Stop' }] });
  }
  if (settings.sound) {
    const gain = state.audio ? state.audio.master?.gain : hundredths(state.fairlight?.master?.properties?.faderGain), by = (level, n) => Math.max(-60, Math.min(6, (Number.isFinite(level) ? level : -60) + n));
    if (gain !== undefined) l.push({ title: 'Program sound', note: decibels(gain), buttons: [{ ...press('master', { level: by(gain, -1) }), title: '−' }, { ...press('master', { level: by(gain, 1) }), title: '+' }] });
    for (const s of sounds(state)) l.push({ title: s.title, note: decibels(s.gain), buttons: [...['Off', 'On', 'With picture'].map((t, i) => ({ ...press('sound', { channel: s.n, to: ['off', 'on', 'follow'][i] }), title: t, ...(s.mix === i ? { lit: i ? 'green' : 'amber' } : {}) })), { ...press('level', { channel: s.n, level: by(s.gain, -1) }), title: '−' }, { ...press('level', { channel: s.n, level: by(s.gain, 1) }), title: '+' }] });
  }
  if (state.recording?.status !== undefined) l.push({ title: 'Recording', buttons: [{ ...press('record', { to: 'start' }), title: 'Start' }, { ...press('record', { to: 'stop' }), title: 'Stop', confirm: 'Stop recording?' }] });
  if (state.streaming?.status !== undefined) l.push({ title: 'Streaming', buttons: [{ ...press('stream', { to: 'start' }), title: 'Start', confirm: 'Start streaming?' }, { ...press('stream', { to: 'stop' }), title: 'Stop', confirm: 'Stop streaming?' }] });
  return l;
}
