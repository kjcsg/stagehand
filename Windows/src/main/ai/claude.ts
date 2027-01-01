// Claude with a key of one's own, paid by use.
import Anthropic from '@anthropic-ai/sdk';
import type { BetaMessageParam, BetaToolUnion, BetaToolResultBlockParam } from '@anthropic-ai/sdk/resources/beta/messages/messages';
import type { Engine, Turn } from './engine.ts';

export const USUAL = 'claude-opus-5-6';
const client = (key: string) => new Anthropic({ apiKey: key, authToken: null, ...(process.env.SCREENS_TEST === '1' && process.env.SCREENS_TEST_CLAUDE ? { baseURL: process.env.SCREENS_TEST_CLAUDE } : {}) });
function why(e: unknown): Error {
  if (e instanceof Anthropic.APIUserAbortError) return e;
  if (e instanceof Anthropic.AuthenticationError) return new Error("Anthropic doesn't accept that key. Put it in again in Settings, AI.");
  if (e instanceof Anthropic.PermissionDeniedError) return new Error(`That key isn't allowed to do this. ${e.message}`);
  if (e instanceof Anthropic.NotFoundError) return new Error("That model isn't there for this key. Pick another in Settings, AI.");
  if (e instanceof Anthropic.RateLimitError) return new Error("That's more than this key may use right now. Wait a minute and try again.");
  if (e instanceof Anthropic.APIConnectionError) return new Error("Anthropic couldn't be reached. Is this computer online?");
  if (e instanceof Anthropic.APIError) return new Error(`Anthropic said: ${(e.error as { error?: { message?: string } })?.error?.message ?? e.message}`);
  return e as Error;
}
export async function models(key: string) { try { const l: { id: string; title: string }[] = []; for await (const m of client(key).models.list()) l.push({ id: m.id, title: m.display_name }); return l; } catch (e) { throw why(e); } }

export class Claude implements Engine {
  private said: BetaMessageParam[] = []; private key: () => string | undefined;
  constructor(key: () => string | undefined) { this.key = key; }

  async answer(t: Turn) {
    const key = this.key(); if (!key) throw new Error('Put your Claude key in Settings, AI first.');
    const c = client(key), model = t.model || USUAL, at = this.said.length, now = /^claude-[a-z]+-[5-9]/.test(model);
    const tools: BetaToolUnion[] = [...t.tools.map(x => ({ name: x.name, description: x.description, input_schema: x.input_schema })), ...(now ? [{ type: 'web_search_20260318' as const, name: 'web_search' as const, max_uses: 6, allowed_callers: ['direct' as const] }] : [])];
    this.said.push({ role: 'user', content: t.text });
    try {
      for (let round = 0, again = 0; ; round++) {
        if (round > 80) throw new Error('This took too many steps, so it was stopped. Ask for it in smaller parts.');
        const s = c.beta.messages.stream({
          model, max_tokens: 64_000, system: t.system, tools, messages: this.said, cache_control: { type: 'ephemeral' }, ...(now ? { output_config: { effort: 'medium' as const } } : {}),
          ...(/^claude-(fable-5-[12]|opus-5|sonnet-5-[56])/.test(model) ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const } : {}),
        }, { signal: t.stop });
        for await (const e of s) {
          if (e.type === 'content_block_start' && e.content_block.type === 'text') t.part();
          else if (e.type === 'content_block_delta' && e.delta.type === 'text_delta') t.say(e.delta.text);
        }
        const m = await s.finalMessage();
        if (m.stop_reason === 'schema_enforcement_failed' && again++ < 2) continue;
        if (m.stop_reason === 'refusal') throw new Error("Claude wouldn't answer that. Try asking for it another way.");
        if (m.stop_reason === 'max_tokens') throw new Error('The answer got too long. Ask for it in smaller parts.');
        if (m.stop_reason === 'model_context_window_exceeded') throw new Error('This chat is too long to go on. Start a new one.');
        for (const b of m.content) if (b.type === 'server_tool_use' && b.name === 'web_search') t.step(`Searched the web for "${(b.input as { query?: string }).query ?? ''}"`);
        this.said.push({ role: 'assistant', content: m.content });
        if (m.stop_reason === 'pause_turn') continue;
        if (m.stop_reason !== 'tool_use') return;
        const back: BetaToolResultBlockParam[] = [];
        for (const b of m.content) if (b.type === 'tool_use') { const r = await t.run(b.name, b.input); back.push({ type: 'tool_result', tool_use_id: b.id, content: r.picture ? [{ type: 'text', text: r.text }, { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: r.picture } }] : r.text, ...(r.failed ? { is_error: true } : {}) }); }
        if (t.stop.aborted) throw new Anthropic.APIUserAbortError();
        this.said.push({ role: 'user', content: back });
      }
    } catch (e) { this.said.length = at; if (t.stop.aborted) return; throw why(e); }
  }
}
