// What slides, macros and markers can do: names for it, menus to add it, and a list to edit it.
import { useState } from 'react';
import { LibraryUndo } from './undo.tsx';
import * as M from '../core/model.ts';
import { az, ordered } from '../core/sort.ts';
import { messageFields } from '../core/live.ts';
import { call } from './bridge.ts';
import { Dialog, editShow, ColorBox, Field, MenuButton, message, Name, Num, Pick, type MenuItem } from './kit.tsx';
import { asPlugin, pluginAction, pluginsHere, pluginWords, valuesFor } from '../core/plugins.ts';
import { PluginFields } from './pluginfields.tsx';
import { useMidiPorts } from './midi.ts';

const named = (l: { id: string; name: string }[], id: string) => l.find(x => x.id === id)?.name ?? 'something deleted';
export function describe(a: M.Action, s: M.ShowConfig): string {
  const k = Object.keys(a)[0] ?? '', v = a[k] ?? {}, id = v._0;
  switch (k) {
    case 'macro': return `Macro: ${named(s.macros, id)}`;
    case 'setLook': return `Look: ${named(s.looks, id)}`;
    case 'setStageLayout': return `Stage layout: ${named(s.stageLayouts, v.layout)}${v.screen ? ` on ${named(s.screens, v.screen)}` : v.screenName ? ` on ${v.screenName}` : ''}`;
    case 'startTimer': return `Start ${named(s.timers, id)}`;
    case 'stopTimer': return `Stop ${named(s.timers, id)}`;
    case 'resetTimer': return `Reset ${named(s.timers, id)}`;
    case 'clearAll': return 'Clear everything';
    case 'clearToLogo': return 'Clear to logo';
    case 'clear': return `Clear ${named(M.layersOf(s), id)}`;
    case 'toggleProp': return `${v.on === true ? 'Show overlay' : v.on === false ? 'Hide overlay' : 'Overlay'}: ${named(s.props, id)}`;
    case 'showMessage': return `Message: ${named(s.messages, id)}`;
    case 'hideMessage': return 'Hide the message';
    case 'stageMessage': return `To stage: ${id}`;
    case 'hideStageMessage': return 'Hide the stage message';
    case 'playMedia': return `Play ${M.mediaName(id)}`;
    case 'pauseMedia': return 'Pause media';
    case 'resumeMedia': return 'Resume media';
    case 'stopAudio': return 'Stop music';
    case 'wait': return `Wait ${id} s`;
    case 'next': return 'Next slide';
    case 'previous': return 'Previous slide';
    case 'nextItem': return 'Next item';
    case 'previousItem': return 'Previous item';
    case 'nextTrack': return 'Next track';
    case 'playAudioPlaylist': return `Music: ${named(M.audioLists(s), id)}`;
    case 'triggerGroup': return `Go to ${v.name}`;
    case 'sendMIDI': return `MIDI ${MIDI.find(x => x.id === v.kind)?.title.toLowerCase() ?? v.kind} ${v.number}, channel ${v.channel}`;
    case 'sendTCP': return pluginWords(a) ?? (v.device === 'onyx' ? `Lights: ${lights(v.text)}` : `Send “${v.text}” to ${v.host || '…'} (TCP)`);
    case 'sendUDP': return `Send “${v.text}” to ${v.host || '…'} (UDP)`;
    case 'sendOSC': return `OSC ${v.address} to ${v.host || '…'}`;
    case 'sendRossTalk': return `RossTalk ${v.command} to ${v.host || '…'}`;
    case 'http': return `Open ${v.url || 'a web address'}`;
    default: return `${k} (not in this version yet)`;
  }
}

