// Plugins: the page in Settings where they are added and set up, and the tab with what they show.
import { useEffect, useRef, useState } from 'react';
import type { AppState } from '../core/api.ts';
import type { PanelRow, PluginInfo, ShopPlugin, Values } from '../core/plugins.ts';
import { newer } from '../core/version.ts';
import { call } from './bridge.ts';
import { Card, Row } from './card.tsx';
import { message } from './kit.tsx';
import { PluginFields, type Change } from './pluginfields.tsx';

const state = (p: PluginInfo) => (p.error ? p.error : p.state === 'starting' ? 'Starting…' : p.state === 'running' ? 'On' : 'Off');

/** A plugin's settings. Each change goes on top of the last one made here, not on what the app has told since. */
function Setup({ p, save }: { p: PluginInfo; save: (v: Values) => Promise<void> }) {
  const [shown, setShown] = useState(p.values), latest = useRef(p.values), going = useRef(0), told = JSON.stringify(p.values);
  const take = (v: Values) => { latest.current = v; setShown(v); };
  // While something is on its way, what the app tells is from before it.
  useEffect(() => { if (!going.current) take(p.values); }, [told]);
  const set: Change = f => { take(f(latest.current)); going.current++; void save(latest.current).catch(() => {}).finally(() => { going.current--; }); };
  return <PluginFields fields={p.settings} values={shown} settings={p.settings} all={shown} set={set} />;
}

export function PluginsPage({ s, say }: { s: AppState; say: (t: string) => void }) {
  const [open, setOpen] = useState<string>(), [error, setError] = useState(''), [busy, setBusy] = useState(false), [shop, setShop] = useState<ShopPlugin[]>();
  const run = (f: Promise<unknown>) => { setError(''); setBusy(true); void f.catch(e => setError(message(e))).finally(() => setBusy(false)); };
  const added = (f: Promise<string | undefined>) => run(f.then(n => { if (n) say(`${n} is added and on.`); }));
  return <><p className="muted">Plugins add to what Stagehand can do. They are made by other people, and belong to this computer. What one does shows up in macros, on slides and in Controls, and what it shows is in the Plugins tab beside Macros.</p>
    {error && <p className="error" role="alert">{error}</p>}
    <Card title="On this computer">{!s.plugins.length && <p className="muted">None yet.</p>}{s.plugins.map(p => <div key={p.id} data-testid={`plugin-${p.id}`}>
      <Row title={`${p.name} ${p.version}`} note={<>{p.description}<br />{p.error ? <span className="error">{p.error}</span> : state(p)}. By {p.author}{p.folder && `. Used from ${p.folder}`}</>}><button aria-expanded={open === p.id} onClick={() => setOpen(open === p.id ? undefined : p.id)}>{open === p.id ? 'Close' : 'Set up'}</button>
        <label className="switch"><input type="checkbox" aria-label={`Use ${p.name}`} checked={p.on} onChange={e => run(call('pluginOn', p.id, e.target.checked))} /><i /></label></Row>
      {open === p.id && <div className="plugin-open">
        <Setup p={p} save={v => { const f = call('pluginSet', p.id, v); run(f); return f; }} />
        {p.actions.length > 0 && <p className="muted">It can: {p.actions.map(a => a.title).join(', ')}. Add these to a macro or slide under Add an action.</p>}
        <p className="muted">{p.may.length ? `It may: ${p.may.join('. ')}.` : 'It may not connect to anything or run the screens.'}</p>
        <details><summary>Log</summary><pre className="plugin-log">{p.log.join('\n') || 'Nothing yet.'}</pre></details>
        <div className="row"><button onClick={() => run(call('pluginRestart', p.id))}>{p.folder ? 'Read its files again' : 'Start it again'}</button><button className="danger" onClick={() => { if (confirm(`Remove ${p.name}? Its settings go too. Macros and slides that use it stay, and do nothing for it.`)) run(call('pluginRemove', p.id).then(() => setOpen(undefined))); }}>Remove</button></div></div>}</div>)}</Card>
    <Card title="Add one"><Row title="From Stagehand's list" note="Plugins that were sent in and looked over, on GitHub."><button className="primary" disabled={busy} onClick={() => run(call('pluginShop').then(setShop))}>{busy ? 'One moment…' : shop ? 'Look again' : 'See the list'}</button></Row>
      {shop && !shop.length && <p className="muted">The list is empty so far.</p>}
      {shop?.map(x => { const had = s.plugins.find(p => p.id === x.id), fresh = !!had && newer(x.version, had.version); return <div key={x.id} data-testid={`shop-${x.id}`}><Row title={`${x.name} ${x.version}`} note={<>{x.description}<br />By {x.author}{x.may.length > 0 && `. It may: ${x.may.join('. ')}`}</>}>{!x.fits ? <span className="muted">Needs a newer Stagehand</span> : had && !fresh ? <span className="muted">Added</span> : <button disabled={busy} onClick={() => added(call('pluginGet', x.id))}>{had ? `Update from ${had.version}` : 'Add'}</button>}</Row></div>; })}
      <Row title="From a file" note="A plugin someone gave you, as a zip."><button disabled={busy} onClick={() => added(call('pluginAdd', false))}>Choose…</button></Row></Card>
    <Card title="Make your own"><p className="muted">A plugin is a folder with two small files. How to make one, and how to get it on the list, is at <span className="pickable">github.com/kjcsg/stagehand/tree/windows/plugins</span>.</p>
      <Row title="Try a folder you're working on" note="It is used where it is, so changes count as soon as you have its files read again."><button disabled={busy} onClick={() => added(call('pluginAdd', true))}>Choose…</button></Row></Card></>;
}

/** What each plugin shows. */
export function PluginPanels({ s, toast }: { s: AppState; toast: (t: string) => void }) {
  const [busy, setBusy] = useState<string[]>([]);
  const press = (p: PluginInfo, b: NonNullable<PanelRow['buttons']>[number], key: string) => {
    if (b.confirm && !confirm(b.confirm)) return;
    setBusy(l => [...l, key]); void call('pluginPress', p.id, b.id, b.value).catch(e => toast(message(e))).finally(() => setBusy(l => l.filter(x => x !== key)));
  };
  return <>{s.plugins.filter(p => p.on && (p.panel.length || p.state !== 'running')).map(p => <section key={p.id} className="plugin-panel" aria-label={p.name}><h3>{p.name}</h3>
    {p.state !== 'running' && <p className={p.error ? 'error' : 'muted'}>{state(p)}</p>}
    {p.panel.map((r, i) => <div key={i} className="plugin-row">{r.light && <i className={`light ${r.light}`} role="img" aria-label={r.light} />}<div className="grow"><div>{r.title}</div>{r.note && <small className="muted">{r.note}</small>}</div>
      {r.buttons?.map(b => { const key = JSON.stringify([p.id, b.id, b.value]); return <button key={key} className={b.lit ? `lit ${b.lit}` : ''} aria-pressed={b.lit ? true : undefined} disabled={b.off || busy.includes(key)} onClick={() => press(p, b, key)}>{b.title}</button>; })}</div>)}</section>)}</>;
}
