// The AI window: ask for something, watch what it does, say yes or no, and take it back. And its page in Settings.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { AIEngine, AIPrefs, AIReady, AppState, AITurn } from '../core/api.ts';
import { call } from './bridge.ts';
import { Card, Row, Secret, Switch } from './card.tsx';
import { Dialog, message } from './kit.tsx';

/** The little Markdown that models write: headings, lists, bold, italic and code. All of it as text, never as a page. */
function inline(t: string): ReactNode[] {
  return t.split(/(\*\*[^*\n]+\*\*|`[^`\n]+`|\*[^*\s][^*\n]*\*)/).map((x, i) => (x.startsWith('**') && x.length > 4 ? <b key={i}>{x.slice(2, -2)}</b> : x.startsWith('`') && x.length > 2 ? <code key={i}>{x.slice(1, -1)}</code> : x.startsWith('*') && x.length > 2 ? <i key={i}>{x.slice(1, -1)}</i> : x.replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '$1 ($2)')));
}
export function Said({ text }: { text: string }) {
  const out: ReactNode[] = [], l = text.split('\n');
  for (let i = 0; i < l.length;) {
    const at = i, item = /^\s*(?:[-*•]|(\d+)[.)])\s+/;
    if (/^```/.test(l[i])) { const body: string[] = []; for (i++; i < l.length && !/^```/.test(l[i]); i++) body.push(l[i]); i++; out.push(<pre key={at}>{body.join('\n')}</pre>); }
    else if (item.test(l[i])) { const rows: ReactNode[] = [], first = item.exec(l[i])![1]; while (i < l.length && item.test(l[i])) { rows.push(<li key={i}>{inline(l[i].replace(item, ''))}</li>); i++; } out.push(first ? <ol key={at} start={Number(first)}>{rows}</ol> : <ul key={at}>{rows}</ul>); }
    else if (/^\s*\|.*\|\s*$/.test(l[i])) { const rows: string[][] = []; while (i < l.length && /^\s*\|.*\|\s*$/.test(l[i])) { const c = l[i].trim().slice(1, -1).split('|').map(x => x.trim()); if (!c.every(x => /^:?-+:?$/.test(x))) rows.push(c); i++; } out.push(<table key={at}><tbody>{rows.map((r, n) => <tr key={n}>{r.map((c, k) => (n ? <td key={k}>{inline(c)}</td> : <th key={k}>{inline(c)}</th>))}</tr>)}</tbody></table>); }
    else if (!l[i].trim()) i++;
    else { const h = /^#{1,6}\s+(.*)/.exec(l[i]); if (h) { out.push(<h4 key={at}>{inline(h[1])}</h4>); i++; } else { const body: string[] = []; while (i < l.length && l[i].trim() && !item.test(l[i]) && !/^(#{1,6}\s|```|\s*\|.*\|\s*$)/.test(l[i])) body.push(l[i++]); if (!body.length) body.push(l[i++]); out.push(<p key={at}>{body.flatMap((x, n) => (n ? [<br key={`b${n}`} />, ...inline(x)] : inline(x)))}</p>); } }
  }
  return <>{out}</>;
}

