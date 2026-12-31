// How words look: shared by the theme editor and the slide editor.
import { useEffect, useState } from 'react';
import * as M from '../core/model.ts';
import { Check, ColorBox, Field, Num, Pick } from './kit.tsx';

const FONTS = ['Figtree', 'Arial', 'Bahnschrift', 'Calibri', 'Cambria', 'Candara', 'Century Gothic', 'Constantia', 'Franklin Gothic Medium', 'Garamond', 'Georgia', 'Impact', 'Segoe UI', 'Tahoma', 'Times New Roman', 'Trebuchet MS', 'Verdana'];
let found: string[] | undefined;
export function useFontList() {
  const [l, set] = useState(found ?? FONTS);
  useEffect(() => { if (!found) (window as any).queryLocalFonts?.().then((f: { family: string }[]) => { if (f.length) set((found = [...new Set(['Figtree', ...f.map(x => x.family)])])); }).catch(() => {}); }, []);
  return l;
}
const EFFECTS = [['', 'None'], ['fade', 'Fade'], ['rise', 'Rise'], ['drop', 'Drop'], ['slideLeft', 'Slide from right'], ['slideRight', 'Slide from left'], ['zoom', 'Zoom'], ['pop', 'Pop'], ['blur', 'Blur'], ['typewriter', 'Typewriter'], ['maskReveal', 'Reveal'], ['zoomBlur', 'Zoom and blur']].map(([id, title]) => ({ id, title }));

export function TextStyleBox({ t, set }: { t: M.TextStyle; set: (x: Partial<M.TextStyle>) => void }) {
  const fonts = useFontList(), a = t.animation, shadow = t.shadowStyle ?? { color: M.rgba(0, 0, 0, 0.65), blur: 10, x: 0, y: 4 };
  return <>
    <div className="row"><Field label="Font"><Pick label="Font" value={t.font} set={font => set({ font })} options={[...new Set([t.font, ...fonts])].map(f => ({ id: f, title: f }))} /></Field><Field label="Size"><Num label="Size" value={t.size} min={8} max={600} set={size => set({ size })} /></Field></div>
    <div className="row"><Field label="Weight"><Pick label="Weight" value={String(t.weight)} set={v => set({ weight: Number(v) })} options={[300, 400, 500, 600, 700, 800, 900].map((w, i) => ({ id: String(w), title: ['Light', 'Regular', 'Medium', 'Semibold', 'Bold', 'Extra bold', 'Black'][i] }))} /></Field>
      <Field label="Color"><ColorBox label="Text color" value={t.color} set={color => set({ color })} /></Field></div>
    <div className="row"><Field label="Across"><Pick label="Across" value={t.hAlign} set={hAlign => set({ hAlign })} options={[{ id: 'leading', title: 'Left' }, { id: 'center', title: 'Center' }, { id: 'trailing', title: 'Right' }]} /></Field>
      <Field label="Up and down"><Pick label="Up and down" value={t.vAlign} set={vAlign => set({ vAlign })} options={[{ id: 'top', title: 'Top' }, { id: 'middle', title: 'Middle' }, { id: 'bottom', title: 'Bottom' }]} /></Field></div>
    <div className="row"><Field label="Line spacing"><Num label="Line spacing" value={t.lineSpacing} min={-60} max={300} set={lineSpacing => set({ lineSpacing })} /></Field><Field label="Letter spacing"><Num label="Letter spacing" value={t.tracking} min={-20} max={100} set={tracking => set({ tracking })} /></Field></div>
    <div className="row"><Field label="Outline"><Num label="Outline" value={t.outline} max={30} set={outline => set({ outline })} /></Field><Field label="Outline color"><ColorBox label="Outline color" alpha={false} value={t.outlineColor} set={outlineColor => set({ outlineColor })} /></Field></div>
    <div><Check label="Italic" on={t.italic} set={italic => set({ italic })} /><Check label="All caps" on={t.uppercase} set={uppercase => set({ uppercase })} /><Check label="Shrink to fit" on={t.shrinkToFit} set={shrinkToFit => set({ shrinkToFit })} /><Check label="Shadow" on={t.shadow} set={v => set({ shadow: v })} />
      <Check label="Glow" on={!!t.glow} set={v => set({ glow: v ? { color: { ...M.REFRESH, a: 0.9 }, radius: 18 } : undefined })} /><Check label="Bar behind lines" on={!!t.lineBox} set={v => set({ lineBox: v ? { color: M.rgba(0, 0, 0, 0.7), padding: 18, radius: 8 } : undefined })} /></div>
    {t.shadow && <div className="row"><Field label="Shadow color"><ColorBox label="Shadow color" value={shadow.color} set={color => set({ shadowStyle: { ...shadow, color } })} /></Field><Field label="Blur"><Num label="Shadow blur" value={shadow.blur} max={100} set={blur => set({ shadowStyle: { ...shadow, blur } })} /></Field><Field label="Drop"><Num label="Shadow drop" value={shadow.y} min={-100} max={100} set={y => set({ shadowStyle: { ...shadow, y } })} /></Field></div>}
    {t.glow && <div className="row"><Field label="Glow color"><ColorBox label="Glow color" value={t.glow.color} set={color => set({ glow: { ...t.glow!, color } })} /></Field><Field label="Glow size"><Num label="Glow size" value={t.glow.radius} max={100} set={radius => set({ glow: { ...t.glow!, radius } })} /></Field></div>}
    {t.lineBox && <div className="row"><Field label="Bar color"><ColorBox label="Bar color" value={t.lineBox.color} set={color => set({ lineBox: { ...t.lineBox!, color } })} /></Field><Field label="Padding"><Num label="Bar padding" value={t.lineBox.padding} max={100} set={padding => set({ lineBox: { ...t.lineBox!, padding } })} /></Field><Field label="Corners"><Num label="Bar corners" value={t.lineBox.radius} max={100} set={radius => set({ lineBox: { ...t.lineBox!, radius } })} /></Field></div>}
    <div className="row"><Field label="Words come in"><Pick label="Words come in" value={a?.effect ?? ''} set={effect => set({ animation: effect ? { ...M.fillAnimation(a ?? {}), effect } : undefined })} options={EFFECTS} /></Field>
      {a && <Field label="By"><Pick label="By" value={a.unit} set={unit => set({ animation: { ...a, unit } })} options={[{ id: 'all', title: 'All at once' }, { id: 'line', title: 'Line' }, { id: 'word', title: 'Word' }, { id: 'character', title: 'Letter' }]} /></Field>}</div>
    {a && <div className="row"><Field label="Seconds"><Num label="Seconds" value={a.duration} max={10} step={0.1} set={duration => set({ animation: { ...a, duration } })} /></Field><Field label="Seconds between"><Num label="Seconds between" value={a.stagger} max={5} step={0.02} set={stagger => set({ animation: { ...a, stagger } })} /></Field></div>}
  </>;
}
