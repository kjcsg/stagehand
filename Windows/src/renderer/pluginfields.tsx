// The boxes for what a plugin asks to have filled in, in its settings and in what it does in macros.
import { useEffect, useRef, useState } from 'react';
import * as M from '../core/model.ts';
import { choices, type Field as F, type Offers, type Values } from '../core/plugins.ts';
import { Card, Row } from './card.tsx';
import { Check, Num, Pick } from './kit.tsx';

/** Changes what is there by then. Two boxes can be left faster than the first one's words come back. */
export type Change = (f: (v: Values) => Values) => void;

/** A box for words. They count when it is left, with Enter, or when the window it is in goes away. */
function Words({ f, value, set, small }: { f: F; value: string; set: (v: string) => void; small?: boolean }) {
  const [t, setT] = useState(value), now = useRef({ t, said: value, set });
  now.current.t = t; now.current.set = set;
  useEffect(() => { now.current.said = value; setT(value); }, [value]);
  const done = () => { const n = now.current; if (n.t === n.said) return; n.said = n.t; n.set(n.t); };
  useEffect(() => () => { if (!small) done(); }, []);
  return <input className={small ? 'grow' : ''} type={f.type === 'password' ? 'password' : 'text'} autoComplete="off" aria-label={f.title} placeholder={small ? f.title : f.type === 'address' ? '192.168.1.50' : ''} value={t} onChange={e => setT(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') done(); }} onBlur={done} />;
}

/** `settings` and `all` are the plugin's own settings, for choices that come from them. `small` is for one line. */
export function PluginFields({ fields, values, settings, all, set, small, offers }: { offers?: Offers; fields: F[]; values: Values; settings: F[]; all: Values; set: Change; small?: boolean }) {
  const box = (f: F) => {
    const l = (f.offers && offers?.[f.offers]) || [], now = String(values[f.id] ?? f.default ?? '');
    return <>{plain(f)}{l.length > 0 && <Pick label={`${f.title}, by name`} value={l.some(x => x.id === now) ? now : ''} set={id => { if (id) set(was => ({ ...was, [f.id]: f.type === 'number' ? Number(id) : id })); }} options={[{ id: '', title: 'Choose one…' }, ...l]} />}</>;
  };
  const plain = (f: F) => {
    const v = values[f.id], put = (x: unknown) => set(now => ({ ...now, [f.id]: x }));
    if (f.type === 'number') return <Num label={f.title} value={Number(v ?? f.default ?? f.min ?? 0)} min={f.min ?? -1e9} max={f.max ?? 1e9} step={f.step} set={put} />;
    if (f.type === 'choice') { const o = choices(f, settings, all), now = String(v ?? f.default ?? (f.from ? (f.all ? 'all' : '') : o[0]?.id ?? '')); return <Pick label={f.title} value={now} set={put} options={o.some(x => x.id === now) ? o : [{ id: now, title: now ? 'Something deleted' : 'Choose one…' }, ...o]} />; }
    if (f.type === 'password' && v) return <><span className="muted">Saved</span><button onClick={() => put('')}>Remove</button></>;
    return <Words f={f} value={String(v ?? f.default ?? '')} set={put} small={small} />;
  };
  if (small) return <>{fields.map(f => (f.type === 'switch' ? <Check key={f.id} label={f.title} on={(values[f.id] ?? f.default) === true} set={x => set(now => ({ ...now, [f.id]: x }))} /> : <span key={f.id} className="row" title={f.note}>{f.type === 'number' && <small className="muted">{f.title}</small>}{box(f)}</span>))}</>;
  return <>{fields.map(f => {
    if (f.type === 'switch') return <Row key={f.id} title={f.title} note={f.note}><label className="switch"><input type="checkbox" aria-label={f.title} checked={values[f.id] === true} onChange={e => { const on = e.target.checked; set(now => ({ ...now, [f.id]: on })); }} /><i /></label></Row>;
    if (f.type !== 'list') return <Row key={f.id} title={f.title} note={f.note}>{box(f)}</Row>;
    const l = (values[f.id] ?? []) as Values[], put = (g: (l: Values[]) => Values[]) => set(now => ({ ...now, [f.id]: g(now[f.id] ?? []) }));
    return <Card key={f.id} title={f.title}>{f.note && <p className="muted">{f.note}</p>}{l.map((r, i) => <div key={r.id} className="plugin-item" role="group" aria-label={`${f.item} ${i + 1}`}><div className="row"><b className="grow">{f.item} {i + 1}</b><button className="quiet" aria-label={`Take away ${f.item} ${i + 1}`} onClick={() => put(l => l.filter(x => x.id !== r.id))}>✕</button></div>
      <PluginFields fields={f.fields!} values={r} settings={settings} all={all} set={g => put(l => l.map(x => (x.id === r.id ? g(x) : x)))} /></div>)}<button onClick={() => put(l => [...l, { id: M.uuid() }])}>Add {/^[aeiou]/i.test(f.item!) ? 'an' : 'a'} {f.item!.toLowerCase()}</button></Card>;
  })}</>;
}
