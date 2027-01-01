// Fingers in place of a mouse. Holding a finger on something opens the menu a right click does, and moving it from
// there drags what can be dragged. Moving it straight away scrolls, as everywhere else.
const HOLD = 420, SLIP = 9, EDGE = 60;

export function touch() {
  let on = false, armed = false, drag: { from: Element; data: DataTransfer; over?: Element; ghost?: HTMLElement } | undefined, start = { x: 0, y: 0 }, now = { x: 0, y: 0 }, target: Element | undefined, timer: ReturnType<typeof setTimeout> | undefined, scroll: number | undefined;
  const at = (type: string, x: EventInit = {}) => ({ bubbles: true, cancelable: true, composed: true, clientX: now.x, clientY: now.y, ...x, type });
  const say = (el: Element, type: string, data: DataTransfer) => { const e = new DragEvent(type, { ...at(type), dataTransfer: data }); el.dispatchEvent(e); return e; };
  /** What a finger is over, in whatever can scroll around it. */
  const under = () => document.elementFromPoint(now.x, now.y) ?? undefined, scroller = (el?: Element | null): Element | undefined => { for (; el; el = el.parentElement) if (el.scrollHeight > el.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(el).overflowY)) return el; return undefined; };
  const stop = () => { clearTimeout(timer); cancelAnimationFrame(scroll ?? 0); scroll = undefined; drag?.ghost?.remove(); document.body.classList.remove('dragging'); armed = false; drag = undefined; };
  const over = () => {
    const d = drag; if (!d) return; const el = under(); if (d.over && d.over !== el) say(d.over, 'dragleave', d.data); if (el) { if (d.over !== el) say(el, 'dragenter', d.data); (d as { may?: boolean }).may = say(el, 'dragover', d.data).defaultPrevented; } d.over = el;
    if (d.ghost) d.ghost.style.transform = `translate(${now.x + 12}px, ${now.y - 46}px)`;
  };
  const creep = () => { if (!drag) return; const s = scroller(under()); if (s) { const r = s.getBoundingClientRect(), by = now.y < r.top + EDGE ? -8 : now.y > r.bottom - EDGE ? 8 : 0; if (by) { s.scrollTop += by; over(); } } scroll = requestAnimationFrame(creep); };
  const begin = () => {
    const from = target?.closest('[draggable="true"]'); if (!from || target?.closest('input, textarea, select')) return stop();
    const data = new DataTransfer(); data.effectAllowed = 'all'; if (say(from, 'dragstart', data).defaultPrevented || !data.types.length) return stop();
    const ghost = document.createElement('div'); ghost.className = 'web-ghost'; ghost.textContent = (from.getAttribute('title')?.split('\n')[0] && from.textContent!.trim()) || from.querySelector('input')?.value || 'Moving'; ([...document.querySelectorAll('dialog:modal')].at(-1) ?? document.body).append(ghost);
    drag = { from, data, ghost }; document.body.classList.add('dragging'); creep();
  };
  addEventListener('touchstart', e => {
    stop(); on = true; if (e.touches.length !== 1) return; const t = e.touches[0]; target = e.target as Element; start = now = { x: t.clientX, y: t.clientY };
    // A box that is typed in keeps the phone's own way of picking words.
    if (target.closest('input:not([type=checkbox]), textarea, select, [contenteditable="true"]')) return;
    timer = setTimeout(() => { armed = true; navigator.vibrate?.(12); }, HOLD);
  }, { passive: true, capture: true });
  addEventListener('touchmove', e => {
    const t = e.touches[0]; now = { x: t.clientX, y: t.clientY }; const far = Math.hypot(now.x - start.x, now.y - start.y) > SLIP;
    if (!armed) { if (far) clearTimeout(timer); return; } e.preventDefault(); if (!drag && far) begin(); over();
  }, { passive: false, capture: true });
  addEventListener('touchend', e => {
    if (drag) { e.preventDefault(); const d = drag as NonNullable<typeof drag> & { may?: boolean }; if (d.over && d.may) say(d.over, 'drop', d.data); say(d.from, 'dragend', d.data); }
    else if (armed && target) { e.preventDefault(); target.dispatchEvent(new MouseEvent('contextmenu', { ...at('contextmenu'), button: 2 })); }
    stop(); setTimeout(() => { on = false; }, 400);
  }, { passive: false, capture: true });
  addEventListener('touchcancel', () => { if (drag) say(drag.from, 'dragend', drag.data); stop(); on = false; }, { capture: true });
  // Some browsers have a long press of their own, which would come a second time.
  for (const type of ['contextmenu', 'dragstart']) addEventListener(type, e => { if (on && e.isTrusted) { e.preventDefault(); e.stopPropagation(); } }, { capture: true });
}