const IDEAS = ['What is in the service that is open, and is anything missing?', 'Make a five minute countdown that turns orange at two minutes and red at zero', 'Turn my sermon notes into slides', 'Find typos in the open presentation and fix them', 'How do I send the lyrics to the switcher with key and fill?'];
const MARK = { did: '✓', looked: '·', failed: '✕' };
function Turn({ t, last }: { t: AITurn; last: boolean }) {
  const steps = t.steps ?? [], did = steps.filter(x => x.kind === 'did');
  if (t.who === 'you') return <div className="ai-you">{t.files?.map(f => <span className="ai-file" key={f}>{f}</span>)}{t.text}</div>;
  return <div className="ai-said">{(last ? steps : did).length > 0 && <ul className="ai-steps" aria-label="What it did">{(last ? steps : did).map((x, i) => <li key={i} className={x.kind}><span aria-hidden>{MARK[x.kind]}</span>{x.text}</li>)}</ul>}<Said text={t.text} />{t.error && <p className="error" role="alert">{t.error}</p>}</div>;
}
const ASKS = { live: ['Let it do this on the screens?', 'Do it'], delete: ['Let it delete this?', 'Delete'], send: ['Let it send to other equipment?', 'Allow'] } as const;
/** Said before full control is turned on, in the window and in Settings. */
const FullAsk = ({ yes, no }: { yes: () => void; no: () => void }) => <div className="ai-ask" role="alertdialog" aria-label="Give the AI full control?"><b>Give the AI full control?</b><p>It can change any setting, run the screens, delete things, send to other equipment, use this window, and read, change and run anything your account on this computer can. It doesn't ask first.</p><p>The library is backed up before it starts, and deleted files normally go to the trash. Changes to files and to this computer's settings can't be taken back with Undo changes. It stays on until you turn it off, so turn it off before a service unless you need it.</p><div className="row"><button className="primary" onClick={yes}>Turn on</button><button onClick={no}>Cancel</button></div></div>;
// What is typed stays when the window is closed and opened again.
let draft = '', held: { name: string; text: string }[] = [];

export function AIWindow({ s, seeing, settings, onClose }: { s: AppState; seeing: { presentation?: string; service?: string }; settings: () => void; onClose: () => void }) {
  const [text, setText] = useState(draft), [files, setFiles] = useState(held), [error, setError] = useState(''), [ready, setReady] = useState<AIReady>(), [sure, setSure] = useState(false), full = !!s.prefs.ai?.full, { ai } = s, list = useRef<HTMLDivElement>(null), box = useRef<HTMLTextAreaElement>(null), low = useRef(true);
  draft = text; held = files;
  const check = () => void call('aiReady').then(setReady, e => setError(message(e)));
  useEffect(check, [s.prefs.ai?.engine, s.prefs.ai?.url, s.prefs.ai?.models, s.keys.join()]);
  useEffect(() => box.current?.focus(), []);
  // It follows the newest words, unless someone has scrolled up to read.
  useEffect(() => { const l = list.current; if (l && low.current) l.scrollTop = l.scrollHeight; });
  const send = (t: string) => { if (ai.busy || !(t.trim() || files.length)) return; setError(''); low.current = true; void call('aiSay', t, files, seeing).then(() => { setText(''); setFiles([]); }, e => setError(message(e))); };
  const ask = ai.ask;
  // Closing it on a question is a no.
  return <Dialog title="AI" loose onClose={() => { if (ask) void call('aiAnswer', ask.id, false); onClose(); }}><div className="ai">
    <div className="ai-list" ref={list} onScroll={e => { const l = e.currentTarget; low.current = l.scrollHeight - l.scrollTop - l.clientHeight < 40; }}>
      {!ai.turns.length && <><p className="muted">Ask about the app, or for something to be found, made or changed: songs, slides, services, macros, timers, themes and looks. {full ? 'It can also change any setting, look at and use the window, and work with files on this computer.' : 'Changes can be undone, and deleting always asks first.'}</p>
        {ready && !ready.ok && <div className="ai-ask"><p>{ready.note}</p><div className="row">{ready.signIn && <button className="primary" onClick={() => void call('aiSignIn').catch(e => setError(message(e)))}>Sign in…</button>}<button onClick={check}>Check again</button><button onClick={settings}>Settings…</button></div></div>}
        <div className="ai-ideas">{IDEAS.map(x => <button key={x} onClick={() => { setText(x); box.current?.focus(); }}>{x}</button>)}</div></>}
      {ai.turns.map((t, i) => <Turn key={i} t={t} last={i === ai.turns.length - 1} />)}
      {ai.busy && !ask && <p className="muted ai-busy" role="status">Working…</p>}
      {ask && <div className="ai-ask" role="alertdialog" aria-label={ASKS[ask.kind][0]}><b>{ASKS[ask.kind][0]}</b><p>{ask.what}</p><div className="row"><button className={ask.kind === 'delete' ? 'danger' : 'primary'} onClick={() => void call('aiAnswer', ask.id, true)}>{ASKS[ask.kind][1]}</button><button onClick={() => void call('aiAnswer', ask.id, false)}>No</button></div></div>}
    </div>
    {error && <p className="error" role="alert">{error}</p>}
    {sure && <FullAsk yes={() => { setSure(false); void call('setPrefs', { ai: { ...s.prefs.ai, full: true } }); }} no={() => setSure(false)} />}
    {files.length > 0 && <div className="row">{files.map((f, i) => <button key={i} className="ai-file" title="Take it off" onClick={() => setFiles(files.filter((_, n) => n !== i))}>{f.name} ✕</button>)}</div>}
    <textarea ref={box} rows={3} aria-label="Ask the AI" placeholder="Ask for anything. Enter sends, Shift+Enter starts a new line." value={text} onChange={e => setText(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(text); } }} />
    <div className="row"><button aria-pressed={full} disabled={ai.busy} className={full ? 'ai-full' : ''} title={full ? 'It can do anything in the app and with files here, without asking. Click to turn it off.' : 'Let it do anything in the app and with files here, without asking'} onClick={() => (full ? void call('setPrefs', { ai: { ...s.prefs.ai, full: undefined } }) : setSure(!sure))}>Full control{full ? ' is on' : ''}</button>{full && <small className="muted">It can do anything here, without asking.</small>}</div>
    <div className="row"><button onClick={() => void call('aiFiles').then(l => setFiles([...files, ...l]), e => setError(message(e)))}>Attach…</button>{ai.turns.length > 0 && <button onClick={() => void call('aiNew')}>New chat</button>}{ai.undo && !ai.busy && <button onClick={() => void call('aiUndo')}>Undo changes</button>}<span className="grow" /><button className="quiet" onClick={settings}>Settings</button>{ai.busy ? <button className="primary" onClick={() => void call('aiStop')}>Stop</button> : <button className="primary" disabled={!text.trim() && !files.length} onClick={() => send(text)}>Send</button>}</div>
  </div></Dialog>;
}

