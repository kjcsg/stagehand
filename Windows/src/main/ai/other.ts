// Any other model, through the kind of address OpenAI made and most others also answer at: Gemini, OpenRouter, and
// models that run on this computer or network with Ollama or LM Studio.
import type { Engine, Turn } from './engine.ts';
import { lines } from './engine.ts';

type Any = any;
const near = (h: string) => /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|\[::1\])/.test(h) || !h.includes('.') || h.endsWith('.local');
function where(url: string | undefined, end: string) {
  let u: URL; try { u = new URL(String(url ?? '').trim()); } catch { throw new Error("Put the model's address in Settings, AI. It starts with http:// or https://."); }
  if (u.protocol !== 'https:' && !(u.protocol === 'http:' && near(u.hostname))) throw new Error('An address on the internet has to start with https://, so nobody can read the key.');
  return `${u.origin}${u.pathname.replace(/\/+$/, '').replace(/\/chat\/completions$/, '')}${end}`;
}
async function ask(url: string, key: string | undefined, body?: object, signal?: AbortSignal) {
  let r: Response;
  try { r = await fetch(url, { method: body ? 'POST' : 'GET', headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(key ? { authorization: `Bearer ${key}` } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}), redirect: 'error', signal }); } catch (e) { if (signal?.aborted) throw e; throw new Error(`Nothing answered at ${new URL(url).host}. Is it running, and is the address right?`); }
  if (r.ok) return r;
  let said = ''; try { const t = await r.text(); try { const j = JSON.parse(t), x = Array.isArray(j) ? j[0] : j; said = x?.error?.message ?? x?.message ?? x?.error ?? ''; } catch { said = t.slice(0, 200); } } catch { /* it only gave a number */ }
  throw new Error(r.status === 401 || r.status === 403 ? "The model's address doesn't accept that key." : r.status === 429 ? `That's more than may be used right now. ${said}` : `The model's address answered with ${r.status}. ${String(said).slice(0, 500)}`);
}
export async function models(url: string | undefined, key?: string) { const j: Any = await (await ask(where(url, '/models'), key, undefined, AbortSignal.timeout(15_000))).json(); return ((j.data ?? []) as Any[]).map(m => ({ id: String(m.id), title: String(m.name ?? m.id) })).sort((a, b) => a.title.localeCompare(b.title)); }

const isPicture = (m: Any) => m.role === 'user' && Array.isArray(m.content);

export class Other implements Engine {
  private said: Any[] = []; private blind = false; private to: () => { url?: string; key?: string };
  constructor(to: Other['to']) { this.to = to; }

  async answer(t: Turn) {
    const { url, key } = this.to(), at = this.said.length, address = where(url, '/chat/completions');
    if (!t.model) throw new Error('Pick a model in Settings, AI first.');
    const tools = t.tools.map(x => ({ type: 'function', function: { name: x.name, description: x.description, parameters: x.input_schema } }));
    this.said.push({ role: 'user', content: t.text });
    try {
      for (let round = 0; ; round++) {
        if (round > 80) throw new Error('This took too many steps, so it was stopped. Ask for it in smaller parts.');
        const go = () => ask(address, key, { model: t.model, stream: true, messages: [{ role: 'system', content: t.system }, ...this.said], tools }, t.stop);
        // Some models can't take pictures. They go on with the words alone.
        const r = await go().catch(e => { const n = this.said.length; this.said = this.said.filter(m => !isPicture(m)); if (t.stop.aborted || n === this.said.length) throw e; this.blind = true; return go(); });
        let text = '', why = '', done = false; const calls: Any[] = [];
        for await (const l of lines(r.body as Any)) {
          if (!l.startsWith('data:')) continue;
          const d = l.slice(5).trim(); if (d === '[DONE]') { done = true; break; }
          let j: Any; try { j = JSON.parse(d); } catch { continue; }
          if (j.error) throw new Error(`The model stopped: ${j.error.message ?? j.error}`);
          const c = j.choices?.[0]; if (!c) continue;
          if (c.delta?.content) { if (!text) t.part(); text += c.delta.content; t.say(c.delta.content); }
          for (const x of c.delta?.tool_calls ?? []) {
            // Some send each call whole and all with the same number.
            const i = x.index ?? calls.length, was = calls[i], n = was && x.id && was.id !== x.id && x.function?.name ? calls.length : i, k = (calls[n] ??= { id: '', type: 'function', function: { name: '', arguments: '' } });
            const { index: _, id, type: __, function: f, ...more } = x; Object.assign(k, more); if (id) k.id = id; if (f?.name) k.function.name = f.name; k.function.arguments += typeof f?.arguments === 'object' ? JSON.stringify(f.arguments) : f?.arguments ?? '';
          }
          if (c.finish_reason) why = c.finish_reason;
        }
        if (!done && !why) throw new Error('The model stopped in the middle of its answer. Try again.');
        if (why === 'length') throw new Error("The answer got too long for this model. Ask for it in smaller parts, or give the model more room if it runs on this computer.");
        const use = calls.filter(Boolean); use.forEach((x, i) => { x.id ||= `call_${round}_${i}`; });
        if (!text && !use.length) throw new Error("The model answered with nothing. It may be too small for this, or have too little room: it needs one that can use tools.");
        this.said.push({ role: 'assistant', content: text || null, ...(use.length ? { tool_calls: use } : {}) });
        if (!use.length) return;
        const seen: string[] = [];
        for (const x of use) {
          let input: unknown, bad = false; try { input = JSON.parse(x.function.arguments || '{}'); } catch { bad = true; }
          const back = bad ? { text: "That wasn't valid JSON. Send it again.", picture: undefined } : await t.run(x.function.name, input);
          this.said.push({ role: 'tool', tool_call_id: x.id, content: back.text });
          if (back.picture) seen.push(back.picture);
        }
        if (seen.length && !this.blind) this.said.push({ role: 'user', content: [{ type: 'text', text: 'From the app: the picture that was asked for.' }, ...seen.map(p => ({ type: 'image_url', image_url: { url: `data:image/jpeg;base64,${p}` } }))] });
        if (t.stop.aborted) throw new Error('stopped');
      }
    } catch (e) { this.said.length = at; if (t.stop.aborted) return; throw e; }
  }
}
