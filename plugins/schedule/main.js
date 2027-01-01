// Runs commands at set days and times. Each one runs once, even when Stagehand is closed and opened around its time.

/** How long after its time something may still run, for a computer that was busy or just starting. */
const LATE = 2 * 60_000;
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** "7:30 am", "7pm" or "19:30" as hours and minutes. Undefined when it can't be read, or could mean two times. */
export function clock(text) {
  const m = /^\s*(\d{1,2})(?:[:.](\d{2}))?\s*(?:([ap])\.?\s*m?\.?)?\s*$/i.exec(text ?? '');
  if (!m || (!m[2] && !m[3])) return undefined;
  let hour = Number(m[1]); const minute = Number(m[2] ?? 0);
  if (minute > 59 || hour > 23 || (m[3] && (hour < 1 || hour > 12))) return undefined;
  if (m[3]) hour = (hour % 12) + (m[3].toLowerCase() === 'p' ? 12 : 0);
  return [hour, minute];
}
/** When it falls on the day that is so many days from now, or undefined when that isn't one of its days. */
function on(row, now, days) {
  const t = clock(row.time), d = new Date(now); if (!t) return undefined;
  const at = new Date(d.getFullYear(), d.getMonth(), d.getDate() + days, ...t), day = at.getDay();
  return row.day === 'all' || (row.day === 'week' ? day > 0 && day < 6 : Number(row.day) === day) ? at.getTime() : undefined;
}
/** The next time it comes after this. */
export function next(row, after) {
  for (let i = 0; i <= 8; i++) { const at = on(row, after, i); if (at > after) return at; }
  return undefined;
}

/** @param {import('../stagehand.d.ts').Stagehand} stagehand */
export default async function (stagehand) {
  // For each row: the last time it ran for, one to leave out, and when it was last changed.
  const kept = await stagehand.load().catch(() => undefined) ?? {}, ran = kept.ran ?? {}, skip = kept.skip ?? {}, changed = {}, wrong = {};
  let rows = stagehand.settings.times;
  const keep = () => stagehand.save({ ran, skip });
  const title = r => r.name.trim() || r.run.trim() || 'Without a name';
  const same = (a, b) => a && ['on', 'day', 'time', 'run'].every(k => a[k] === b[k]);

  /** A macro's whole name is enough. Anything else is a command. */
  async function run(r) {
    const text = r.run.trim(), { macros = [] } = await stagehand.library();
    const m = macros.find(x => String(x.name).trim().toLowerCase() === text.toLowerCase());
    if (!await stagehand.run(m ? `macro ${m.name}` : text)) throw new Error(`"${title(r)}" didn't run: there is no macro or command "${text}".`);
  }
  const said = at => { const d = new Date(at), today = new Date(Date.now()).toDateString() === d.toDateString(); return `${today ? 'Today' : DAYS[d.getDay()]} at ${d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`; };
  let shown = '';
  function show() {
    const now = Date.now(), l = rows.map(r => {
      const at = r.on ? next(r, now) : undefined, skipped = at && skip[r.id] === at, problem = !r.run.trim() ? 'Say what to run in the settings' : !clock(r.time) ? 'Its time can\'t be read. Write it like 7:30 am or 19:30' : wrong[r.id];
      return { at: at ?? Infinity, row: {
        title: title(r), light: !r.on ? 'gray' : problem ? 'red' : skipped ? 'amber' : 'green',
        note: !r.on ? 'Off' : problem || (skipped ? `Skipping ${said(at)}` : said(at)),
        buttons: [...(r.on && at ? [{ id: 'skip', title: skipped ? "Don't skip" : 'Skip next', value: { id: r.id, at } }] : []), { id: 'now', title: 'Run now', value: r.id, confirm: `Run "${title(r)}" now?`, off: !r.run.trim() }],
      } };
    }).sort((a, b) => a.at - b.at).slice(0, 100).map(x => x.row);
    const panel = l.length ? l : [{ title: 'Schedule', light: 'gray', note: 'Add a time in the settings' }], text = JSON.stringify(panel);
    if (text !== shown) { shown = text; stagehand.panel(panel); }
  }

  async function look() {
    const now = Date.now();
    for (const r of rows) {
      if (!r.on || !r.run.trim()) continue;
      // Yesterday as well, for one just before midnight.
      const at = [on(r, now, 0), on(r, now, -1)].find(t => t <= now && now - t < LATE);
      // One that was set to a time already past waits for the next.
      if (!at || ran[r.id] >= at || changed[r.id] > at) continue;
      ran[r.id] = at;
      const skipped = skip[r.id] === at;
      // Kept before it runs, so that it can't run twice. If it can't be kept, it still has to run.
      await keep().catch(e => stagehand.log(e.message));
      if (skipped) { stagehand.log(`Skipped "${title(r)}"`); continue; }
      try { await run(r); delete wrong[r.id]; stagehand.log(`Ran "${title(r)}"`); } catch (e) { wrong[r.id] = e.message; stagehand.log(e.message); stagehand.say(e.message); }
    }
    show();
  }

  stagehand.button('skip', async ({ id, at }) => { if (skip[id] === at) delete skip[id]; else skip[id] = at; show(); await keep(); });
  stagehand.button('now', async id => { const r = rows.find(x => x.id === id); if (r) { await run(r); delete wrong[id]; show(); } });
  stagehand.onSettings(({ times }) => {
    for (const r of times) if (!same(rows.find(x => x.id === r.id), r)) { changed[r.id] = Date.now(); delete wrong[r.id]; }
    for (const o of [ran, skip]) for (const id of Object.keys(o)) if (!times.some(r => r.id === id)) delete o[id];
    rows = times; show();
  });
  // One look at a time: a slow one mustn't be passed by the next.
  const again = async () => { try { await look(); } catch (e) { stagehand.log(e.message); } setTimeout(again, 2000); };
  show(); await again();
}