const MIDI = [{ id: 'noteOn', title: 'Note on' }, { id: 'noteOff', title: 'Note off' }, { id: 'controlChange', title: 'Control' }, { id: 'programChange', title: 'Program' }];
/** Onyx's commands for a cuelist, and what each is called here. */
const ONYX = [{ id: 'GQL', title: 'Go' }, { id: 'GTQ', title: 'Go to a cue' }, { id: 'PQL', title: 'Pause' }, { id: 'RQL', title: 'Release' }, { id: 'SQL', title: 'Set level' }, { id: 'RAQL', title: 'Release every cuelist' }, { id: 'RAQLDF', title: 'Release every cuelist, dimmer first' }, { id: 'RAO', title: 'Release all overrides' }];
const lights = (t: string) => { const [c, r = ''] = String(t).split(' '), [n, x] = r.split(','), title = ONYX.find(o => o.id === c)?.title; return !title ? t : !r ? title.toLowerCase() : c === 'GTQ' ? `go to cue ${x} of cuelist ${n}` : c === 'SQL' ? `cuelist ${n} at ${Math.round(Number(x) / 2.55)}%` : `${title.toLowerCase()} cuelist ${n}`; };

/** The boxes an action needs filled in, for the ones that talk to other equipment. */
export function ActionFields({ a, show, set }: { a: M.Action; show: M.ShowConfig; set: (a: M.Action) => void }) {
  const k = Object.keys(a)[0] ?? '', v = a[k] ?? {}, put = (x: object) => set({ [k]: { ...v, ...x } }), ports = useMidiPorts(), [lists, setLists] = useState<{ n: number; name: string }[]>(), [error, setError] = useState('');
  const text = (label: string, key: string, wide = false) => <input className={wide ? 'grow' : ''} aria-label={label} placeholder={label} key={key + v[key]} defaultValue={v[key]} onBlur={e => { if (e.target.value !== v[key]) put({ [key]: e.target.value }); }} />;
  const to = <>{text('Address', 'host')}<Num label="Port" value={v.port} min={1} max={65535} set={port => put({ port })} /></>;
  const own = asPlugin(a);
  if (own) { const p = pluginsHere().find(x => x.id === own.plugin), act = p?.actions.find(x => x.id === own.action); return act?.fields.length ? <div className="row fields"><PluginFields fields={act.fields} values={own.values} settings={p!.settings} all={p!.values} set={f => set(pluginAction(own.plugin, own.action, f(own.values)))} small /></div> : null; }
  if (k === 'triggerGroup') return <div className="row fields">{text('Group name', 'name', true)}</div>;
  if (k === 'stageMessage') return <div className="row fields">{text('Words', '_0', true)}</div>;
  if (k === 'sendMIDI') return <div className="row fields"><Pick label="Kind" value={v.kind} set={kind => put({ kind })} options={MIDI} /><Field label="Channel"><Num label="Channel" value={v.channel} min={1} max={16} set={channel => put({ channel })} /></Field><Field label="Number"><Num label="Number" value={v.number} min={0} max={127} set={number => put({ number })} /></Field>{v.kind !== 'programChange' && <Field label="Value"><Num label="Value" value={v.value} min={0} max={127} set={value => put({ value })} /></Field>}<Field label="To"><Pick label="MIDI output" value={v.port} set={port => put({ port })} options={[{ id: '', title: 'Every output' }, ...[...new Set([...ports.outputs, ...(v.port ? [v.port] : [])])].map(id => ({ id, title: id }))]} /></Field></div>;
  if (k === 'sendTCP' && v.device === 'onyx') {
    const [c, r = '1'] = String(v.text).split(' '), [n, x = '0'] = r.split(','), all = ['RAQL', 'RAQLDF', 'RAO'].includes(c), make = (cc: string, nn: string, xx: string) => put({ text: ['RAQL', 'RAQLDF', 'RAO'].includes(cc) ? cc : `${cc} ${nn}${cc === 'GTQ' || cc === 'SQL' ? `,${xx}` : ''}` });
    return <div className="row fields"><Pick label="What the lights do" value={c} set={cc => make(cc, n || '1', cc === 'SQL' ? '255' : '1')} options={ONYX} />{!all && <Field label="Cuelist"><Num label="Cuelist" value={Number(n) || 1} min={1} max={99999} set={nn => make(c, String(nn), x)} /></Field>}{c === 'GTQ' && <Field label="Cue"><Num label="Cue" value={Number(x)} min={0} step={0.1} set={xx => make(c, n, String(xx))} /></Field>}{c === 'SQL' && <Field label="Level %"><Num label="Level" value={Math.round(Number(x) / 2.55)} min={0} max={100} set={xx => make(c, n, String(Math.round(xx * 2.55)))} /></Field>}
      {!all && (lists ? <Pick label="Cuelists in Onyx" value={lists.some(l => String(l.n) === n) ? n : ''} set={nn => { if (nn) make(c, nn, x); }} options={[{ id: '', title: 'Choose one…' }, ...lists.map(l => ({ id: String(l.n), title: `${l.n}  ${l.name}` }))]} /> : <button onClick={() => void call('onyxLists').then(r => { setLists(r.lists); setError(r.lists.length ? '' : "Onyx didn't send any cuelists."); }, e => setError(message(e)))}>Names…</button>)}{error && <small className="error">{error}</small>}</div>;
  }
  if (k === 'sendTCP' || k === 'sendUDP') return <div className="row fields">{to}{text('Words to send', 'text', true)}</div>;
  if (k === 'sendRossTalk') return <div className="row fields">{to}{text('Command, like GPI 5', 'command', true)}</div>;
  if (k === 'sendOSC') return <div className="row fields">{to}{text('Address, like /cue/1/go', 'address', true)}<input aria-label="Values" placeholder="Values, with commas" key={String(v.args)} defaultValue={(v.args ?? []).join(', ')} onBlur={e => put({ args: e.target.value.split(',').map(x => x.trim()).filter(Boolean) })} /></div>;
  if (k === 'http') return <div className="row fields"><Pick label="Method" value={v.method} set={method => put({ method })} options={['GET', 'POST', 'PUT'].map(id => ({ id, title: id }))} />{text('http://…', 'url', true)}{v.method !== 'GET' && text('What to send', 'body', true)}</div>;
  return null;
}

