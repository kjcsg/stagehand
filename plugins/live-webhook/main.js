// Sends what is live to a web address. It is also the example in ../README.md, so it is kept short.

/** @param {import('../stagehand.d.ts').Stagehand} stagehand */
export default function (stagehand) {
  let before = '';

  async function send(body) {
    const { url } = stagehand.settings;
    if (!url) throw new Error('it has no web address yet. Add one in its settings.');
    const answer = await stagehand.http({ url: /^https?:/i.test(url) ? url : `http://${url}`, method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    if (answer.status >= 400) throw new Error(`the other program answered ${answer.status}`);
  }
  const show = (light, note) => stagehand.panel([{ title: 'Live webhook', note, light, buttons: [{ id: 'test', title: 'Send a test' }] }]);

  stagehand.onLive(async now => {
    const { url, when, words } = stagehand.settings, at = JSON.stringify(when === 'slide' ? [now.presentationID, now.slideNumber] : now.presentationID);
    // The first time is only what was already up.
    const fresh = before && at !== before;
    before = at;
    if (!fresh || !url) return;
    try {
      await send({ presentation: now.presentation, slide: now.slideNumber, of: now.slideCount, group: now.group, ...(words ? { words: now.current } : {}) });
      show('green', `Sent: ${now.presentation || 'nothing is live'}`);
    } catch (e) { show('red', e.message); }
  });

  stagehand.action('send', ({ text }) => send({ note: text }));
  stagehand.button('test', async () => { await send({ note: 'A test from Stagehand' }); show('green', 'The test arrived'); });
  const ready = () => show('gray', stagehand.settings.url ? 'Waiting for the next one' : 'Add a web address in its settings');
  stagehand.onSettings(ready); ready();
}
