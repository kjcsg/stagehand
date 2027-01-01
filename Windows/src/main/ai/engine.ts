// What every way of reaching a model has in common.
import type { Tool } from '../../core/aitools.ts';

export interface Turn {
  /** The person's words, with what the app adds about this moment. */
  text: string; system: string; tools: Tool[]; /** The person gave it full control. */ full?: boolean; model?: string; stop: AbortSignal;
  run(name: string, input: unknown): Promise<{ text: string; failed?: boolean; picture?: string }>;
  /** More of the answer, and the start of another part of it. */
  say(more: string): void; part(): void;
  /** Something it did without the app's tools, like searching the web. */
  step(text: string): void;
}
export interface Engine {
  /** Answers, and remembers the conversation for the next one. It throws with words for the person when it can't. */
  answer(t: Turn): Promise<void>;
}
/** The lines of a response as they come. */
export async function* lines(body: AsyncIterable<Uint8Array | string>): AsyncGenerator<string> {
  const d = new TextDecoder(); let rest = '';
  for await (const b of body) { rest += typeof b === 'string' ? b : d.decode(b, { stream: true }); const l = rest.split(/\r?\n/); rest = l.pop()!; yield* l; }
  if (rest) yield rest;
}
