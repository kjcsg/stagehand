// Joins the ways in from outside to what is live, and what is live to the equipment it talks to.
import type { Control } from '../core/api.ts';
import { mappingsOf, matches, midiTrigger, parseCommand, showsInput, triggerName, type Trigger } from '../core/commands.ts';
import type { Live } from '../core/live.ts';
import * as M from '../core/model.ts';
import { catalog, slidesOf, status } from '../core/status.ts';
import { asPlugin, type Values } from '../core/plugins.ts';
import { ControlServer } from './control.ts';
import { secret } from './secrets.ts';
import { askOnyx, cuelists, sendOut } from './send.ts';
import type { Store } from './store.ts';

export interface ReachDeps {
  store: Store; live: Live; control: () => Control; page: (n: 'remote' | 'stage') => string; changed: () => void;
  scripture: (ref: string) => Promise<M.Presentation>; midi: (port: string, bytes: number[]) => boolean; say: (t: string) => void;
  plugin: (id: string, action: string, values: Values) => Promise<void>;
  /** Nothing may go out: another place's outputs are being tried here. */
  quiet: () => boolean;
}
export class Reach {
  readonly server: ControlServer;
  /** While a control is being taught, what comes in is shown rather than done. */
  learning = false; heard?: { at: number; trigger: Trigger };
  private d: ReachDeps; private lastSaid = new Map<string, number>();
  constructor(d: ReachDeps) {
    this.d = d;
    this.server = new ControlServer({
      settings: d.control, password: () => secret('remote'), page: d.page, changed: d.changed, run: (w, s) => this.run(w, s), trigger: (t, s) => this.trigger(t, s),
      read: (what, q) => (what === 'status' ? status(d.store, d.live.state, Date.now()) : what === 'presentation' ? slidesOf(d.store, q.get('id') ?? '') : what === 'catalog' ? catalog(d.store, Date.now()) : undefined),
    });
    d.live.onSend = a => {
      if (d.quiet()) return this.problem('Not sent to equipment, because these are test windows of another setup.');
      const p = asPlugin(a); if (p) return void d.plugin(p.plugin, p.action, p.values).catch((e: Error) => this.problem(e.message));
      sendOut(a, { midi: (p, b) => { if (!this.d.midi(p, b)) this.problem('MIDI is off. Turn it on in Settings, Devices.'); }, onyx: () => this.onyx(), problem: t => this.problem(t) });
    };
  }
  private onyx() { const o = this.d.control().onyx; return o?.host ? { host: o.host, port: o.port || 2323 } : undefined; }
  /** The same trouble over and over is told once every ten seconds. */
  private problem(t: string) { const now = Date.now(); if (now - (this.lastSaid.get(t) ?? 0) < 10_000) return; this.lastSaid.set(t, now); this.d.live.log(t); this.d.say(t); }

  trigger(t: Trigger, source: string): boolean {
    if (this.learning) { this.heard = { at: Date.now(), trigger: t }; this.d.changed(); return true; }
    const l = mappingsOf(this.d.store.show).filter(m => m.enabled && matches(m.trigger, t));
    for (const m of l) this.d.live.perform(m.action, source);
    return l.length > 0;
  }
  midi(name: string, bytes: number[]) {
    const t = midiTrigger(bytes);
    if (!t) return;
    const ok = this.trigger(t, 'MIDI');
    this.server.told(name || 'MIDI', triggerName(t), ok);
  }
  async run(words: string, source: string): Promise<boolean> {
    if (this.trigger({ text: { _0: words } }, source)) return true;
    const verse = /^(?:bible|scripture|verse)\s+(.+)$/i.exec(words);
    if (verse) {
      try {
        const p = await this.d.scripture(verse[1]), had = this.d.store.presentations.find(x => x.kind === 'scripture' && x.name === p.name);
        if (!had) this.d.store.update(p);
        this.d.live.perform({ triggerSlide: { presentation: (had ?? p).id, index: 0 } }, source);
        return true;
      } catch { return false; }
    }
    const l = parseCommand(words, this.d.store, this.d.live.state).filter(a => !showsInput(a));
    for (const a of l) this.d.live.perform(a, source);
    return l.length > 0;
  }
  /** Onyx's own cuelists, so one can be picked by name. */
  async onyxLists() {
    const o = this.onyx();
    if (!o) throw new Error("Add the lighting computer's address first.");
    let r: string;
    try { r = await askOnyx(o.host, o.port, 'QLList'); } catch (e) { throw new Error(`Onyx couldn't be reached at ${o.host}, port ${o.port}: ${(e as Error).message}. Check the address, and that Telnet is turned on in Onyx Manager's settings.`); }
    return { lists: cuelists(r), reply: r.slice(0, 2000) };
  }
}