/** Everything that can be added, as menus. */
export function actionMenu(s: M.ShowConfig, add: (a: M.Action) => void): MenuItem[] {
  const each = (l: { id: string; name: string }[], f: (id: string) => M.Action): MenuItem[] => l.map(x => ({ title: x.name, run: () => add(f(x.id)) }));
  const one = (title: string, a: M.Action): MenuItem => ({ title, run: () => add(a) });
  return [
    { title: 'Macro', items: az(s.macros).map(m => ({ title: m.name, color: m.color, run: () => add({ macro: { _0: m.id } }) })) },
    { title: 'Look', items: each(az(s.looks), _0 => ({ setLook: { _0 } })) },
    { title: 'Clear', items: [one('Everything', { clearAll: {} }), one('To logo', { clearToLogo: {} }), ...each([...M.layersOf(s)].reverse(), _0 => ({ clear: { _0 } }))] },
    { title: 'Timer', items: az(s.timers).map(t => ({ title: t.name, items: [one('Start', { startTimer: { _0: t.id } }), one('Stop', { stopTimer: { _0: t.id } }), one('Reset', { resetTimer: { _0: t.id } })] })) },
    { title: 'Message', items: [...az(s.messages).map(m => one(m.name, { showMessage: { _0: m.id, _1: Object.fromEntries(messageFields(m.template).map(f => [f.name, f.start])) } })), one('Hide', { hideMessage: {} })] },
    { title: 'Overlay', items: az(s.props).map(p => ({ title: p.name, items: [one('Show', { toggleProp: { _0: p.id, on: true } }), one('Hide', { toggleProp: { _0: p.id, on: false } }), one('Show or hide', { toggleProp: { _0: p.id } })] })) },
    { title: 'Stage layout', items: az(s.stageLayouts).map(l => ({ title: l.name, items: [one('On every stage display', { setStageLayout: { layout: l.id } }), ...az(s.screens.filter(c => c.role === 'stage')).map(c => one(`On ${c.name}`, { setStageLayout: { screen: c.id, layout: l.id } }))] })) },
    { title: 'Media', items: [...ordered(s.media, 'az', M.mediaName).map(m => one(M.mediaName(m), { playMedia: { _0: m } })), one('Pause', { pauseMedia: {} }), one('Resume', { resumeMedia: {} }), one('Stop music', { stopAudio: {} })] },
    { title: 'Music', items: [...az(M.audioLists(s)).map(l => one(l.name, { playAudioPlaylist: { _0: l.id } })), one('Next track', { nextTrack: {} }), one('Stop music', { stopAudio: {} })] },
    { title: 'Lights (Onyx)', items: ONYX.map(o => one(o.title, { sendTCP: { host: '', port: 2323, device: 'onyx', text: ['RAQL', 'RAQLDF', 'RAO'].includes(o.id) ? o.id : `${o.id} 1${o.id === 'GTQ' ? ',1' : o.id === 'SQL' ? ',255' : ''}` } })) },
    ...pluginsHere().filter(p => p.on && p.actions.length).map(p => ({ title: p.name, items: p.actions.map(x => one(x.title, pluginAction(p.id, x.id, valuesFor(x.fields, {})))) })),
    { title: 'Send', items: [one('MIDI', { sendMIDI: { port: '', kind: 'noteOn', channel: 1, number: 60, value: 127 } }), one('OSC', { sendOSC: { host: '', port: 8000, address: '/', args: [] } }), one('Text over TCP', { sendTCP: { host: '', port: 9000, text: '' } }), one('Text over UDP', { sendUDP: { host: '', port: 9000, text: '' } }), one('RossTalk', { sendRossTalk: { host: '', port: 7788, command: 'GPI 1' } }), one('Web address', { http: { method: 'GET', url: '', body: '' } })] },
    { title: 'Go to', items: [one('Next slide', { next: {} }), one('Previous slide', { previous: {} }), one('Next item', { nextItem: {} }), one('A group', { triggerGroup: { name: 'Chorus' } })] },
    { title: 'Stage message', items: [one('Show words', { stageMessage: { _0: 'Words for the stage' } }), one('Hide', { hideStageMessage: {} })] },
    { title: 'Wait', items: [0.5, 1, 2, 3, 5, 10].map(n => one(`${n} second${n === 1 ? '' : 's'}`, { wait: { _0: n } })) },
  ];
}

