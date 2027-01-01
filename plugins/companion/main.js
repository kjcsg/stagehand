// Presses buttons and sets custom variables in Bitfocus Companion, by the web requests it publishes for other programs:
// https://companion.free/user-guide/v4.3/remote-control/http-remote-control

const LOOK_EVERY = 30_000;

/** @param {import('../stagehand.d.ts').Stagehand} stagehand */
export default function (stagehand) {
  let there, note = '', asked = 0;

  const show = () => {
    const { host, buttons } = stagehand.settings;
    stagehand.panel([
      { title: 'Companion', light: !host || there === undefined ? 'gray' : there ? 'green' : 'red', note: !host ? 'Add its address in the settings' : note || (buttons.length ? '' : 'Add the buttons you want in the settings') },
      ...buttons.slice(0, 99).map(b => ({ title: b.name || b.place || 'Button', buttons: [{ id: 'press', title: 'Press', value: b.id, off: !host || !b.place.trim(), ...(b.ask ? { confirm: `Press "${b.name || b.place}" in Companion?` } : {}) }] })),
    ]);
  };

  async function ask(path, more) {
    const { host, port } = stagehand.settings;
    if (!host) throw new Error('it has no address yet. Add one in its settings.');
    // Only the computer is taken from what was typed, so an address copied from the browser works too.
    const name = host.replace(/^[a-z]+:\/\//i, '').replace(/[/?#].*$/, '').replace(/^([^:]*|\[.*\]):\d+$/, '$1');
    const mine = ++asked, know = (up, words) => { if (mine === asked) { there = up; note = words; show(); } };
    try {
      const answer = await stagehand.http({ url: `http://${/^[^[]*:.*:/.test(name) ? `[${name}]` : name}:${port}${path}`, timeout: 4000, ...more });
      know(true, 'Connected'); return answer;
    } catch (e) { stagehand.log(e.message); know(false, "Companion didn't answer"); throw new Error("Companion didn't answer. Check that it is running, and its address and port."); }
  }

  async function press(id) {
    const b = stagehand.settings.buttons.find(x => x.id === id);
    if (!b) throw new Error('that button was deleted from its settings.');
    const at = /^\s*(\d+)\s*[/.]\s*(-?\d+)\s*[/.]\s*(-?\d+)\s*$/.exec(b.place);
    if (!at) throw new Error(`"${b.name}" needs its page, row and column, like 1/0/3.`);
    const { status } = await ask(`/api/location/${at[1]}/${at[2]}/${at[3]}/press`, { method: 'POST' });
    // Companion answers 204 when that place is empty.
    if (status === 204 || status === 404) throw new Error(`Companion has no button at ${at.slice(1).join('/')}, where "${b.name}" should be.`);
    if (status !== 200) throw new Error(`Companion answered ${status} to "${b.name}".`);
  }

  stagehand.action('press', ({ button }) => press(button));
  stagehand.button('press', press);
  stagehand.action('variable', async ({ name, value }) => {
    const n = name.trim().replace(/^\$\(custom:(.*)\)$/, '$1');
    if (!n) throw new Error('the variable needs a name.');
    const { status } = await ask(`/api/custom-variable/${encodeURIComponent(n)}/value`, { method: 'POST', headers: { 'content-type': 'text/plain' }, body: value });
    if (status === 404) throw new Error(`Companion has no custom variable called "${n}". Add it there first.`);
    if (status !== 200) throw new Error(`Companion answered ${status} to the variable "${n}".`);
  });

  // Any answer means it is there, so a problem shows before a button is needed.
  const look = () => { if (stagehand.settings.host) ask('/', {}).catch(() => {}); };
  stagehand.onSettings(() => { there = undefined; note = ''; show(); look(); });
  setInterval(look, LOOK_EVERY);
  show(); look();
}
