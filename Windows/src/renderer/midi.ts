// MIDI in and out, which the browser side of the app does. What comes in goes to the main process to be acted on.
import { SYSTEM } from '../core/platform.ts';
import { useSyncExternalStore } from 'react';
import { bridge } from './bridge.ts';

let access: MIDIAccess | undefined, wanted = false, skip: string[] = [], trouble = '', shown = { inputs: [] as string[], outputs: [] as string[], trouble: '' };
const told = new Set<() => void>();
const names = (m: ReadonlyMap<string, MIDIPort>) => [...new Set([...m.values()].filter(p => p.state === 'connected').map(p => p.name || 'MIDI'))];
function attach() {
  if (access) for (const i of access.inputs.values()) i.onmidimessage = wanted && !skip.includes(i.name || 'MIDI') ? e => { if (e.data && e.data[0] < 0xf0) bridge.midi(i.name || 'MIDI', [...e.data]); } : null;
  shown = { inputs: access && wanted ? names(access.inputs) : [], outputs: access && wanted ? names(access.outputs) : [], trouble };
  told.forEach(f => f());
}
export async function openMIDI(on: boolean, not: string[]) {
  wanted = on; skip = not;
  if (on && !access) {
    try { access = await navigator.requestMIDIAccess(); trouble = ''; access.onstatechange = attach; } catch (e) { trouble = `${SYSTEM} wouldn't open MIDI: ${(e as Error).message}`; }
  }
  attach();
}
bridge.onMidi(({ port, bytes }) => { for (const o of access?.outputs.values() ?? []) if (!port || (o.name ?? '').toLowerCase() === port.toLowerCase()) o.send(bytes); });
export const useMidiPorts = () => useSyncExternalStore(f => { told.add(f); return () => { told.delete(f); }; }, () => shown);