export function ActionList({ show, actions, set, empty = 'Nothing yet.' }: { show: M.ShowConfig; actions: M.Action[]; set: (a: M.Action[]) => void; empty?: string }) {
  const move = (i: number, by: number) => { const n = [...actions]; [n[i], n[i + by]] = [n[i + by], n[i]]; set(n); };
  return <div className="actions">{!actions.length && <p className="muted">{empty}</p>}
    {actions.map((a, i) => <div key={i} className="action">{a.macro && <i className="swatch" style={{ background: M.css(show.macros.find(m => m.id === a.macro._0)?.color ?? M.CLEAR) }} />}<span className="grow">{describe(a, show)}</span>
      {a.wait && <Num label="Seconds" value={a.wait._0} min={0} step={0.5} set={_0 => set(actions.map((x, k) => (k === i ? { wait: { _0 } } : x)))} />}
      <button className="quiet" aria-label="Earlier" disabled={!i} onClick={() => move(i, -1)}>↑</button><button className="quiet" aria-label="Later" disabled={i === actions.length - 1} onClick={() => move(i, 1)}>↓</button>
      <button className="quiet" aria-label="Remove" onClick={() => set(actions.filter((_, k) => k !== i))}>✕</button><ActionFields a={a} show={show} set={n => set(actions.map((x, k) => (k === i ? n : x)))} /></div>)}
    <MenuButton label="Add an action ▾" items={() => actionMenu(show, a => set([...actions, a]))} /></div>;
}

export function MacroEditor({ show, id, onClose }: { show: M.ShowConfig; id: string; onClose: () => void }) {
  const m = show.macros.find(x => x.id === id), set = (x: Partial<M.Macro>) => editShow({ macros: show.macros.map(y => (y.id === id ? { ...y, ...x } : y)) });
  if (!m) return null;
  return <Dialog title="Edit macro" loose onClose={onClose} footer={<><button className="danger" onClick={() => { editShow({ macros: show.macros.filter(x => x.id !== id) }); onClose(); }}>Delete macro</button><LibraryUndo /><span className="grow" /><button className="primary" onClick={onClose}>Done</button></>}>
    <div className="row"><Field label="Name"><Name label="Name" value={m.name} set={name => set({ name })} /></Field><Field label="Color"><ColorBox label="Color" alpha={false} value={m.color} set={color => set({ color })} /></Field></div>
    <h3>What it does, in order</h3><ActionList show={show} actions={m.actions} set={actions => set({ actions })} /></Dialog>;
}
