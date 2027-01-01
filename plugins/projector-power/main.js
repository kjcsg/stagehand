// Turns projectors on and off: an action for slides, macros and controls, and a panel with a button for each.
import { askPower, setPower } from './projector.js';

const SAYS = { on: 'On', off: 'Off', warming: 'Warming up', cooling: 'Cooling down' }, LIGHT = { on: 'green', off: 'gray', warming: 'amber', cooling: 'amber' };
/** Between two commands to the same projector, between looks at them all, and the same just after one was switched. */
const BREATH = 250, CALM = 15_000, EAGER = 3_000, CHANGING = 120_000;
/** How long one is given to come on: some need over two minutes to cool down first. And between telling it again. */
const PATIENCE = 300_000, AGAIN = 10_000;

export default function (stagehand) {
  /** By projector: how it is, what it was last told and whether that is still awaited, and the last thing it was asked, for the next to wait on. */
  const seen = new Map(), told = new Map(), busy = new Map();
  const list = () => stagehand.settings.projectors ?? [], name = p => p.name || p.host || 'The projector';

  /** One thing at a time to each projector, with a breath between. */
  function turn(p, f) {
    const r = (busy.get(p.id) ?? Promise.resolve()).then(f);
    busy.set(p.id, r.catch(() => {}).then(() => new Promise(done => setTimeout(done, BREATH))));
    return r;
  }

  const lately = t => !!t && Date.now() - t.at < (t.waiting ? PATIENCE : CHANGING);
  /** Still wanted: nothing else has been asked of it since. */
  const wanted = (p, t) => told.get(p.id) === t;
  async function look(p) {
    if (!p.host) return void seen.set(p.id, { error: 'It has no address yet.' });
    const t = told.get(p.id), coming = t?.waiting && lately(t);
    if (t?.waiting && !coming) { t.waiting = false; stagehand.say(`${name(p)} didn't come on. Check its power${p.mac ? ' and its hardware address' : ''}.`); }
    try {
      let power = await turn(p, () => askPower(stagehand, p)), note;
      if (coming && power !== 'on' && power !== 'warming') {
        // While it cools down it can say yes to coming on and then not do it, and waking may bring back only its network.
        // So it is told again until it does.
        if (Date.now() - t.sent >= AGAIN) await turn(p, async () => { if (wanted(p, t)) { t.sent = Date.now(); await setPower(stagehand, p, true); } }).catch(() => {});
        power = 'warming'; note = 'Turning on';
      } else if (coming) t.waiting = false;
      // One that only knows on and off says the old one until it is done, so what it was told tells the rest.
      else if (p.kind === 'optoma' && t && !t.on && lately(t) && power === 'on') power = 'cooling';
      seen.set(p.id, { power, note });
    } catch (e) {
      if (!e.gone || !p.mac) return void seen.set(p.id, { error: `Not reached: ${e.message}.` });
      // One that can be woken leaves the network when it is off. The packet has no answer, so it goes again until it is back.
      if (coming && wanted(p, t)) { t.sent = 0; await stagehand.wake(p.mac).catch(() => {}); return void seen.set(p.id, { power: 'warming', note: 'Waking up' }); }
      seen.set(p.id, { power: 'off', note: 'Off, or not on the network' });
    }
  }

  function draw() {
    const l = list();
    if (!l.length) return stagehand.panel([{ title: 'No projectors yet', note: "Add them in this plugin's settings." }]);
    const off = (id, what, them) => ({ id: 'off', title: 'Off', value: id, confirm: `Turn off ${what}? ${them} to cool down before coming on again.` });
    stagehand.panel([
      ...l.map(p => { const s = seen.get(p.id); return { title: name(p), note: s?.error ?? s?.note ?? SAYS[s?.power] ?? 'Asking…', light: s?.error ? 'red' : LIGHT[s?.power] ?? 'gray', buttons: [{ id: 'on', title: 'On', value: p.id }, off(p.id, name(p), 'It has')] }; }),
      ...(l.length > 1 ? [{ title: 'Every projector', buttons: [{ id: 'on', title: 'On', value: 'all' }, off('all', 'every projector', 'They have')] }] : []),
    ]);
  }

  let timer, round = 0;
  async function watch() {
    clearTimeout(timer);
    const mine = ++round, l = list();
    await Promise.all(l.map(look));
    // A newer look has begun since, and it goes on from there.
    if (mine !== round) return;
    draw();
    const changing = [...told.values()].some(lately) || l.some(p => ['warming', 'cooling'].includes(seen.get(p.id)?.power));
    if (l.length) timer = setTimeout(watch, changing ? EAGER : CALM);
  }

  /** `which` is a projector's id or "all". The others are still switched when one can't be. */
  async function power(which, on) {
    const l = list(), to = which === 'all' ? l : l.filter(p => p.id === which);
    if (!l.length) throw new Error("No projector is set up. Add one in the Projector power plugin's settings.");
    if (!to.length) throw new Error("That projector isn't in the plugin's settings any more.");
    const wrong = (await Promise.all(to.map(async p => {
      try {
        if (!p.host) throw new Error('it has no address yet');
        let sent = Date.now();
        try { await turn(p, () => setPower(stagehand, p, on)); }
        catch (e) {
          // One that is busy is told again, and one off the network is woken, or is off already.
          if (!(on && e.later) && !(e.gone && p.mac)) throw e;
          if (on && e.gone) { sent = 0; await stagehand.wake(p.mac); }
        }
        told.set(p.id, { on, at: Date.now(), waiting: on, sent });
      } catch (e) { return `${name(p)} couldn't be turned ${on ? 'on' : 'off'}: ${e.message}.`; }
    }))).filter(Boolean);
    void watch();
    if (wrong.length) throw new Error(wrong.join(' '));
  }

  stagehand.action('power', v => power(v.projector || 'all', v.power !== 'off'));
  stagehand.button('on', which => power(which, true));
  stagehand.button('off', which => power(which, false));
  stagehand.onSettings(() => { draw(); void watch(); });
  draw(); void watch();
}
