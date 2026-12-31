// Letters that jump to a section of the open song.
import type { NamedColor, PlaySlide } from './model.ts';

/** The slide a key goes to: the first of a section with that key, or the next such section after the live one. */
export function slideForKey(slides: PlaySlide[], kinds: NamedColor[], key: string, live?: number): number | undefined {
  const k = key.toUpperCase(), names = new Set(kinds.filter(x => x.key === k).map(x => x.name.trim().toLowerCase()));
  if (!names.size) return undefined;
  const starts = slides.filter(x => x.slideIndex === 0 && names.has(x.group.name.trim().toLowerCase())).map(x => x.index);
  return starts.find(i => live !== undefined && i > live) ?? starts[0];
}
