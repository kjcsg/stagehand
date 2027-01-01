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
    case 'sendTCP': return pluginWords(a) ?? `Send “${v.text}” to ${v.host || '…'} (TCP)`;
    case 'sendUDP': return `Send “${v.text}” to ${v.host || '…'} (UDP)`;
    case 'sendOSC': return `OSC ${v.address} to ${v.host || '…'}`;
    case 'sendRossTalk': return `RossTalk ${v.command} to ${v.host || '…'}`;
    case 'http': return `Open ${v.url || 'a web address'}`;
    default: return `${k} (not in this version yet)`;
  }
}

const MIDI = [{ id: 'noteOn', title: 'Note on' }, { id: 'noteOff', title: 'Note off' }, { id: 'controlChange', title: 'Control' }, { id: 'programChange', title: 'Program' }];

/** The boxes an action needs filled in, for the ones that talk to other equipment. */
export function ActionFields({ a, show, set }: { a: M.Action; show: M.ShowConfig; set: (a: M.Action) => void }) {
  const k = Object.keys(a)[0] ?? '', v = a[k] ?? {}, put = (x: object) => set({ [k]: { ...v, ...x } }), ports = useMidiPorts();
  const text = (label: string, key: string, wide = false) => <input className={wide ? 'grow' : ''} aria-label={label} placeholder={label} key={key + v[key]} defaultValue={v[key]} onBlur={e => { if (e.target.value !== v[key]) put({ [key]: e.target.value }); }} />;
  const to = <>{text('Address', 'host')}<Num label="Port" value={v.port} min={1} max={65535} set={port => put({ port })} /></>;
  const own = asPlugin(a);
  if (own) { const p = pluginsHere().find(x => x.id === own.plugin), act = p?.actions.find(x => x.id === own.action); return act?.fields.length ? <div className="row fields"><PluginFields fields={act.fields} values={own.values} settings={p!.settings} all={p!.values} offers={p!.offers} set={f => set(pluginAction(own.plugin, own.action, f(own.values)))} small /></div> : null; }
  if (k === 'triggerGroup') return <div className="row fields">{text('Group name', 'name', true)}</div>;
  if (k === 'stageMessage') return <div className="row fields">{text('Words', '_0', true)}</div>;
  if (k === 'sendMIDI') return <div className="row fields"><Pick label="Kind" value={v.kind} set={kind => put({ kind })} options={MIDI} /><Field label="Channel"><Num label="Channel" value={v.channel} min={1} max={16} set={channel => put({ channel })} /></Field><Field label="Number"><Num label="Number" value={v.number} min={0} max={127} set={number => put({ number })} /></Field>{v.kind !== 'programChange' && <Field label="Value"><Num label="Value" value={v.value} min={0} max={127} set={value => put({ value })} /></Field>}<Field label="To"><Pick label="MIDI output" value={v.port} set={port => put({ port })} options={[{ id: '', title: 'Every output' }, ...[...new Set([...ports.outputs, ...(v.port ? [v.port] : [])])].map(id => ({ id, title: id }))]} /></Field></div>;
  if (k === 'sendTCP' || k === 'sendUDP') return <div className="row fields">{to}{text('Words to send', 'text', true)}</div>;
  if (k === 'sendRossTalk') return <div className="row fields">{to}{text('Command, like GPI 5', 'command', true)}</div>;
  if (k === 'sendOSC') return <div className="row fields">{to}{text('Address, like /cue/1/go', 'address', true)}<input aria-label="Values" placeholder="Values, with commas" key={String(v.args)} defaultValue={(v.args ?? []).join(', ')} onBlur={e => put({ args: e.target.value.split(',').map(x => x.trim()).filter(Boolean) })} /></div>;
  if (k === 'http') return <div className="row fields"><Pick label="Method" value={v.method} set={method => put({ method })} options={['GET', 'POST', 'PUT'].map(id => ({ id, title: id }))} />{text('http://…', 'url', true)}{v.method !== 'GET' && text('What to send', 'body', true)}</div>;
  return null;
}

/** "Sound: set a level" and "Sound: set a balance" go together in a menu called Sound. */
function inGroups(l: MenuItem[]): MenuItem[] {
  const parts = l.map(m => /^([^:]+): (.+)$/.exec(m.title)), many = (g?: string) => !!g && parts.filter(p => p?.[1] === g).length > 1, done = new Set<string>();
  return l.flatMap((m, i) => { const g = parts[i]?.[1]; if (!many(g)) return [m]; if (done.has(g!)) return []; done.add(g!); return [{ title: g!, items: l.flatMap((x, k) => (parts[k]?.[1] === g ? [{ ...x, title: parts[k]![2][0].toUpperCase() + parts[k]![2].slice(1) }] : [])) }]; });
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
    ...pluginsHere().filter(p => p.on && p.actions.length).map(p => ({ title: p.name, items: inGroups(p.actions.map(x => one(x.title, pluginAction(p.id, x.id, valuesFor(x.fields, {}))))) })),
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
