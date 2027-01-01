// Turns projectors on and off: an action for slides, macros and controls, and a panel with a button for each.
import { askPower, setPower } from './projector.js';

const SAYS = { on: 'On', off: 'Off', warming: 'Warming up', cooling: 'Cooling down' }, LIGHT = { on: 'green', off: 'gray', warming: 'amber', cooling: 'amber' };
/** Between two commands to the same projector, between looks at them all, and the same just after one was switched. */
const BREATH = 250, CALM = 15_000, EAGER = 3_000, CHANGING = 120_000;

export default function (stagehand) {
  /** By projector: how it is, what it was last told and when, and the last thing it was asked, for the next to wait on. */
  const seen = new Map(), told = new Map(), busy = new Map();
  const list = () => stagehand.settings.projectors ?? [], name = p => p.name || p.host || 'The projector';

  /** One thing at a time to each projector, with a breath between. */
  function turn(p, f) {
    const r = (busy.get(p.id) ?? Promise.resolve()).then(f);
    busy.set(p.id, r.catch(() => {}).then(() => new Promise(done => setTimeout(done, BREATH))));
    return r;
  }

  const lately = t => !!t && Date.now() - t.at < CHANGING;
  async function look(p) {
    if (!p.host) return void seen.set(p.id, { error: 'It has no address yet.' });
    const t = told.get(p.id);
    try {
      let power = await turn(p, () => askPower(stagehand, p));
      // Waking can bring back only its network, so then it is told to come on as well.
      if (t?.wake && t.on && lately(t) && power === 'off') { await turn(p, () => setPower(stagehand, p, true)).catch(() => {}); power = 'warming'; }
      else if (t?.wake && power !== 'off') t.wake = false;
      // One that only knows on and off says the old one until it is done, so what it was told tells the rest.
      if (p.kind === 'optoma' && lately(t) && power !== (t.on ? 'on' : 'off')) power = t.on ? 'warming' : 'cooling';
      seen.set(p.id, { power });
    } catch (e) {
      if (!e.gone || !p.mac) return void seen.set(p.id, { error: `Not reached: ${e.message}.` });
      // One that can be woken leaves the network when it is off. The packet has no answer, so it goes again until it is back.
      if (t?.wake && lately(t)) { await stagehand.wake(p.mac).catch(() => {}); return void seen.set(p.id, { power: 'warming', note: 'Waking up' }); }
      if (t?.wake) { t.wake = false; stagehand.say(`${name(p)} didn't wake up. Check its power and its hardware address.`); }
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
        let wake = false;
        try { await turn(p, () => setPower(stagehand, p, on)); }
        catch (e) {
          if (!e.gone || !p.mac) throw e;
          // Off the network is off already.
          if (on) { await stagehand.wake(p.mac); wake = true; }
        }
        told.set(p.id, { on, at: Date.now(), wake });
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
