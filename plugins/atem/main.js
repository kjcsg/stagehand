// Runs a Blackmagic ATEM switcher. Blackmagic doesn't publish how ATEMs talk over the network, so that part is the
// atem-connection library, which others worked out and share: https://github.com/Sofie-Automation/sofie-atem-connection
// It is in library.js, made by ../atem-library.mjs.
import { actions } from './actions.js';
import { Atem, useSockets } from './library.js';
import { names, rows } from './panel.js';

const PORT = 9910;

/** @param {import('../stagehand.d.ts').Stagehand} stagehand */
export default function (stagehand) {
  useSockets((host, port) => stagehand.datagrams({ host, port }));
  let atem, up = false, offered = '', waiting;
  const me = () => stagehand.settings.me - 1;

  function show() {
    const { settings } = stagehand, state = up ? atem.state : undefined;
    if (!state) return stagehand.panel([{ title: 'ATEM', light: settings.host ? 'red' : 'gray', note: settings.host ? `Nothing answers at ${settings.host} yet. Still trying.` : 'Add its address in the settings' }]);
    stagehand.panel(rows(state, me(), settings));
    const l = names(state, me()), text = JSON.stringify(l);
    if (text !== offered) { offered = text; for (const [name, choices] of Object.entries(l)) stagehand.offer(name, choices); }
  }
  /** It tells of each thing by itself, and many at once. */
  const soon = () => { waiting ??= setTimeout(() => { waiting = undefined; show(); }, 60); };

  const does = actions({
    /** The switcher, when it is there. */
    get atem() { if (!stagehand.settings.host) throw new Error("it has no address yet. Add the ATEM's in its settings."); if (!up) throw new Error(`the ATEM doesn't answer at ${stagehand.settings.host}. Check that it is on, and its address.`); return atem; },
    get me() { return me(); },
  });
  const run = async (id, v) => {
    try { await does[id](v); } catch (e) { throw /^Connection lost|^Not connected|^Socket/.test(e.message) ? new Error('the ATEM stopped answering just then.') : e; }
  };
  for (const id of Object.keys(does)) stagehand.action(id, v => run(id, v));
  // Each button on the panel is one of the actions, with what goes in it.
  stagehand.button('do', ({ id, ...v }) => run(id, v));

  let at = '';
  function begin() {
    const host = stagehand.settings.host.replace(/^[a-z]+:\/\//i, '').replace(/[:/?#].*$/, '');
    if (host !== at) {
      at = host; up = false; offered = '';
      atem?.removeAllListeners(); atem?.destroy().catch(() => {}); atem = undefined;
      if (host) {
        // It goes on trying by itself, at most ten seconds apart.
        const mine = atem = new Atem({ disableMultithreaded: true, disableExitHandlers: true, maxReconnectDelay: 10_000 });
        mine.on('connected', () => { up = true; stagehand.log(`Connected to ${mine.state.info.productIdentifier ?? 'an ATEM'}`); show(); });
        mine.on('disconnected', () => { up = false; stagehand.log('It stopped answering'); soon(); });
        mine.on('stateChanged', soon); mine.on('error', e => stagehand.log(String(e)));
        mine.connect(host, PORT).catch(e => stagehand.log(e.message));
      }
    }
    show();
  }
  stagehand.onSettings(begin); begin();
}
