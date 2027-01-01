// Words that wait for Next: a point of a message at a time, before the slide itself moves on.
import * as M from './model.ts';

/** The pieces that come in one by one, with what stands between them. An empty line never takes a press of its own. */
export const parts = (text: string, unit: M.TextAnimation['unit']): string[] => (unit === 'all' ? [text] : unit === 'line' ? text.split(/(?<=\n)/) : unit === 'word' ? text.split(/(\s+)/) : [...text]).filter(Boolean);
/** How many presses of Next the words on a slide take: as many as the box with the most, with any of these themes. */
export const steps = (elements: M.SlideElement[], themes: M.TextStyle[]): number => Math.max(0, ...elements.filter(e => e.kind === 'text' && !e.shows).flatMap(e => themes.map(t => {
  const s = M.styleOf(e, t), a = s.animation;
  return a?.start === 'onClick' && !s.scroll ? parts(M.lined(s, [{ text: e.text }])[0].text, a.unit).filter(x => x.trim()).length : 0;
})));
