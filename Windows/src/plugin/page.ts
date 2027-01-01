// Starts one plugin in its own page.
import { makeStagehand, type Line } from './stagehand.ts';

const line = (window as unknown as { line: Line }).line, { stagehand, begin } = makeStagehand(line);
window.addEventListener('error', e => stagehand.log(e.error ?? e.message)); window.addEventListener('unhandledrejection', e => stagehand.log(e.reason));
void (async () => {
  const first = await line.call('begin'); begin(first);
  const plugin = await import(new URL(first.main, location.origin + '/').href);
  if (typeof plugin.default !== 'function') throw new Error(`${first.main} doesn't export a function as its default`);
  await plugin.default(stagehand);
  await line.call('ready');
})().catch(e => { stagehand.log(e); return line.call('failed', String(e?.message ?? e)); });
