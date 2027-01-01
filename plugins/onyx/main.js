// Runs cuelists in Obsidian Onyx with the Telnet commands its manual lists:
// https://support.obsidiancontrol.com/Content/Onyx_Manual/Networking/Telnet_and_UDP_Commands.htm

/** How long an answer is waited for, and how long the line stays open with nothing to send. */
const WAIT = 3000, QUIET = 60_000;

/** The cuelists in an answer, from lines like "00012 - Walk in". */
export const cuelists = reply => reply.split(/\r?\n/).flatMap(l => { const m = /^\s*0*(\d+)\s*-+\s*(.+?)\s*$/.exec(l); return m && !/^(unknown command|ok)\b/i.test(m[2]) ? [{ id: m[1], title: m[2] }] : []; });

/** @param {import('../stagehand.d.ts').Stagehand} stagehand */
export default function (stagehand) {
  let line, had = '', waiting = [], quiet, lists = [], light = 'gray', note = '';

  const show = () => {
    const { host } = stagehand.settings;
    stagehand.panel([
      { title: 'Onyx', light: host ? light : 'gray', note: host ? note : "Add the lighting computer's address in the settings", buttons: [{ id: 'ask', title: 'Read the cuelists', off: !host }, { id: 'releaseAll', title: 'Release all', confirm: 'Release every cuelist?', off: !host }] },
      ...lists.slice(0, 99).map(l => ({ title: `${l.id}  ${l.title}`, buttons: [{ id: 'go', title: 'Go', value: l.id }, { id: 'release', title: 'Release', value: l.id }] })),
    ]);
  };

  function settle() {
    const s = had; had = '';
    // It greets each new line, which answers nothing.
    if (!/^200 Welcome[^\n]*\r?\n?$/i.test(s)) waiting.shift()?.(s);
  }
  function drop() { const l = line; line = undefined; clearTimeout(quiet); had = ''; l?.then(k => k.close(), () => {}); for (const f of waiting.splice(0)) f(''); }
  /** The line is held open, so that a cue goes out at once. */
  function open() {
    if (line) return line;
    const { host, port } = stagehand.settings, mine = stagehand.connect({ host: host.replace(/^[a-z]+:\/\//i, '').replace(/[/?#].*$/, ''), port, encoding: 'latin1', timeout: WAIT }).then(k => {
      k.onData(d => { if (line !== mine) return; had = (had + d).slice(-200_000); if (/(^|\n)\.\s*$/.test(had) || /^200 Welcome[^\n]*\r?\n?$/i.test(had)) settle(); });
      k.onClose(() => { if (line === mine) drop(); });
      return k;
    });
    return line = mine;
  }
  /** Sends a command and gives its answer, or what had come when the time was up: not every command is answered. */
  async function say(words) {
    if (!stagehand.settings.host) throw new Error("it has no address yet. Add the lighting computer's in its settings.");
    for (let again = false; ; again = true) {
      const mine = open();
      try {
        const k = await mine, answer = new Promise(ok => { const t = setTimeout(() => { const i = waiting.indexOf(f); if (i >= 0) waiting.splice(i, 1); ok(had); }, WAIT), f = s => { clearTimeout(t); ok(s); }; waiting.push(f); });
        clearTimeout(quiet); quiet = setTimeout(drop, QUIET);
        await k.send(words.replace(/[\r\n]+/g, ' ') + '\r\n');
        light = 'green'; note = lists.length ? `${lists.length} cuelists` : 'Connected'; show();
        return await answer;
      } catch (e) {
        if (line === mine) drop();
        // A line that had closed meanwhile is opened once more. One that can't be opened is told.
        if (!again && await mine.then(() => true, () => false)) continue;
        light = 'red'; note = `Couldn't be reached: ${e.message}`; show();
        throw new Error(`Onyx couldn't be reached at ${stagehand.settings.host}, port ${stagehand.settings.port}. Check the address, and that Telnet is turned on in Onyx Manager.`);
      }
    }
  }
  const run = async words => { if (/not found|unknown command/i.test(await say(words))) throw new Error(`Onyx didn't know "${words}".`); };

  async function ask() {
    const reply = await say('QLList'), l = cuelists(reply);
    if (!l.length) { stagehand.log('It answered:', reply.slice(0, 2000) || 'nothing'); note = "Connected, but its cuelists couldn't be read"; show(); return; }
    lists = l; note = `${l.length} cuelists`; stagehand.offer?.('cuelists', l.map(x => ({ id: x.id, title: `${x.id}  ${x.title}` }))); show();
  }

  const does = {
    go: v => `GQL ${v.cuelist}`, goto: v => `GTQ ${v.cuelist},${v.cue}`, pause: v => `PQL ${v.cuelist}`, release: v => `RQL ${v.cuelist}`, level: v => `SQL ${v.cuelist},${Math.round(v.level * 2.55)}`,
    releaseAll: () => 'RAQL', releaseDimmer: () => 'RAQLDF', releaseOverrides: () => 'RAO', releaseBoth: () => 'RAQLO', clear: () => 'CLRCLR', command: v => v.text.trim(),
  };
  for (const [id, words] of Object.entries(does)) stagehand.action(id, async v => { const w = words(v); if (!w) throw new Error('there is no command to send.'); await run(w); });
  stagehand.button('ask', ask); stagehand.button('releaseAll', () => run('RAQL'));
  stagehand.button('go', n => run(`GQL ${n}`)); stagehand.button('release', n => run(`RQL ${n}`));

  // What can't be reached shows on the panel, so it isn't told as well.
  const begin = () => { drop(); lists = []; light = 'gray'; note = ''; show(); if (stagehand.settings.host) ask().catch(() => {}); };
  stagehand.onSettings(begin); begin();
}
