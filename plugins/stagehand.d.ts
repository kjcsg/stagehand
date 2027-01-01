// What a plugin is given. Each plugin's main file exports one function that takes it:
//
//   /** @param {import('../stagehand.d.ts').Stagehand} stagehand */
//   export default function (stagehand) { ... }

/** What was filled in, by the field's id. A list is an array of rows, and each row also has an `id` of its own. */
export type Values = Record<string, any>;

export interface Stagehand {
  /** The plugin's settings as they are now. */
  readonly settings: Values;
  /** Called each time the settings change. */
  onSettings(f: (settings: Values) => void): void;

  /** Does one of the actions in plugin.json. Throw an Error to tell the operator what went wrong. */
  action(id: string, f: (values: Values) => unknown): void;
  /** What the Plugins tab shows for this plugin. Each call replaces what was there. */
  panel(rows: PanelRow[]): void;
  /** Does what a button on the panel is for. Throw an Error to tell the operator what went wrong. */
  button(id: string, f: (value: any) => unknown): void;
  /** Gives the choices for the fields in plugin.json that have `offers` with this name, such as what the equipment has just listed. Since Stagehand 0.12: use `stagehand.offer?.(...)` to work in earlier ones too. */
  offer(name: string, choices: { id: string; title: string }[]): void;
  /** Shows the operator a short note. Use it seldom: someone is running a service. */
  say(text: string): void;
  /** Adds a line to the plugin's log, in Settings, Plugins. */
  log(...what: unknown[]): void;

  /** Keeps something between runs, such as where it left off. Anything JSON can hold, up to 256 KB. */
  save(value: unknown): Promise<void>;
  /** What was last saved, or undefined. */
  load(): Promise<any>;

  /** Opens a TCP connection, and fails when nothing answers there. `timeout` is for connecting, and what `read` waits unless it is told otherwise. Needs "network". */
  connect(to: { host: string; port: number; encoding?: 'utf8' | 'latin1' | 'bytes'; /** Milliseconds; 5000 unless said. */ timeout?: number }): Promise<Connection>;
  /** Opens a way to send UDP packets to one computer and hear what it sends back. Needs "network", and "api": 2. */
  datagrams(to: { host: string; port: number }): Promise<Datagrams>;
  /** Sends one UDP packet. Needs "network". */
  udp(to: { host: string; port: number; data: string | Uint8Array }): Promise<void>;
  /** Wakes equipment that turns on from the network (wake-on-LAN), by its hardware address, such as 00:00:5E:00:53:01. The address has to be typed into the plugin's own settings. Needs "network": ["settings"]. */
  wake(mac: string): Promise<void>;
  /** Asks a web address. A redirect isn't followed: its status and headers come back as they are. Needs "network". */
  http(ask: { url: string; method?: string; headers?: Record<string, string>; body?: string; timeout?: number }): Promise<{ status: number; headers: Record<string, string>; text: string }>;
  /** A hash as hexadecimal, for equipment that asks for one when signing in. */
  hash(kind: 'md5' | 'sha1' | 'sha256', text: string): Promise<string>;

  /** What is on the screens now. Needs "show": "read". */
  live(): Promise<Live>;
  /** Called when what is on the screens changes. Needs "show": "read". */
  onLive(f: (now: Live) => void): void;
  /** The names of the songs, services, looks, macros and overlays. Needs "show": "read". */
  library(): Promise<Record<string, any>>;
  /** Runs a command, such as "next" or "macro Walk in": the same ones as Settings, Network lists. True when it was understood. Needs "show": "run". */
  run(command: string): Promise<boolean>;
}

export interface PanelRow {
  title: string; note?: string;
  light?: 'green' | 'amber' | 'red' | 'gray';
  buttons?: { id: string; title: string; /** A question to ask first. */ confirm?: string; /** Handed to the button's function. */ value?: unknown; off?: boolean; /** Colored in, for what is on now. Since Stagehand 0.12. */ lit?: 'green' | 'amber' | 'red' }[];
}

export interface Connection {
  send(data: string | Uint8Array): Promise<void>;
  /** Waits for what comes next: all up to `until`, which is left out and can be several letters, or whatever has come when that isn't said. What follows is kept for the next read. It fails when the time runs out or the other side closes. */
  read(how?: { until?: string; timeout?: number }): Promise<any>;
  /** Called with each piece as it comes. Use this or `read`, not both. */
  onData(f: (data: any) => void): void;
  onClose(f: () => void): void;
  close(): void;
}

/** Packets, each as it was sent. As always with UDP, one can be lost or come twice. */
export interface Datagrams {
  send(data: string | Uint8Array): Promise<void>;
  onData(f: (data: Uint8Array) => void): void;
  onClose(f: () => void): void;
  close(): void;
}

export interface Live {
  presentation: string; presentationID: string; slideNumber: number; slideCount: number;
  /** The words on the slide that is up, and on the next one. */
  current: string; next: string; group: string; nextGroup: string;
  lookID: string; logo: boolean; stageMessage: string;
  timers: { id: string; name: string; value: string; running: boolean }[];
  [more: string]: any;
}
