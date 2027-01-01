// The boxes for what a plugin asks to have filled in, in its settings and in what it does in macros.
import * as M from '../core/model.ts';
import { choices, KEPT, type Field as F, type Values } from '../core/plugins.ts';
import { Card, Row } from './card.tsx';
import { Check, Num, Pick } from './kit.tsx';

/** `settings` and `all` are the plugin's own settings, for choices that come from them. `small` is for one line. */
export function PluginFields({ fields, values, settings, all, set, small }: { fields: F[]; values: Values; settings: F[]; all: Values; set: (v: Values) => void; small?: boolean }) {
  const box = (f: F) => {
    const v = values[f.id], put = (x: unknown) => set({ ...values, [f.id]: x });
    if (f.type === 'number') return <Num label={f.title} value={Number(v ?? f.default ?? f.min ?? 0)} min={f.min ?? -1e9} max={f.max ?? 1e9} set={put} />;
    if (f.type === 'choice') { const o = choices(f, settings, all), now = String(v ?? f.default ?? (f.from ? (f.all ? 'all' : '') : o[0]?.id ?? '')); return <Pick label={f.title} value={now} set={put} options={o.some(x => x.id === now) ? o : [{ id: now, title: now ? 'Something deleted' : 'Choose one…' }, ...o]} />; }
    if (f.type === 'password' && v) return <><span className="muted">Saved</span><button onClick={() => put('')}>Remove</button></>;
    return <input className={small ? 'grow' : ''} type={f.type === 'password' ? 'password' : 'text'} autoComplete="off" aria-label={f.title} placeholder={small ? f.title : f.type === 'address' ? '192.168.1.50' : ''} key={`${f.id} ${v}`} defaultValue={v ?? f.default ?? ''}
      onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }} onBlur={e => { const x = e.target.value; if (x !== String(v ?? '') && x !== KEPT) put(x); }} />;
  };
  if (small) return <>{fields.map(f => (f.type === 'switch' ? <Check key={f.id} label={f.title} on={(values[f.id] ?? f.default) === true} set={x => set({ ...values, [f.id]: x })} /> : <span key={f.id} className="row" title={f.note}>{f.type === 'number' && <small className="muted">{f.title}</small>}{box(f)}</span>))}</>;
  return <>{fields.map(f => {
    if (f.type === 'switch') return <Row key={f.id} title={f.title} note={f.note}><label className="switch"><input type="checkbox" aria-label={f.title} checked={values[f.id] === true} onChange={e => set({ ...values, [f.id]: e.target.checked })} /><i /></label></Row>;
    if (f.type !== 'list') return <Row key={f.id} title={f.title} note={f.note}>{box(f)}</Row>;
    const l = (values[f.id] ?? []) as Values[], put = (x: Values[]) => set({ ...values, [f.id]: x });
    return <Card key={f.id} title={f.title}>{f.note && <p className="muted">{f.note}</p>}{l.map((r, i) => <div key={r.id} className="plugin-item" role="group" aria-label={`${f.item} ${i + 1}`}><div className="row"><b className="grow">{f.item} {i + 1}</b><button className="quiet" aria-label={`Take away ${f.item} ${i + 1}`} onClick={() => put(l.filter(x => x !== r))}>✕</button></div>
      <PluginFields fields={f.fields!} values={r} settings={settings} all={all} set={v => put(l.map(x => (x === r ? v : x)))} /></div>)}<button onClick={() => put([...l, { id: M.uuid() }])}>Add {/^[aeiou]/i.test(f.item!) ? 'an' : 'a'} {f.item!.toLowerCase()}</button></Card>;
  })}</>;
}