const ENGINES: { id: AIEngine; title: string; note: string }[] = [
  { id: 'claude-code', title: 'Claude Code on this computer', note: 'Runs the Claude Code that is installed here, with the sign-in you gave it. It counts toward that plan or account.' },
  { id: 'claude', title: 'Claude with a key', note: 'Paid by use, with a key from Anthropic.' },
  { id: 'other', title: 'Another model', note: 'OpenAI, Gemini, OpenRouter, or a model that runs on this computer or network.' },
];
const PLACES = [{ title: 'OpenAI', url: 'https://api.openai.com/v1' }, { title: 'Gemini', url: 'https://generativelanguage.googleapis.com/v1beta/openai' }, { title: 'OpenRouter', url: 'https://openrouter.ai/api/v1' }, { title: 'Ollama', url: 'http://localhost:11434/v1' }, { title: 'LM Studio', url: 'http://localhost:1234/v1' }];
const LIVE: { id: NonNullable<AIPrefs['live']>; title: string }[] = [{ id: 'no', title: 'Never' }, { id: 'ask', title: 'Ask me each time' }, { id: 'yes', title: 'Whenever I ask it to' }];

export function AIPage({ s }: { s: AppState }) {
  const p = s.prefs.ai ?? {}, kind = p.engine ?? 'claude-code', set = (x: Partial<AIPrefs>) => void call('setPrefs', { ai: { ...p, ...x } }), [ready, setReady] = useState<AIReady>(), [models, setModels] = useState<{ id: string; title: string }[]>([]), [error, setError] = useState(''), [url, setUrl] = useState(p.url ?? ''), [sure, setSure] = useState(false), n = useRef(0);
  const model = p.models?.[kind] ?? '', pick = (id: string) => set({ models: { ...p.models, [kind]: id || undefined } });
  const check = () => { const mine = ++n.current; setReady(undefined); setError(''); setModels([]); void call('aiReady').then(r => { if (mine === n.current) setReady(r); }); if (kind !== 'other' || p.url) void call('aiModels').then(l => { if (mine === n.current) setModels(l); }, e => { if (mine === n.current && kind === 'claude') setError(message(e)); }); };
  useEffect(check, [kind, p.url, model, s.keys.join()]);
  const move = (u: string) => { setUrl(u); if (u.trim() !== (p.url ?? '')) set({ url: u.trim() || undefined, models: { ...p.models, other: undefined } }); };
  return <><Card title="Which model">{ENGINES.map(e => <Row key={e.id} title={e.title} note={e.note}><input type="radio" name="ai-engine" aria-label={e.title} checked={kind === e.id} onChange={() => set({ engine: e.id })} /></Row>)}</Card>
    <Card title="Connection">
      {kind === 'claude' && <Secret s={s} id="anthropic" title="Claude key" note={<>From <span className="pickable">platform.claude.com</span>, under API keys.</>} />}
      {kind === 'other' && <><Row title="Address" note={<span className="row">{PLACES.map(x => <button key={x.url} aria-pressed={p.url === x.url} onClick={() => move(x.url)}>{x.title}</button>)}</span>}><input aria-label="Address" placeholder="https://…/v1" value={url} onChange={e => setUrl(e.target.value)} onBlur={() => move(url)} onKeyDown={e => { if (e.key === 'Enter') move(url); }} /></Row><Secret s={s} id="othermodel" title="Key" note="Models on this computer usually don't need one." /></>}
      <Row title="Model" note={kind === 'other' ? 'It has to be able to use tools. One that runs on this computer needs room for at least 32,000 tokens.' : undefined}>{kind === 'other' && !models.length ? <input key={model} aria-label="Model" defaultValue={model} onBlur={e => { if (e.target.value.trim() !== model) pick(e.target.value.trim()); }} /> : <select aria-label="Model" value={model} onChange={e => pick(e.target.value)}><option value="">{kind === 'claude-code' ? 'What Claude Code is set to' : kind === 'claude' ? 'Claude Opus 5.6' : 'Pick one'}</option>{model && !models.some(m => m.id === model) && <option value={model}>{model}</option>}{models.map(m => <option key={m.id} value={m.id}>{m.title}</option>)}</select>}</Row>
      <Row title={ready ? (ready.ok ? 'Ready' : 'Not ready yet') : 'Checking…'} note={<span className={ready && !ready.ok ? 'error' : ''}>{error || ready?.note}</span>}>{ready?.signIn && <button className="primary" onClick={() => void call('aiSignIn').catch(e => setError(message(e)))}>Sign in…</button>}<button onClick={check}>Check again</button></Row>
    </Card>
    <Card title="What it may do"><Switch title="Full control" note="Any setting, file and command, the window itself and the screens, without asking. It is told to leave files with keys and passwords closed." on={!!p.full} set={v => (v ? setSure(true) : set({ full: undefined }))} />
      {sure && !p.full && <FullAsk yes={() => { setSure(false); set({ full: true }); }} no={() => setSure(false)} />}
      {!p.full && <><Row title="Run the screens" note="Going to slides, looks, macros, timers and clears, and changing what is up right now."><select aria-label="Run the screens" value={p.live ?? 'ask'} onChange={e => set({ live: e.target.value as AIPrefs['live'] })}>{LIVE.map(x => <option key={x.id} value={x.id}>{x.title}</option>)}</select></Row>
      <Row title="Change the library" note="Always, and Undo takes it back. Deleting, and anything that would send to other equipment, asks you each time." /></>}</Card>
    <p className="muted">What you ask, and what it looks up in your library to answer, goes to the company whose model you use. {p.full ? 'With full control that includes files it reads and pictures of the window.' : 'Your keys and passwords never do.'} Nothing is sent until you ask something.</p></>;
}
