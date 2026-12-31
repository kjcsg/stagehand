// Letters filled with something other than a color: a picture or video, or what is behind them turned or blurred, or a
// hole. The words are laid out unseen, turned into a picture of themselves, and used as a stencil.
import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { useFonts } from './words.tsx';

// A picture can't use the page's fonts, so the app's own go in it.
let own: Promise<string> | undefined;
const fonts = () => (own ??= Promise.all([...document.fonts].length ? [...document.styleSheets].flatMap(s => { try { return [...s.cssRules]; } catch { return []; } }).filter(r => r instanceof CSSFontFaceRule).map(async r => {
  const url = /url\("?([^")]+)"?\)/.exec(r.cssText)?.[1]; if (!url) return '';
  const data = window.fontData?.[url.split('/').pop()!]; return data ? r.cssText.replace(/url\([^)]*\)/, `url(${data})`) : '';
}) : []).then(l => l.join('')));

declare global { interface Window { fontData?: Record<string, string> } }

const picture = (el: HTMLElement, css: string) => {
  const w = el.offsetWidth, h = el.offsetHeight;
  return `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><style>*{box-sizing:border-box}${css}</style><foreignObject width="${w}" height="${h}">${new XMLSerializer().serializeToString(el)}</foreignObject></svg>`)}`;
};
export const stencil = (url: string, hole = false): CSSProperties => (hole ? { maskImage: `linear-gradient(#000, #000), url("${url}")`, maskSize: '100% 100%', maskComposite: 'exclude' } : { maskImage: `url("${url}")`, maskSize: '100% 100%' });

/** `words` are laid out in the box as they would be drawn. `children` get the stencil once there is one. */
export function Stenciled({ words, deps, children }: { words: ReactNode; deps: unknown[]; children: (url: string | undefined) => ReactNode }) {
  const ref = useRef<HTMLDivElement>(null), [url, setUrl] = useState<string>(), loads = useFonts();
  useLayoutEffect(() => {
    let off = false, last = '';
    const make = async () => {
      const css = await fonts(); if (off || !ref.current?.offsetWidth) return;
      const next = picture(ref.current, css); if (next === last) return;
      last = next;
      const i = new Image(); i.src = next; await i.decode().catch(() => {});
      if (!off && last === next) setUrl(next);
    };
    void make();
    // A timer in the words changes them without anything else changing.
    const o = new MutationObserver(() => void make()); o.observe(ref.current!, { subtree: true, childList: true, characterData: true, attributes: true });
    return () => { off = true; o.disconnect(); };
  }, [loads, ...deps]);
  return <><div className="fill" style={{ visibility: 'hidden' }}><div ref={ref} style={{ width: '100%', height: '100%' }}>{words}</div></div>{children(url)}</>;
}
