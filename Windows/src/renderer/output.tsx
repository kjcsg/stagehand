// A window on one of the church's screens. It draws what it is sent and nothing else.
import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './canvas.css';
import type { ScreenView } from '../core/view.ts';
import { bridge } from './bridge.ts';
import { Screen } from './screen.tsx';

function Output() {
  const [v, set] = useState<ScreenView>();
  useEffect(() => { const off = bridge.onView(set); bridge.ready(); return off; }, []);
  return v ? <Screen v={v} audible={v.audible} /> : null;
}
// A clicker works while a test window is in front.
addEventListener('keydown', e => {
  if (['ArrowRight', 'PageDown', ' '].includes(e.key)) bridge.key('next');
  if (['ArrowLeft', 'PageUp'].includes(e.key)) bridge.key('previous');
});
createRoot(document.getElementById('root')!).render(<Output />);
