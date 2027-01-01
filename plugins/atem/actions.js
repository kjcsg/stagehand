// What each action in plugin.json does. An ATEM says nothing when it is asked for what it doesn't have, so that is looked
// up first and told.

const thousand = percent => Math.round(percent * 10), tenThousand = percent => Math.round(percent * 100), exact = n => Math.round(n * 1000);
const turn = (to, now) => (to === 'toggle' ? !now : to === 'on');
/** The newer sound mixer counts in hundredths of a decibel, and has an end to them. */
const hundredths = gain => Math.max(-10_000, Math.round(gain * 100));
const decibels = level => (level <= -60 ? -Infinity : level);

/** `on` gives the switcher, or throws when it isn't there, and the mix effect to run. */
export function actions(on) {
  const state = () => on.atem.state, mix = () => state().video.mixEffects[on.me] ?? missing(`mix effect ${on.me + 1}`);
  const missing = what => { throw new Error(`this ATEM has no ${what}.`); };
  const source = n => { if (!state().inputs[n]) missing(`source ${n}`); return n; };
  const key = n => mix().upstreamKeyers[n - 1] ?? missing(`upstream key ${n}`), dsk = n => state().video.downstreamKeyers[n - 1] ?? missing(`downstream key ${n}`);
  const player = n => { if (!state().media.players[n - 1]) missing(`media player ${n}`); return n - 1; };
  const flies = n => { const k = key(n); if (!k.canFlyKey) missing('DVE for that key'); return k; };

  /** Older models have one kind of sound mixer, and newer ones another. */
  function sound(n, props) {
    const { audio, fairlight } = state();
    if (audio) { if (!audio.channels[n]) missing(`sound ${n}`); return on.atem.setClassicAudioMixerInputProps(n, props); }
    const input = fairlight?.inputs[n]; if (!input) missing(`sound ${n}`);
    const { gain, mixOption, balance } = props, p = { ...(gain !== undefined ? { faderGain: hundredths(gain) } : {}), ...(mixOption !== undefined ? { mixOption: [1, 2, 4][mixOption] } : {}), ...(balance !== undefined ? { balance: balance * 200 } : {}) };
    return Promise.all(Object.keys(input.sources).map(s => on.atem.setFairlightAudioMixerSourceProps(n, s, p)));
  }
  const master = (classic, newer) => (state().audio ? on.atem.setClassicAudioMixerMasterProps(classic) : state().fairlight ? on.atem.setFairlightAudioMixerMasterProps(newer) : missing('sound mixer'));

  return {
    async take({ source: n }) { mix(); await on.atem.changePreviewInput(source(n), on.me); await on.atem.autoTransition(on.me); },
    program: ({ source: n }) => { mix(); return on.atem.changeProgramInput(source(n), on.me); },
    preview: ({ source: n }) => { mix(); return on.atem.changePreviewInput(source(n), on.me); },
    cut: () => { mix(); return on.atem.cut(on.me); }, auto: () => { mix(); return on.atem.autoTransition(on.me); },
    black: ({ to }) => {
      const b = mix().fadeToBlack ?? missing('fade to black');
      // It only knows "the other way", so one already there, or on its way, is left alone.
      if (to !== 'toggle' && (b.isFullyBlack || b.inTransition) === (to === 'black')) return undefined;
      return on.atem.fadeToBlack(on.me);
    },
    blackRate: ({ frames }) => { mix(); return on.atem.setFadeToBlackRate(frames, on.me); },
    async style({ style, frames }) {
      const t = mix().transitionSettings, n = Number(style), c = state().info.capabilities, a = on.atem;
      if (n === 3 && !c?.DVEs) missing('DVE'); if (n === 4 && !c?.stingers) missing('stinger');
      await a.setTransitionStyle({ nextStyle: n }, on.me);
      if (!frames) return;
      if (n === 0) await a.setMixTransitionSettings({ rate: frames }, on.me); else if (n === 1) await a.setDipTransitionSettings({ rate: frames }, on.me); else if (n === 2) await a.setWipeTransitionSettings({ rate: frames }, on.me);
      else if (n === 3) await a.setDVETransitionSettings({ rate: frames }, on.me); else if (t.stinger) await a.setStingerTransitionSettings({ mixRate: frames }, on.me);
    },
    changes: v => {
      const l = [...(v.background ? [1] : []), ...[1, 2, 3, 4].flatMap(n => (v[`key${n}`] && key(n) ? [1 << n] : []))];
      if (!l.length) throw new Error('a transition has to change something.');
      return on.atem.setTransitionStyle({ nextSelection: l }, on.me);
    },
    dip: ({ source: n }) => { mix(); return on.atem.setDipTransitionSettings({ input: source(n) }, on.me); },
    wipe: v => { mix(); return on.atem.setWipeTransitionSettings({ pattern: Number(v.pattern), borderSoftness: tenThousand(v.softness), borderWidth: tenThousand(v.border), borderInput: source(v.source), reverseDirection: v.reverse, flipFlop: v.flipflop }, on.me); },
    tryIt: ({ on: yes }) => { mix(); return on.atem.previewTransition(yes, on.me); },
    bar: ({ position }) => { mix(); return on.atem.setTransitionPosition(tenThousand(position), on.me); },

    dsk: ({ key: n, to, how }) => {
      const k = dsk(n), want = turn(to, k.onAir);
      // While it fades it counts as on air either way, so a fade that is going on is left to finish.
      if (how === 'cut') return on.atem.setDownstreamKeyOnAir(want, n - 1);
      return k.onAir === want || k.inTransition ? undefined : on.atem.autoDownstreamKey(n - 1);
    },
    dskTie: ({ key: n, to }) => on.atem.setDownstreamKeyTie(turn(to, dsk(n).properties?.tie), n - 1),
    dskRate: ({ key: n, frames }) => { dsk(n); return on.atem.setDownstreamKeyRate(frames, n - 1); },
    async dskSource({ key: n, fill, cut }) { dsk(n); await on.atem.setDownstreamKeyFillSource(source(fill), n - 1); await on.atem.setDownstreamKeyCutSource(source(cut), n - 1); },
    dskLuma: v => { dsk(v.key); return on.atem.setDownstreamKeyGeneralProperties({ preMultiply: v.premultiplied, clip: thousand(v.clip), gain: thousand(v.gain), invert: v.invert }, v.key - 1); },
    dskMask: v => { dsk(v.key); return on.atem.setDownstreamKeyMaskSettings({ enabled: v.on, top: exact(v.top), bottom: exact(v.bottom), left: exact(v.left), right: exact(v.right) }, v.key - 1); },

    usk: ({ key: n, to }) => on.atem.setUpstreamKeyerOnAir(turn(to, key(n).onAir), on.me, n - 1),
    async uskSource({ key: n, fill, cut }) { key(n); await on.atem.setUpstreamKeyerFillSource(source(fill), on.me, n - 1); await on.atem.setUpstreamKeyerCutSource(source(cut), on.me, n - 1); },
    uskKind: ({ key: n, kind }) => { if (kind === '3') flies(n); else key(n); return on.atem.setUpstreamKeyerType({ mixEffectKeyType: Number(kind) }, on.me, n - 1); },
    uskLuma: v => { key(v.key); return on.atem.setUpstreamKeyerLumaSettings({ preMultiplied: v.premultiplied, clip: thousand(v.clip), gain: thousand(v.gain), invert: v.invert }, on.me, v.key - 1); },
    uskChroma: v => { key(v.key); if (state().info.capabilities?.advancedChromaKeyers) throw new Error('this ATEM has the newer chroma key. Set that in ATEM Software Control, as a macro.'); return on.atem.setUpstreamKeyerChromaSettings({ hue: thousand(v.hue), gain: thousand(v.gain), ySuppress: thousand(v.suppress), lift: thousand(v.lift), narrow: v.narrow }, on.me, v.key - 1); },
    uskShape: v => { key(v.key); return on.atem.setUpstreamKeyerPatternSettings({ style: Number(v.pattern), size: tenThousand(v.size), symmetry: tenThousand(v.symmetry), softness: tenThousand(v.softness), positionX: Math.round(v.x * 10_000), positionY: Math.round(v.y * 10_000), invert: v.invert }, on.me, v.key - 1); },
    uskMask: v => { key(v.key); return on.atem.setUpstreamKeyerMaskSettings({ maskEnabled: v.on, maskTop: exact(v.top), maskBottom: exact(v.bottom), maskLeft: exact(v.left), maskRight: exact(v.right) }, on.me, v.key - 1); },
    uskPlace: v => { flies(v.key); return on.atem.setUpstreamKeyerDVESettings({ sizeX: thousand(v.width), sizeY: thousand(v.height), positionX: exact(v.x), positionY: exact(v.y), rotation: thousand(v.turn) }, on.me, v.key - 1); },
    uskFly: ({ key: n, place }) => { flies(n); return on.atem.runUpstreamKeyerFlyKeyTo(on.me, n - 1, Number(place)); },
    uskStore: ({ key: n, place }) => { flies(n); return on.atem.storeUpstreamKeyerFlyKeyKeyframe(on.me, n - 1, Number(place)); },

    aux: ({ aux, source: n }) => { if (state().video.auxilliaries[aux - 1] === undefined) missing(`aux ${aux}`); return on.atem.setAuxSource(source(n), aux - 1); },
    color: v => on.atem.setColorGeneratorColour({ hue: thousand(v.hue), saturation: thousand(v.saturation), luma: thousand(v.brightness) }, Number(v.which)),
    still: ({ player: p, still }) => { const at = player(p); if (!state().media.stillPool[still - 1]?.isUsed) throw new Error(`there is no still in place ${still}.`); return on.atem.setMediaPlayerSource({ sourceType: 1, stillIndex: still - 1 }, at); },
    clip: ({ player: p, clip }) => { const at = player(p); if (!state().media.clipPool[clip - 1]) missing(`clip ${clip}`); return on.atem.setMediaPlayerSource({ sourceType: 2, clipIndex: clip - 1 }, at); },
    play: ({ player: p, to, loop }) => { const at = player(p); if (!state().media.clipPool.length) missing('clips, only stills'); return on.atem.setMediaPlayerSettings(to === 'start' ? { atBeginning: true } : { playing: to === 'play', loop }, at); },
    capture: () => on.atem.captureMediaPoolStill(),

    async macro({ macro, loop }) { if (!state().macro.macroProperties[macro - 1]?.isUsed) throw new Error(`there is no macro in place ${macro} of the ATEM.`); await on.atem.macroSetLoop(loop); await on.atem.macroRun(macro - 1); },
    macroGo: ({ to }) => (to === 'go' ? on.atem.macroContinue() : on.atem.macroStop()),

    sound: ({ channel, to }) => sound(channel, { mixOption: ['off', 'on', 'follow'].indexOf(to) }), level: ({ channel, level }) => sound(channel, { gain: decibels(level) }), balance: ({ channel, balance }) => sound(channel, { balance }),
    master: ({ level }) => master({ gain: decibels(level) }, { faderGain: hundredths(decibels(level)) }), fadesWithBlack: ({ on: yes }) => master({ followFadeToBlack: yes }, { followFadeToBlack: yes }),

    window: ({ view, window, source: n }) => { if (!state().settings.multiViewers[view - 1]?.windows[window - 1]) missing(`window ${window} on multiview ${view}`); return on.atem.setMultiViewerWindowSource(source(n), view - 1, window - 1); },
    rename: ({ source: n, long, short }) => { source(n); return on.atem.setInputSettings({ ...(long.trim() ? { longName: long.trim().slice(0, 20) } : {}), ...(short.trim() ? { shortName: short.trim().slice(0, 4) } : {}) }, n); },
    box: v => { if (!state().info.capabilities?.superSources) missing('SuperSource'); return on.atem.setSuperSourceBoxSettings({ enabled: v.on, source: source(v.source), size: thousand(v.size), x: Math.round(v.x * 100), y: Math.round(v.y * 100) }, v.box - 1); },
    record: ({ to }) => { if (!state().recording) missing('recorder'); return to === 'start' ? on.atem.startRecording() : to === 'stop' ? on.atem.stopRecording() : on.atem.switchRecordingDisk(); },
    stream: ({ to }) => { if (!state().streaming) missing('streaming'); return to === 'start' ? on.atem.startStreaming() : on.atem.stopStreaming(); },
    keep: () => on.atem.saveStartupState(),
  };
}
