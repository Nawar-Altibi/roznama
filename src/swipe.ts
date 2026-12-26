import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';

const EASE = 'cubic-bezier(0.23, 1, 0.32, 1)';
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** What already moves sideways under the finger keeps it: a row, a calendar or a strip says so with touch-action, or it scrolls. */
function taken(el: Element | null) {
  for (; el && el !== document.body; el = el.parentElement) {
    if (el.matches('dialog, [role=dialog], [type=range]')) return true;
    const s = getComputedStyle(el);
    if (!/^(auto|manipulation)$/.test(s.touchAction)) return true;
    if (/auto|scroll/.test(s.overflowX) && el.scrollWidth > el.clientWidth) return true;
  }
  return !!document.activeElement?.matches('input, textarea'); // nor while something is being written
}

interface Tabs {
  /** Where we are among `of` tabs; below 0 on a screen that is not one of them. */
  at: number;
  of: number;
  go: (to: number) => void;
  on: boolean;
}

/**
 * One finger across the page turns to the tab beside it. What is next waits on the left in Arabic, so the finger goes
 * right for it. The body needs `touch-action: pan-y`, or the browser takes the finger for itself.
 */
export function useSwipe(page: RefObject<HTMLElement | null>, tabs: Tabs) {
  const now = useRef(tabs);
  now.current = tabs;
  const coming = useRef(0);
  const leaving = useRef<Animation | null>(null);

  // The new tab comes in from the side the finger pulled it from.
  useLayoutEffect(() => {
    const way = coming.current;
    coming.current = 0;
    leaving.current?.cancel();
    leaving.current = null;
    const el = page.current;
    if (!way || !el) return;
    window.scrollTo(0, 0);
    if (still()) return;
    el.dataset.swiped = '';
    el.animate([{ transform: `translateX(${-way * 72}px)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 280, easing: EASE });
  }, [tabs.at]);

  useEffect(() => {
    let g: { x: number; y: number; d: number; v: number; t: number; el?: HTMLElement } | null = null;
    const room = (way: number) => { const to = now.current.at + way; return to >= 0 && to < now.current.of; };
    const end = (letGo: boolean) => {
      const { el, d = 0, v = 0 } = g ?? {};
      g = null;
      if (!el) return;
      const from = el.style.transform || 'none';
      el.style.transform = '';
      const way = Math.sign(d);
      const far = Math.abs(d) > Math.min(90, el.offsetWidth * 0.24) || (Math.abs(d) > 24 && v * way > 0.35);
      if (!letGo || !far || !room(way)) { el.animate([{ transform: from }, { transform: 'none' }], { duration: still() ? 0 : 260, easing: EASE }); return; }
      const to = now.current.at + way;
      coming.current = way;
      if (still()) { now.current.go(to); return; }
      const out = el.animate([{ transform: from, opacity: 1 }, { transform: `translateX(${d + way * 40}px)`, opacity: 0 }], { duration: 90, easing: 'ease-in', fill: 'forwards' });
      leaving.current = out;
      out.onfinish = () => now.current.go(to);
      setTimeout(() => { if (leaving.current === out) { coming.current = 0; out.cancel(); } }, 1000); // never left blank
    };
    const down = (e: PointerEvent) => {
      if (g) { end(false); return; } // a second finger
      if (e.pointerType !== 'touch' || !e.isPrimary || !now.current.on || now.current.at < 0 || coming.current || taken(e.target as Element)) return;
      g = { x: e.clientX, y: e.clientY, d: 0, v: 0, t: e.timeStamp };
    };
    const move = (e: PointerEvent) => {
      if (!g || !e.isPrimary) return;
      const d = e.clientX - g.x;
      if (!g.el) {
        const up = Math.abs(e.clientY - g.y);
        if (Math.hypot(d, up) < 10) return;
        // Up or down is reading; and a task picked up by a long press is on its way to another day.
        if (Math.abs(d) < up * 1.3 || !page.current || document.querySelector('.dragging')) { g = null; return; }
        g.el = page.current;
      }
      g.v = 0.5 * g.v + (0.5 * (d - g.d)) / Math.max(1, e.timeStamp - g.t);
      g.d = d;
      g.t = e.timeStamp;
      g.el.style.transform = `translateX(${room(Math.sign(d)) ? d : d * 0.18}px)`;
    };
    const up = (e: PointerEvent) => { if (e.isPrimary) end(true); };
    const cancel = (e: PointerEvent) => { if (e.isPrimary) end(false); };
    const all = [['pointerdown', down], ['pointermove', move], ['pointerup', up], ['pointercancel', cancel]] as const;
    for (const [name, f] of all) window.addEventListener(name, f);
    return () => { for (const [name, f] of all) window.removeEventListener(name, f); };
  }, [page]);
}
