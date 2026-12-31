// What slides, macros and markers can do: names for it, menus to add it, and a list to edit it.
import { useState } from 'react';
import * as M from '../core/model.ts';
import { messageFields } from '../core/live.ts';
import { Dialog, editShow, ColorBox, Field, MenuButton, Name, Num, type MenuItem } from './kit.tsx';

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
    default: return `${k} (not in the Windows version yet)`;
  }
}

/** Everything that can be added, as menus. */
export function actionMenu(s: M.ShowConfig, add: (a: M.Action) => void): MenuItem[] {
  const each = (l: { id: string; name: string }[], f: (id: string) => M.Action): MenuItem[] => l.map(x => ({ title: x.name, run: () => add(f(x.id)) }));
  const one = (title: string, a: M.Action): MenuItem => ({ title, run: () => add(a) });
  return [
    { title: 'Macro', items: s.macros.map(m => ({ title: m.name, color: m.color, run: () => add({ macro: { _0: m.id } }) })) },
    { title: 'Look', items: each(s.looks, _0 => ({ setLook: { _0 } })) },
    { title: 'Clear', items: [one('Everything', { clearAll: {} }), one('To logo', { clearToLogo: {} }), ...each([...M.layersOf(s)].reverse(), _0 => ({ clear: { _0 } }))] },
    { title: 'Timer', items: s.timers.map(t => ({ title: t.name, items: [one('Start', { startTimer: { _0: t.id } }), one('Stop', { stopTimer: { _0: t.id } }), one('Reset', { resetTimer: { _0: t.id } })] })) },
    { title: 'Message', items: [...s.messages.map(m => one(m.name, { showMessage: { _0: m.id, _1: Object.fromEntries(messageFields(m.template).map(f => [f.name, f.start])) } })), one('Hide', { hideMessage: {} })] },
    { title: 'Overlay', items: s.props.map(p => ({ title: p.name, items: [one('Show', { toggleProp: { _0: p.id, on: true } }), one('Hide', { toggleProp: { _0: p.id, on: false } }), one('Show or hide', { toggleProp: { _0: p.id } })] })) },
    { title: 'Stage layout', items: s.stageLayouts.map(l => ({ title: l.name, items: [one('On every stage display', { setStageLayout: { layout: l.id } }), ...s.screens.filter(c => c.role === 'stage').map(c => one(`On ${c.name}`, { setStageLayout: { screen: c.id, layout: l.id } }))] })) },
    { title: 'Media', items: [...s.media.map(m => one(M.mediaName(m), { playMedia: { _0: m } })), one('Pause', { pauseMedia: {} }), one('Resume', { resumeMedia: {} }), one('Stop music', { stopAudio: {} })] },
    { title: 'Wait', items: [0.5, 1, 2, 3, 5, 10].map(n => one(`${n} second${n === 1 ? '' : 's'}`, { wait: { _0: n } })) },
  ];
}

export function ActionList({ show, actions, set, empty = 'Nothing yet.' }: { show: M.ShowConfig; actions: M.Action[]; set: (a: M.Action[]) => void; empty?: string }) {
  const move = (i: number, by: number) => { const n = [...actions]; [n[i], n[i + by]] = [n[i + by], n[i]]; set(n); };
  return <div className="actions">{!actions.length && <p className="muted">{empty}</p>}
    {actions.map((a, i) => <div key={i} className="action"><span className="grow">{describe(a, show)}</span>
      {a.wait && <Num label="Seconds" value={a.wait._0} min={0} step={0.5} set={_0 => set(actions.map((x, k) => (k === i ? { wait: { _0 } } : x)))} />}
      <button className="quiet" aria-label="Earlier" disabled={!i} onClick={() => move(i, -1)}>↑</button><button className="quiet" aria-label="Later" disabled={i === actions.length - 1} onClick={() => move(i, 1)}>↓</button>
      <button className="quiet" aria-label="Remove" onClick={() => set(actions.filter((_, k) => k !== i))}>✕</button></div>)}
    <MenuButton label="Add an action ▾" items={() => actionMenu(show, a => set([...actions, a]))} /></div>;
}

export function MacroEditor({ show, id, onClose }: { show: M.ShowConfig; id: string; onClose: () => void }) {
  const m = show.macros.find(x => x.id === id), set = (x: Partial<M.Macro>) => editShow({ macros: show.macros.map(y => (y.id === id ? { ...y, ...x } : y)) });
  if (!m) return null;
  return <Dialog title="Edit macro" loose onClose={onClose} footer={<><button className="danger" onClick={() => { editShow({ macros: show.macros.filter(x => x.id !== id) }); onClose(); }}>Delete macro</button><span className="grow" /><button className="primary" onClick={onClose}>Done</button></>}>
    <div className="row"><Field label="Name"><Name label="Name" value={m.name} set={name => set({ name })} /></Field><Field label="Color"><ColorBox label="Color" alpha={false} value={m.color} set={color => set({ color })} /></Field></div>
    <h3>What it does, in order</h3><ActionList show={show} actions={m.actions} set={actions => set({ actions })} /></Dialog>;
}
